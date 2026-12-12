"""Health endpoints for probes and for the frontend's connection check."""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Request
from sqlalchemy.exc import SQLAlchemyError

from app.core.errors import DATABASE_UNAVAILABLE, AppError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/health", tags=["health"])


@router.get("", summary="Liveness: the process answers")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get(
    "/ready",
    summary="Readiness: the database answers",
    responses={503: {"description": "Database is not reachable"}},
)
async def ready(request: Request) -> dict[str, str]:
    database = request.app.state.database
    timeout = request.app.state.settings.db_timeout_seconds
    try:
        async with asyncio.timeout(timeout):
            await database.ping()
    except (TimeoutError, SQLAlchemyError, OSError) as exc:
        # The log keeps the real reason; the response stays short and safe.
        logger.warning("readiness_failed", extra={"reason": type(exc).__name__})
        raise AppError(
            503,
            DATABASE_UNAVAILABLE,
            "Database is not reachable",
        ) from exc
    return {"status": "ready"}
