"""Project CRUD and the project routes backed by the Rust render engine."""

import base64
import binascii
import logging
from uuid import uuid4

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.project import Project
from app.models.user import User
from app.services.subscription import require_pro
from app.schemas.asset import AssetRead
from app.schemas.project import ProjectCreate, ProjectList, ProjectRead, ProjectUpdate
from app.schemas.render import PaletteRead, PaletteRequest, RenderRequest
from app.services.engine import EngineClient, get_engine_client
from app.services.projects import get_owned_project
from app.services.rendering import encode_reference, get_project_image
from app.services.storage import StorageService, get_storage_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=ProjectList, summary="List your projects")
def list_projects(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    condition = Project.owner_id == current_user.id
    total = db.scalar(select(func.count()).select_from(Project).where(condition)) or 0
    projects = db.scalars(
        select(Project)
        .where(condition)
        .order_by(Project.updated_at.desc(), Project.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return ProjectList(items=list(projects), total=total, limit=limit, offset=offset)


@router.post(
    "",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a project",
)
def create_project(
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Free users are limited to 5 projects
    from app.services.subscription import is_pro_user
    if not is_pro_user(db, current_user):
        count = db.scalar(
            select(func.count()).select_from(Project).where(Project.owner_id == current_user.id)
        ) or 0
        if count >= 5:
            raise AppError(
                402,
                "Free users can create up to 5 projects. Upgrade to Pro for unlimited projects.",
                "project_limit_reached",
            )

    project = Project(
        owner_id=current_user.id,
        title=payload.title,
        description=payload.description,
        type=payload.type,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@router.get("/{project_id}", response_model=ProjectRead, summary="Get one project")
def get_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_owned_project(db, project_id, current_user)


@router.patch("/{project_id}", response_model=ProjectRead, summary="Update a project")
def update_project(
    project_id: int,
    payload: ProjectUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = get_owned_project(db, project_id, current_user)
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(project, field, value)

    db.commit()
    db.refresh(project)
    return project


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a project and its assets",
)
def delete_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    project = get_owned_project(db, project_id, current_user)

    # Collect paths before the database rows disappear.
    paths = db.scalars(select(Asset.path).where(Asset.project_id == project.id)).all()

    db.delete(project)  # ORM cascades to assets, posts and likes.
    db.commit()

    for path in paths:
        try:
            storage.delete(path)
        except OSError:
            # The database change succeeded. A missing file must not turn the
            # request into an error, but it should be visible in the log.
            logger.warning("Could not delete stored file %s", path, exc_info=True)


@router.post(
    "/{project_id}/render",
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Composite the project's poster in the render engine",
)
def render_project(
    project_id: int,
    payload: RenderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
    engine: EngineClient = Depends(get_engine_client),
):
    """Render the posted layers and store the PNG as an engine asset.

    An image layer may name one of this project's assets instead of embedding
    base64. The engine input is only changed where it has to be; every other
    field (``fit``, ``opacity``, ...) is forwarded exactly as the UI sent it.
    """
    project = get_owned_project(db, project_id, current_user)

    layers: list[dict] = []
    parent_asset_id: int | None = None
    for layer in payload.layers:
        values = layer.model_dump(exclude_none=True)
        if values.get("type") == "image" and layer.asset_id is not None:
            reference = get_project_image(db, project, current_user, layer.asset_id)
            values["image"] = encode_reference(storage, reference)
            values.pop("asset_id", None)
            if parent_asset_id is None:
                parent_asset_id = reference.id
        layers.append(values)

    result = engine.render(
        {
            "width": payload.width,
            "height": payload.height,
            "background": payload.background,
            "layers": layers,
        }
    )

    png = _decode_engine_image(result)
    stored = storage.save(
        data=png,
        filename=f"render-{uuid4().hex[:8]}.png",
        subdir="generated",
        mime_type="image/png",
    )
    asset = Asset(
        project_id=project.id,
        owner_id=current_user.id,
        kind="image",
        filename=stored.filename,
        path=stored.relative_path,
        mime_type="image/png",
        size_bytes=stored.size_bytes,
        source="generated",
        origin="engine",
        parent_asset_id=parent_asset_id,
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


def _decode_engine_image(result: dict) -> bytes:
    """The engine returns base64 PNG; refuse anything else rather than store it."""
    encoded = result.get("image")
    if not isinstance(encoded, str) or not encoded:
        raise AppError(
            502, "The render engine returned no image.", "engine_error"
        )
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(
            502, "The render engine returned an invalid image.", "engine_error"
        ) from exc
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise AppError(
            502, "The render engine did not return a PNG.", "engine_error"
        )
    return data


@router.post(
    "/{project_id}/palette",
    response_model=PaletteRead,
    summary="Extract a palette from one of the project's images",
)
def project_palette(
    project_id: int,
    payload: PaletteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
    engine: EngineClient = Depends(get_engine_client),
):
    project = get_owned_project(db, project_id, current_user)
    asset = get_project_image(db, project, current_user, payload.asset_id)
    result = engine.palette(
        {"image": encode_reference(storage, asset), "count": payload.count}
    )

    colors = result.get("colors")
    if not isinstance(colors, list) or not all(isinstance(c, str) for c in colors):
        raise AppError(
            502, "The render engine returned an invalid palette.", "engine_error"
        )
    return PaletteRead(colors=colors)
