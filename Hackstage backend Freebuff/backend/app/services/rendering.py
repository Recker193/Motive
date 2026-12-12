"""Project assets as inputs to the Rust render engine.

The UI sends an asset id instead of base64 for a reference image. These helpers
turn that id into bytes and enforce the rules the engine cannot know: the asset
must belong to the caller and to the project in the URL, it must be an image,
and it must be a raster format.

The mock generation provider returns SVG. The engine rejects SVG with a 415
because it only decodes PNG, JPEG and WebP, so an SVG reference gets a 422 here
that says what to do instead; rasterising SVG would need a new dependency.
"""

import base64

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.asset import Asset
from app.models.project import Project
from app.models.user import User
from app.services.storage import StorageService

SVG_MIME_TYPE = "image/svg+xml"
RASTERISE_DETAIL = (
    "This asset is an SVG, which the render engine cannot decode. Upload a PNG, "
    "JPEG or WebP reference, or rasterise the SVG to PNG first."
)


def get_project_asset(
    db: Session, project: Project, user: User, asset_id: int
) -> Asset:
    """Return an asset of this project owned by this user.

    A missing asset, another project's asset and another user's asset all get
    the same 404, so the API does not confirm that an id exists elsewhere.
    """
    asset = db.get(Asset, asset_id)
    if asset is None or asset.project_id != project.id or asset.owner_id != user.id:
        raise AppError(404, "Asset not found in this project.", "asset_not_found")
    return asset


def get_project_image(
    db: Session, project: Project, user: User, asset_id: int
) -> Asset:
    """Like ``get_project_asset``, but the asset must be an image."""
    asset = get_project_asset(db, project, user, asset_id)
    if asset.kind != "image":
        raise AppError(
            422,
            f"Asset {asset_id} is {asset.kind}, not an image.",
            "asset_not_image",
        )
    return asset


def read_reference_bytes(storage: StorageService, asset: Asset) -> bytes:
    """Read the stored file and refuse formats the engine cannot decode."""
    try:
        data = storage.resolve(asset.path).read_bytes()
    except OSError as exc:
        raise AppError(
            404, "File is missing from storage.", "file_not_found"
        ) from exc

    if _is_svg(asset, data):
        raise AppError(422, RASTERISE_DETAIL, "asset_not_raster")
    return data


def encode_reference(storage: StorageService, asset: Asset) -> str:
    """Base64 for the engine's ``image`` field."""
    return base64.b64encode(read_reference_bytes(storage, asset)).decode("ascii")


def _is_svg(asset: Asset, data: bytes) -> bool:
    if asset.mime_type == SVG_MIME_TYPE:
        return True
    # The extension and MIME type come from an upload, so also sniff the bytes.
    head = data.lstrip()[:256].lower()
    return head.startswith(b"<svg") or (
        head.startswith(b"<?xml") and b"<svg" in head
    )
