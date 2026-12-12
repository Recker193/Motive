"""FastAPI application factory.

Run it with:  uvicorn app.main:app --reload
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, reset_request_id, set_request_id
from app.db.session import Database
from app.modules.health.router import router as health_router
from app.modules.projects.router import router as projects_router

logger = logging.getLogger(__name__)

API_PREFIX = "/api/v1"

REQUEST_ID_HEADER = "X-Request-ID"


async def request_id_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Give every request an id, log one line at the end, and echo the id back."""
    request_id = request.headers.get(REQUEST_ID_HEADER) or uuid.uuid4().hex
    set_request_id(request_id)
    try:
        response = await call_next(request)
    finally:
        reset_request_id()
    response.headers[REQUEST_ID_HEADER] = request_id
    logger.info(
        "request_completed",
        extra={
            "method": request.method,
            "path": request.url.path,
            "status": response.status_code,
        },
    )
    return response


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application. Tests pass their own Settings for a temporary DB."""
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    # One shared database object for the whole process, reachable from any router
    # through `request.app.state.database`.
    database = Database(
        settings.database_url,
        echo=settings.db_echo,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        logger.info("app_starting", extra={"app_env": settings.app_env})
        try:
            yield
        finally:
            # Close pooled connections so the process can exit cleanly.
            await database.dispose()
            logger.info("app_stopped")

    app = FastAPI(
        title="Hackstage API",
        version="0.1.0",
        description=(
            "Foundation API for Hackstage: projects and media asset metadata. "
            "Every route is under /api/v1."
        ),
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.database = database

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=[REQUEST_ID_HEADER],
    )
    app.middleware("http")(request_id_middleware)

    register_exception_handlers(app)

    app.include_router(health_router, prefix=API_PREFIX)
    app.include_router(projects_router, prefix=API_PREFIX)
    return app


app = create_app()
