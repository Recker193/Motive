"""Project access helpers used by several routers."""

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.project import Project
from app.models.user import User


def get_owned_project(db: Session, project_id: int, user: User) -> Project:
    """Return a project only when the current user owns it.

    A different owner gets 404 instead of 403 so the API does not reveal that
    another user's project id exists.
    """
    project = db.get(Project, project_id)
    if project is None or project.owner_id != user.id:
        raise AppError(404, "Project not found.", "project_not_found")
    return project
