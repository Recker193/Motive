"""Database engine, session factory and the FastAPI session dependency."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from typing import Any

from fastapi import Request
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

from app.db.base import Base

logger = logging.getLogger(__name__)


def _engine_options(url: str, echo: bool) -> dict[str, Any]:
    options: dict[str, Any] = {"echo": echo, "pool_pre_ping": True}
    if url.startswith("sqlite"):
        # An in-memory SQLite database exists only as long as one connection, so
        # every session must share the same connection.
        if ":memory:" in url:
            options["poolclass"] = StaticPool
        options["connect_args"] = {"check_same_thread": False}
    else:
        # PostgreSQL/asyncpg: fail fast instead of hanging when the server is gone.
        options["connect_args"] = {"timeout": 5}
    return options


class Database:
    """Owns one async engine and the session factory that goes with it.

    Holds no request state, so one instance is shared by the whole process.
    """

    def __init__(self, url: str, *, echo: bool = False) -> None:
        self.url = url
        self.engine: AsyncEngine = create_async_engine(url, **_engine_options(url, echo))
        # `expire_on_commit=False` keeps loaded values readable after commit,
        # which lets the router serialize the object without another query.
        self.sessionmaker = async_sessionmaker(
            self.engine, class_=AsyncSession, expire_on_commit=False
        )

    async def dispose(self) -> None:
        await self.engine.dispose()

    async def ping(self) -> None:
        """Run the cheapest possible query. Raises if the database is unreachable."""
        from sqlalchemy import text

        async with self.engine.connect() as connection:
            await connection.execute(text("SELECT 1"))

    async def create_all(self) -> None:
        """Create tables directly from the models.

        Used by tests and by a quick local start. Real environments use Alembic.
        """
        async with self.engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)

    async def drop_all(self) -> None:
        async with self.engine.begin() as connection:
            await connection.run_sync(Base.metadata.drop_all)


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: one database session per request.

    The `yield` makes this a generator dependency: FastAPI runs the code before
    `yield`, hands the session to the endpoint, then runs the rest to close it.
    """
    database: Database = request.app.state.database
    async with database.sessionmaker() as session:
        yield session
