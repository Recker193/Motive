"""HTTP transport for projects and assets: validate, decode, encode.

Routers do not run SQL and do not hold business rules. They take an already
validated body, call the service, and return a response model.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.modules.projects.schemas import (
    AssetCreate,
    AssetList,
    AssetRead,
    ProjectCreate,
    ProjectList,
    ProjectRead,
    ProjectUpdate,
)
from app.modules.projects.service import ProjectService

router = APIRouter(prefix="/projects", tags=["projects"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]


def get_service(request: Request, session: SessionDep) -> ProjectService:
    settings = request.app.state.settings
    return ProjectService(session, timeout_seconds=settings.db_timeout_seconds)


ServiceDep = Annotated[ProjectService, Depends(get_service)]

Limit = Annotated[int, Query(ge=1, le=100, description="Maximum items to return")]
Offset = Annotated[int, Query(ge=0, description="Items to skip")]


@router.post(
    "",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a project",
)
async def create_project(payload: ProjectCreate, service: ServiceDep) -> ProjectRead:
    return await service.create_project(payload)


@router.get("", response_model=ProjectList, summary="List projects")
async def list_projects(service: ServiceDep, limit: Limit = 20, offset: Offset = 0) -> ProjectList:
    return await service.list_projects(limit=limit, offset=offset)


@router.get("/{project_id}", response_model=ProjectRead, summary="Get one project")
async def get_project(project_id: uuid.UUID, service: ServiceDep) -> ProjectRead:
    return await service.get_project(project_id)


@router.patch("/{project_id}", response_model=ProjectRead, summary="Update a project")
async def update_project(
    project_id: uuid.UUID, payload: ProjectUpdate, service: ServiceDep
) -> ProjectRead:
    return await service.update_project(project_id, payload)


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a project and its asset metadata",
)
async def delete_project(project_id: uuid.UUID, service: ServiceDep) -> Response:
    await service.delete_project(project_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{project_id}/assets",
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register asset metadata",
)
async def create_asset(
    project_id: uuid.UUID, payload: AssetCreate, service: ServiceDep
) -> AssetRead:
    return await service.create_asset(project_id, payload)


@router.get(
    "/{project_id}/assets",
    response_model=AssetList,
    summary="List asset metadata of a project",
)
async def list_assets(
    project_id: uuid.UUID, service: ServiceDep, limit: Limit = 20, offset: Offset = 0
) -> AssetList:
    return await service.list_assets(project_id, limit=limit, offset=offset)
