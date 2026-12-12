"""Project CRUD. Every operation is limited to the current user."""

import logging

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.project import Project
from app.models.user import User
from app.schemas.project import ProjectCreate, ProjectList, ProjectRead, ProjectUpdate
from app.services.projects import get_owned_project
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
