"""Tags, task matching, colour naming and auto-organise for project files."""

import base64
import colorsys
import logging
import re

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError
from app.models.asset import Asset
from app.models.organise import AssetMeta, Folder, Task
from app.schemas.organise import OrganisedAsset
from app.services.storage import StorageService

logger = logging.getLogger(__name__)
settings = get_settings()

_STOP = {"the", "and", "for", "with", "img", "image", "file", "final", "copy", "new", "untitled"}
KIND_FOLDERS = {"image": "Images", "audio": "Audio", "video": "Video"}


def normalise_tags(tags: list[str]) -> list[str]:
    out: list[str] = []
    for t in tags:
        t = re.sub(r"[^a-z0-9 -]", "", t.lower()).strip()[:30]
        if t and t not in out:
            out.append(t)
    return out[:20]


def pack_tags(tags: list[str]) -> str:
    return f",{','.join(tags)}," if tags else ""


def unpack_tags(raw: str) -> list[str]:
    return [t for t in raw.split(",") if t]


def organised(asset: Asset, meta: AssetMeta | None) -> OrganisedAsset:
    base = OrganisedAsset.model_validate(asset, from_attributes=True)
    if meta is not None:
        base.tags = unpack_tags(meta.tags)
        base.folder_id = meta.folder_id
        base.task_id = meta.task_id
    return base


def get_meta(db: Session, asset: Asset) -> AssetMeta:
    meta = db.get(AssetMeta, asset.id)
    if meta is None:
        meta = AssetMeta(asset_id=asset.id, tags="")
        db.add(meta)
    return meta


def tokens(text: str) -> list[str]:
    return [w for w in re.split(r"[^a-z0-9]+", text.lower()) if len(w) >= 3 and not w.isdigit() and w not in _STOP]


def suggest_task(db: Session, project_id: int, words: set[str]) -> Task | None:
    """The open task whose title shares the most words with the file, or None."""
    best, best_score = None, 0
    for task in db.scalars(
        select(Task).where(Task.project_id == project_id, Task.status != "done").order_by(Task.id)
    ):
        score = len(words & set(tokens(task.title)))
        if score > best_score:
            best, best_score = task, score
    return best


def classify(db: Session, asset: Asset, extra_tags: list[str] | None = None) -> AssetMeta:
    """Add tags from the filename and kind; attach the best matching open task if none is set."""
    meta = get_meta(db, asset)
    name_words = tokens(asset.filename.rsplit(".", 1)[0])
    auto = [*name_words[:4], asset.kind, asset.source, *(extra_tags or [])]
    meta.tags = pack_tags(normalise_tags([*unpack_tags(meta.tags), *auto]))
    if meta.task_id is None:
        task = suggest_task(db, asset.project_id, set(name_words))
        if task is not None:
            meta.task_id = task.id
    return meta


def colour_name(hex_colour: str) -> str:
    r, g, b = (int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if l < 0.12:
        return "black"
    if l > 0.9:
        return "white"
    if s < 0.12:
        return "grey"
    h *= 360
    if 15 <= h < 45 and l < 0.4:
        return "brown"
    for limit, name in [(15, "red"), (45, "orange"), (70, "yellow"), (165, "green"), (200, "cyan"),
                        (255, "blue"), (290, "purple"), (345, "pink")]:
        if h < limit:
            return name
    return "red"


def dominant_colour_tag(data: bytes) -> str | None:
    """Ask the local engine for the dominant colour. Best effort: no engine, no tag."""
    try:
        r = httpx.post(
            f"{settings.engine_url}/v1/palette",
            json={"image": base64.b64encode(data).decode(), "count": 1},
            timeout=3.0,
        )
        r.raise_for_status()
        return colour_name(r.json()["colors"][0])
    except (httpx.HTTPError, KeyError, IndexError, ValueError):
        logger.info("engine palette unavailable; skipping colour tag")
        return None


def get_or_create_folder(db: Session, project_id: int, name: str, parent_id: int | None = None) -> Folder:
    folder = db.scalar(
        select(Folder).where(
            Folder.project_id == project_id, Folder.name == name, Folder.parent_id == parent_id
        )
    )
    if folder is None:
        folder = Folder(project_id=project_id, name=name, parent_id=parent_id)
        db.add(folder)
        db.flush()
    return folder


def auto_organise(db: Session, project_id: int, storage: StorageService) -> dict:
    """Sort unfiled assets into Images/Audio/Video, tag them, and match them to tasks."""
    moved = 0
    assets = db.scalars(select(Asset).where(Asset.project_id == project_id).order_by(Asset.id)).all()
    for asset in assets:
        meta = db.get(AssetMeta, asset.id)
        if meta is not None and meta.folder_id is not None:
            continue
        extra = []
        if asset.kind == "image":
            path = storage.resolve(asset.path)
            if path.is_file() and (tag := dominant_colour_tag(path.read_bytes())):
                extra.append(tag)
        meta = classify(db, asset, extra)
        meta.folder_id = get_or_create_folder(db, project_id, KIND_FOLDERS[asset.kind]).id
        moved += 1
    db.commit()
    return {"moved": moved}


def check_same_project(db: Session, project_id: int, folder_id: int | None, task_id: int | None) -> None:
    if folder_id is not None:
        f = db.get(Folder, folder_id)
        if f is None or f.project_id != project_id:
            raise AppError(404, "Folder not found.", "folder_not_found")
    if task_id is not None:
        t = db.get(Task, task_id)
        if t is None or t.project_id != project_id:
            raise AppError(404, "Task not found.", "task_not_found")


def file_counts(db: Session, project_id: int) -> dict[int, int]:
    rows = db.execute(
        select(AssetMeta.task_id, func.count())
        .join(Asset, Asset.id == AssetMeta.asset_id)
        .where(Asset.project_id == project_id, AssetMeta.task_id.is_not(None))
        .group_by(AssetMeta.task_id)
    )
    return {tid: n for tid, n in rows}
