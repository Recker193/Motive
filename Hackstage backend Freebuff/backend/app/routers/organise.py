"""Folders, tags, search, tasks, reminders and auto-organise."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.organise import AssetMeta, Folder, Task
from app.models.user import User
from app.schemas.organise import (
    FolderCreate,
    FolderRead,
    FolderUpdate,
    OrganisedAsset,
    OrganisedList,
    OrganiseUpdate,
    TaskCreate,
    TaskRead,
    TaskUpdate,
)
from app.services import organise as svc
from app.services.projects import get_owned_project
from app.services.storage import StorageService, get_storage_service

router = APIRouter(tags=["organise"])


def _like(s: str) -> str:
    return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _owned_asset(db: Session, asset_id: int, user: User) -> Asset:
    asset = db.get(Asset, asset_id)
    if asset is None or asset.owner_id != user.id:
        raise AppError(404, "Asset not found.", "asset_not_found")
    return asset


def _owned_folder(db: Session, folder_id: int, user: User) -> Folder:
    folder = db.get(Folder, folder_id)
    if folder is None:
        raise AppError(404, "Folder not found.", "folder_not_found")
    get_owned_project(db, folder.project_id, user)
    return folder


def _owned_task(db: Session, task_id: int, user: User) -> Task:
    task = db.get(Task, task_id)
    if task is None or task.owner_id != user.id:
        raise AppError(404, "Task not found.", "task_not_found")
    return task


# ---- folders ----------------------------------------------------------------------------


@router.get("/projects/{project_id}/folders", response_model=list[FolderRead], summary="List folders")
def list_folders(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    get_owned_project(db, project_id, user)
    return db.scalars(select(Folder).where(Folder.project_id == project_id).order_by(Folder.name)).all()


@router.post("/projects/{project_id}/folders", response_model=FolderRead, status_code=201, summary="Create a folder")
def create_folder(
    project_id: int, body: FolderCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    get_owned_project(db, project_id, user)
    if body.parent_id is not None:
        svc.check_same_project(db, project_id, body.parent_id, None)
    folder = Folder(project_id=project_id, name=body.name.strip(), parent_id=body.parent_id)
    db.add(folder)
    db.commit()
    return folder


@router.patch("/folders/{folder_id}", response_model=FolderRead, summary="Rename or move a folder")
def update_folder(
    folder_id: int, body: FolderUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    folder = _owned_folder(db, folder_id, user)
    if body.name is not None:
        folder.name = body.name.strip()
    if body.to_root:
        folder.parent_id = None
    elif body.parent_id is not None:
        svc.check_same_project(db, folder.project_id, body.parent_id, None)
        # Walk up from the new parent: reaching this folder would make a loop.
        cursor = db.get(Folder, body.parent_id)
        while cursor is not None:
            if cursor.id == folder.id:
                raise AppError(422, "A folder cannot be moved into itself.", "folder_cycle")
            cursor = db.get(Folder, cursor.parent_id) if cursor.parent_id else None
        folder.parent_id = body.parent_id
    db.commit()
    return folder


@router.delete("/folders/{folder_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a folder (files stay, unfiled)")
def delete_folder(folder_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(_owned_folder(db, folder_id, user))
    db.commit()


# ---- files: search, tags, placement -----------------------------------------------------


@router.get("/projects/{project_id}/files", response_model=OrganisedList, summary="Search and filter files (also the recent-files strip)")
def search_files(
    project_id: int,
    q: str | None = Query(default=None, max_length=80),
    tag: str | None = Query(default=None, max_length=30),
    kind: str | None = Query(default=None, pattern="^(image|audio|video)$"),
    folder_id: int | None = None,
    unfiled: bool = False,
    task_id: int | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    get_owned_project(db, project_id, user)
    where = [Asset.project_id == project_id]
    if q:
        pat = f"%{_like(q.lower())}%"
        where.append(
            or_(
                func.lower(Asset.filename).like(pat, escape="\\"),
                func.lower(func.coalesce(Asset.prompt, "")).like(pat, escape="\\"),
                func.coalesce(AssetMeta.tags, "").like(pat, escape="\\"),
            )
        )
    if tag:
        where.append(func.coalesce(AssetMeta.tags, "").like(f"%,{_like(tag.lower())},%", escape="\\"))
    if kind:
        where.append(Asset.kind == kind)
    if unfiled:
        where.append(AssetMeta.folder_id.is_(None))
    elif folder_id is not None:
        where.append(AssetMeta.folder_id == folder_id)
    if task_id is not None:
        where.append(AssetMeta.task_id == task_id)
    base = select(Asset, AssetMeta).outerjoin(AssetMeta, AssetMeta.asset_id == Asset.id).where(*where)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = db.execute(base.order_by(Asset.created_at.desc(), Asset.id.desc()).limit(limit).offset(offset)).all()
    return OrganisedList(items=[svc.organised(a, m) for a, m in rows], total=total, limit=limit, offset=offset)


@router.patch("/assets/{asset_id}/organise", response_model=OrganisedAsset, summary="Set tags, folder or task of a file")
def organise_asset(
    asset_id: int, body: OrganiseUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    asset = _owned_asset(db, asset_id, user)
    svc.check_same_project(db, asset.project_id, body.folder_id, body.task_id)
    meta = svc.get_meta(db, asset)
    if body.tags is not None:
        meta.tags = svc.pack_tags(svc.normalise_tags(body.tags))
    if body.clear_folder:
        meta.folder_id = None
    elif body.folder_id is not None:
        meta.folder_id = body.folder_id
    if body.clear_task:
        meta.task_id = None
    elif body.task_id is not None:
        meta.task_id = body.task_id
    db.commit()
    return svc.organised(asset, meta)


@router.post("/assets/{asset_id}/classify", response_model=OrganisedAsset, summary="Quick file: auto-tag and match to an open task")
def classify_asset(asset_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    asset = _owned_asset(db, asset_id, user)
    meta = svc.classify(db, asset)
    db.commit()
    return svc.organised(asset, meta)


@router.post("/projects/{project_id}/organise", summary="Auto-organise: folders by kind, tags, colour tags, task matching")
def auto_organise(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    get_owned_project(db, project_id, user)
    return svc.auto_organise(db, project_id, storage)


# ---- tasks and reminders ----------------------------------------------------------------


def _task_read(task: Task, counts: dict[int, int]) -> TaskRead:
    out = TaskRead.model_validate(task, from_attributes=True)
    out.file_count = counts.get(task.id, 0)
    return out


@router.get("/projects/{project_id}/tasks", response_model=list[TaskRead], summary="List tasks with their file counts")
def list_tasks(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    get_owned_project(db, project_id, user)
    counts = svc.file_counts(db, project_id)
    tasks = db.scalars(
        select(Task).where(Task.project_id == project_id).order_by(Task.status == "done", Task.due_at.is_(None), Task.due_at, Task.id)
    ).all()
    return [_task_read(t, counts) for t in tasks]


@router.post("/projects/{project_id}/tasks", response_model=TaskRead, status_code=201, summary="Create a task (optionally assigned, scheduled, with a reminder)")
def create_task(
    project_id: int, body: TaskCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    get_owned_project(db, project_id, user)
    task = Task(project_id=project_id, owner_id=user.id, **body.model_dump())
    db.add(task)
    db.commit()
    return _task_read(task, {})


@router.patch("/tasks/{task_id}", response_model=TaskRead, summary="Update a task")
def update_task(task_id: int, body: TaskUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    task = _owned_task(db, task_id, user)
    for field in body.model_fields_set:
        setattr(task, field, getattr(body, field))
    db.commit()
    return _task_read(task, svc.file_counts(db, task.project_id))


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a task (its files stay)")
def delete_task(task_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(_owned_task(db, task_id, user))
    db.commit()


@router.get("/tasks/reminders", response_model=list[TaskRead], summary="Reminders that are due now (poll this)")
def due_reminders(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    tasks = db.scalars(
        select(Task)
        .where(Task.owner_id == user.id, Task.status != "done", Task.remind_at.is_not(None), Task.remind_at <= now)
        .order_by(Task.remind_at)
    ).all()
    return [_task_read(t, {}) for t in tasks]


@router.post("/tasks/{task_id}/dismiss", response_model=TaskRead, summary="Dismiss a reminder")
def dismiss_reminder(task_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    task = _owned_task(db, task_id, user)
    task.remind_at = None
    db.commit()
    return _task_read(task, {})
