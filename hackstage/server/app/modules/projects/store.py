"""Persistence for projects and assets. SQL lives here and nowhere else.

Every query is built with SQLAlchemy expressions, which the driver sends as
parameterized SQL, so user input can never become part of a query string.
"""

from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.projects.models import Asset, Project


class ProjectStore:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list(self, *, limit: int, offset: int) -> tuple[list[Project], int]:
        total = await self._session.scalar(select(func.count()).select_from(Project))
        result = await self._session.scalars(
            select(Project)
            .order_by(Project.created_at.desc(), Project.id)
            .limit(limit)
            .offset(offset)
        )
        return list(result), int(total or 0)

    async def get(self, project_id: uuid.UUID) -> Project | None:
        return await self._session.get(Project, project_id)

    async def create(self, *, title: str, description: str | None) -> Project:
        project = Project(title=title, description=description)
        self._session.add(project)
        await self._session.flush()
        return project

    async def delete(self, project: Project) -> None:
        await self._session.delete(project)
        await self._session.flush()

    async def list_assets(
        self, *, project_id: uuid.UUID, limit: int, offset: int
    ) -> tuple[list[Asset], int]:
        total = await self._session.scalar(
            select(func.count()).select_from(Asset).where(Asset.project_id == project_id)
        )
        result = await self._session.scalars(
            select(Asset)
            .where(Asset.project_id == project_id)
            .order_by(Asset.created_at.desc(), Asset.id)
            .limit(limit)
            .offset(offset)
        )
        return list(result), int(total or 0)

    async def create_asset(
        self,
        *,
        project_id: uuid.UUID,
        kind: str,
        filename: str,
        mime_type: str,
        size_bytes: int,
    ) -> Asset:
        asset = Asset(
            project_id=project_id,
            kind=kind,
            filename=filename,
            mime_type=mime_type,
            size_bytes=size_bytes,
        )
        self._session.add(asset)
        await self._session.flush()
        return asset
