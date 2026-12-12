"""Business rules for projects and assets.

Each public method opens one explicit time limit for its database work, so a
stuck database answers with a clean 503 instead of holding the request open.
"""

from __future__ import annotations

import asyncio
import uuid
from typing import TypeVar

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import (
    DATABASE_TIMEOUT,
    PROJECT_NOT_FOUND,
    VALIDATION_ERROR,
    AppError,
)
from app.modules.projects.models import Project
from app.modules.projects.schemas import (
    AssetCreate,
    AssetList,
    AssetRead,
    ProjectCreate,
    ProjectList,
    ProjectRead,
    ProjectUpdate,
)
from app.modules.projects.store import ProjectStore

T = TypeVar("T")


class ProjectService:
    def __init__(self, session: AsyncSession, *, timeout_seconds: float = 5.0) -> None:
        self._store = ProjectStore(session)
        self._session = session
        self._timeout = timeout_seconds

    async def _guarded(self, coro: object) -> T:
        """Run one store call with a deadline and translate a timeout to AppError."""
        try:
            async with asyncio.timeout(self._timeout):
                return await coro  # type: ignore[misc]
        except TimeoutError as exc:
            raise AppError(
                503,
                DATABASE_TIMEOUT,
                "The database did not answer in time. Try again.",
            ) from exc

    async def list_projects(self, *, limit: int, offset: int) -> ProjectList:
        projects, total = await self._guarded(self._store.list(limit=limit, offset=offset))
        return ProjectList(
            items=[ProjectRead.model_validate(project) for project in projects],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_project(self, project_id: uuid.UUID) -> ProjectRead:
        project = await self._guarded(self._store.get(project_id))
        if project is None:
            raise _project_not_found(project_id)
        return ProjectRead.model_validate(project)

    async def create_project(self, payload: ProjectCreate) -> ProjectRead:
        project: Project = await self._guarded(
            self._store.create(title=payload.title, description=payload.description)
        )
        await self._guarded(self._session.commit())
        return ProjectRead.model_validate(project)

    async def update_project(self, project_id: uuid.UUID, payload: ProjectUpdate) -> ProjectRead:
        project: Project | None = await self._guarded(self._store.get(project_id))
        if project is None:
            raise _project_not_found(project_id)

        # `exclude_unset` tells apart "field not sent" from "field sent as null",
        # so PATCH can clear a description without touching the title.
        changes = payload.model_dump(exclude_unset=True)
        if "title" in changes:
            if changes["title"] is None:
                raise AppError(422, VALIDATION_ERROR, "title cannot be null")
            project.title = changes["title"]
        if "description" in changes:
            project.description = changes["description"]

        await self._guarded(self._session.commit())
        return ProjectRead.model_validate(project)

    async def delete_project(self, project_id: uuid.UUID) -> None:
        project: Project | None = await self._guarded(self._store.get(project_id))
        if project is None:
            raise _project_not_found(project_id)
        await self._guarded(self._store.delete(project))
        await self._guarded(self._session.commit())

    async def list_assets(self, project_id: uuid.UUID, *, limit: int, offset: int) -> AssetList:
        project: Project | None = await self._guarded(self._store.get(project_id))
        if project is None:
            raise _project_not_found(project_id)
        assets, total = await self._guarded(
            self._store.list_assets(project_id=project_id, limit=limit, offset=offset)
        )
        return AssetList(
            items=[AssetRead.model_validate(asset) for asset in assets],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def create_asset(self, project_id: uuid.UUID, payload: AssetCreate) -> AssetRead:
        project: Project | None = await self._guarded(self._store.get(project_id))
        if project is None:
            raise _project_not_found(project_id)
        asset = await self._guarded(
            self._store.create_asset(
                project_id=project_id,
                kind=payload.kind,
                filename=payload.filename,
                mime_type=payload.mime_type,
                size_bytes=payload.size_bytes,
            )
        )
        await self._guarded(self._session.commit())
        return AssetRead.model_validate(asset)


def _project_not_found(project_id: uuid.UUID) -> AppError:
    return AppError(
        404,
        PROJECT_NOT_FOUND,
        "Project not found",
        details={"project_id": str(project_id)},
    )
