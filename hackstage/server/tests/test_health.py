"""Health and readiness behaviour."""

from __future__ import annotations

import httpx
import pytest
from app.core.config import Settings


@pytest.mark.anyio
async def test_health_is_ok(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.anyio
async def test_ready_reports_database_up(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


@pytest.mark.anyio
async def test_ready_returns_503_when_database_is_down(tmp_path) -> None:
    # A SQLite file inside a missing directory cannot be opened, which simulates
    # an unreachable database without needing a server.
    broken = Settings(
        app_env="test",
        log_level="CRITICAL",
        database_url=f"sqlite+aiosqlite:///{tmp_path / 'missing-dir' / 'db.sqlite'}",
    )
    from app.main import create_app

    application = create_app(broken)
    transport = httpx.ASGITransport(app=application)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as http:
            response = await http.get("/api/v1/health/ready")
    finally:
        await application.state.database.dispose()

    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "sqlite" not in body["error"]["message"].lower()
