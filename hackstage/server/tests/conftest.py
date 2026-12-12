"""Shared test setup.

Every test gets its own application instance and its own temporary SQLite file,
so tests never touch a real database and never share state.
"""

from __future__ import annotations

from collections.abc import AsyncIterator

import httpx
import pytest
from app.core.config import Settings
from app.main import create_app
from fastapi import FastAPI


@pytest.fixture
def anyio_backend() -> str:
    """Run async tests on asyncio (the pytest plugin comes from anyio)."""
    return "asyncio"


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        app_env="test",
        log_level="WARNING",
        database_url=f"sqlite+aiosqlite:///{tmp_path / 'test.db'}",
        cors_origins="http://localhost:5173",
        db_timeout_seconds=5.0,
        db_echo=False,
    )


@pytest.fixture
async def app(settings: Settings) -> AsyncIterator[FastAPI]:
    application = create_app(settings)
    # Tests build the schema from the models; Alembic is checked separately.
    await application.state.database.create_all()
    try:
        yield application
    finally:
        await application.state.database.dispose()


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
        yield http


async def make_client(settings: Settings) -> httpx.AsyncClient:
    """Build a client for a second app instance (used by the DB-down test)."""
    application = create_app(settings)
    transport = httpx.ASGITransport(app=application)
    return httpx.AsyncClient(transport=transport, base_url="http://testserver")
