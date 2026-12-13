"""FastAPI app factory and startup code."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import app.models  # noqa: F401  Import registers every model with SQLAlchemy.
from app.config import get_settings
from app.core.errors import register_exception_handlers
from app.database import Base, engine
from app.routers import (
    archive, assets, assist, auth, chat, concept, generate, organise, posts, projects, subscription, users,
)
from app.services.storage import get_storage_service

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Run startup work before the server accepts requests.

    FastAPI enters this context manager on startup and exits it on shutdown.
    For this small project, creating the tables on startup is enough. A larger
    project would run Alembic migrations here instead.
    """
    get_storage_service().ensure_root()
    Base.metadata.create_all(bind=engine)
    yield


def create_app() -> FastAPI:
    application = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description=(
            "Hackstage backend: users, projects, assets, mock generation "
            "and a public feed."
        ),
        lifespan=lifespan,
    )

    # The browser sends a preflight request before cross-origin API calls.
    # CORSMiddleware answers it and adds the access-control headers.
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(application)

    @application.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        """Liveness for the dev script and the web status chip."""
        return {"status": "ok"}

    application.include_router(auth.router, prefix=settings.api_v1_prefix)
    application.include_router(users.router, prefix=settings.api_v1_prefix)
    application.include_router(projects.router, prefix=settings.api_v1_prefix)
    application.include_router(assets.router, prefix=settings.api_v1_prefix)
    application.include_router(assist.router, prefix=settings.api_v1_prefix)
    application.include_router(concept.router, prefix=settings.api_v1_prefix)
    application.include_router(organise.router, prefix=settings.api_v1_prefix)
    application.include_router(archive.router, prefix=settings.api_v1_prefix)
    application.include_router(chat.router, prefix=settings.api_v1_prefix)
    application.include_router(generate.router, prefix=settings.api_v1_prefix)
    application.include_router(posts.router, prefix=settings.api_v1_prefix)
    application.include_router(subscription.router, prefix=settings.api_v1_prefix)
    return application


app = create_app()
