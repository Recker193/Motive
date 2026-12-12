"""Asset upload, listing, download and deletion."""

import logging
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError
from app.core.security import get_current_user, get_current_user_optional
from app.database import get_db
from app.models.asset import Asset
from app.models.post import Post
from app.models.user import User
from app.schemas.asset import AssetList, AssetRead, TextAssetCreate
from app.services.projects import get_owned_project
from app.services.rendering import get_project_asset
from app.services.storage import (
    StorageService,
    get_storage_service,
    validate_upload,
)

logger = logging.getLogger(__name__)
settings = get_settings()

router = APIRouter(tags=["assets"])


def _read_with_limit(file: UploadFile, max_bytes: int) -> bytes:
    """Read in chunks so a malicious or accidental huge upload is stopped."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = file.file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise AppError(
                413,
                f"File is too large. Maximum size is {settings.max_upload_size_mb} MB.",
                "file_too_large",
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post(
    "/projects/{project_id}/assets",
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a file to a project",
)
def upload_asset(
    project_id: int,
    file: UploadFile = File(..., description="Image, audio or video file"),
    # Engine-produced files (a motion GIF) are uploaded through this route too.
    # ``ai`` stays reserved for the generation endpoints.
    origin: Literal["artist", "engine"] = Form("artist"),
    parent_asset_id: int | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    project = get_owned_project(db, project_id, current_user)
    parent = (
        get_project_asset(db, project, current_user, parent_asset_id)
        if parent_asset_id is not None
        else None
    )

    # Validate the extension and MIME type before reading the body.
    upload = validate_upload(file.filename or "", file.content_type)
    data = _read_with_limit(file, settings.max_upload_size_bytes)

    stored = storage.save(
        data=data,
        filename=upload.filename,
        subdir="uploads",
        mime_type=upload.mime_type,
    )

    asset = Asset(
        project_id=project.id,
        owner_id=current_user.id,
        kind=upload.kind,
        filename=upload.filename,
        path=stored.relative_path,
        mime_type=upload.mime_type,
        size_bytes=stored.size_bytes,
        source="upload",
        origin=origin,
        parent_asset_id=parent.id if parent else None,
        prompt=None,
    )
    db.add(asset)
    try:
        db.commit()
    except Exception:
        db.rollback()
        storage.delete(stored.relative_path)
        raise
    db.refresh(asset)
    return asset


@router.post(
    "/projects/{project_id}/assets/text",
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Save engine text output (such as an SVG) as a text asset",
)
def upload_text_asset(
    project_id: int,
    payload: TextAssetCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    """Store SVG source as a text asset without widening the upload allow-list.

    ``.svg`` is not an accepted upload type because the engine cannot decode it.
    The Design studio still keeps the vector source, so it arrives here as text.
    """
    project = get_owned_project(db, project_id, current_user)
    parent = (
        get_project_asset(db, project, current_user, payload.parent_asset_id)
        if payload.parent_asset_id is not None
        else None
    )

    data = payload.content.encode("utf-8")
    if len(data) > settings.max_upload_size_bytes:
        raise AppError(
            413,
            f"Text is too large. Maximum size is {settings.max_upload_size_mb} MB.",
            "file_too_large",
        )

    stored = storage.save(
        data=data,
        filename=payload.filename,
        subdir="generated",
        mime_type="text/plain",
    )
    asset = Asset(
        project_id=project.id,
        owner_id=current_user.id,
        kind="text",
        filename=stored.filename,
        path=stored.relative_path,
        mime_type="text/plain",
        size_bytes=stored.size_bytes,
        source="generated",
        origin="engine",
        parent_asset_id=parent.id if parent else None,
        prompt=None,
    )
    db.add(asset)
    try:
        db.commit()
    except Exception:
        db.rollback()
        storage.delete(stored.relative_path)
        raise
    db.refresh(asset)
    return asset


@router.get(
    "/projects/{project_id}/assets",
    response_model=AssetList,
    summary="List assets in one of your projects",
)
def list_assets(
    project_id: int,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = get_owned_project(db, project_id, current_user)
    condition = Asset.project_id == project.id
    total = db.scalar(select(func.count()).select_from(Asset).where(condition)) or 0
    assets = db.scalars(
        select(Asset)
        .where(condition)
        .order_by(Asset.created_at.desc(), Asset.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return AssetList(items=list(assets), total=total, limit=limit, offset=offset)


@router.get("/assets/{asset_id}/file", summary="Download or display an asset file")
def get_asset_file(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    storage: StorageService = Depends(get_storage_service),
):
    asset = db.get(Asset, asset_id)
    if asset is None:
        raise AppError(404, "Asset not found.", "asset_not_found")

    # Owners can always read their file. Everyone else can read it only after it
    # has been published in a public post (for example in the feed).
    is_owner = current_user is not None and asset.owner_id == current_user.id
    public_post_id = db.scalar(
        select(Post.id)
        .where(Post.asset_id == asset.id, Post.visibility == "public")
        .limit(1)
    )
    if not is_owner and public_post_id is None:
        raise AppError(403, "You do not have access to this file.", "forbidden")

    path = storage.resolve(asset.path)
    if not path.is_file():
        raise AppError(404, "File is missing from storage.", "file_not_found")

    # FileResponse streams the file in chunks; it does not load it all in memory.
    return FileResponse(
        path=path,
        media_type=asset.mime_type,
        filename=asset.filename,
        content_disposition_type="inline",
    )


@router.delete(
    "/assets/{asset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an asset",
)
def delete_asset(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    asset = db.get(Asset, asset_id)
    if asset is None or asset.owner_id != current_user.id:
        raise AppError(404, "Asset not found.", "asset_not_found")

    path = asset.path
    # Keep the lineage of later renders honest: a deleted reference leaves a
    # derived asset without a parent instead of a dangling id.
    db.execute(
        update(Asset).where(Asset.parent_asset_id == asset.id).values(parent_asset_id=None)
    )
    db.delete(asset)  # Cascades to posts and likes for this asset.
    db.commit()

    try:
        storage.delete(path)
    except OSError:
        logger.warning("Could not delete stored file %s", path, exc_info=True)
