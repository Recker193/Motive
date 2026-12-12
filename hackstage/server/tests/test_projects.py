"""Projects: happy path, pagination, 404 and 422."""

from __future__ import annotations

import uuid

import httpx
import pytest


async def create_project(
    client: httpx.AsyncClient,
    title: str = "Debut single",
    description: str | None = "First release",
) -> dict:
    response = await client.post(
        "/api/v1/projects", json={"title": title, "description": description}
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.anyio
async def test_create_project_returns_201_with_fields(client: httpx.AsyncClient) -> None:
    body = await create_project(client)

    # The id must be a real UUID, not just a string.
    uuid.UUID(body["id"])
    assert body["title"] == "Debut single"
    assert body["description"] == "First release"
    # Timestamps are always UTC with an explicit Z, also after a round trip
    # through SQLite (which drops the timezone).
    assert body["created_at"].endswith("Z")
    assert body["updated_at"].endswith("Z")
    listed = await client.get("/api/v1/projects")
    assert listed.json()["items"][0]["created_at"].endswith("Z")


@pytest.mark.anyio
async def test_create_project_without_description(client: httpx.AsyncClient) -> None:
    response = await client.post("/api/v1/projects", json={"title": "Video clip"})
    assert response.status_code == 201
    assert response.json()["description"] is None


@pytest.mark.anyio
async def test_list_projects_is_paginated(client: httpx.AsyncClient) -> None:
    for index in range(3):
        await create_project(client, title=f"Project {index}")

    first_page = await client.get("/api/v1/projects", params={"limit": 2, "offset": 0})
    assert first_page.status_code == 200
    first = first_page.json()
    assert first["total"] == 3
    assert first["limit"] == 2
    assert first["offset"] == 0
    assert len(first["items"]) == 2

    second_page = await client.get("/api/v1/projects", params={"limit": 2, "offset": 2})
    second = second_page.json()
    assert second["total"] == 3
    assert len(second["items"]) == 1

    ids = {item["id"] for item in first["items"]} | {item["id"] for item in second["items"]}
    assert len(ids) == 3


@pytest.mark.anyio
async def test_get_unknown_project_returns_404(client: httpx.AsyncClient) -> None:
    response = await client.get(f"/api/v1/projects/{uuid.uuid4()}")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "PROJECT_NOT_FOUND"
    assert body["error"]["message"] == "Project not found"
    assert body["error"]["details"]["project_id"]


@pytest.mark.anyio
async def test_update_project_changes_only_sent_fields(client: httpx.AsyncClient) -> None:
    created = await create_project(client)

    response = await client.patch(
        f"/api/v1/projects/{created['id']}", json={"description": "Now with a video"}
    )
    assert response.status_code == 200
    updated = response.json()
    assert updated["title"] == created["title"]
    assert updated["description"] == "Now with a video"
    assert updated["updated_at"] >= created["updated_at"]
    assert updated["updated_at"].endswith("Z")


@pytest.mark.anyio
async def test_delete_project_then_get_returns_404(client: httpx.AsyncClient) -> None:
    created = await create_project(client)

    deleted = await client.delete(f"/api/v1/projects/{created['id']}")
    assert deleted.status_code == 204
    assert deleted.content == b""

    missing = await client.get(f"/api/v1/projects/{created['id']}")
    assert missing.status_code == 404


@pytest.mark.anyio
@pytest.mark.parametrize(
    "payload",
    [
        {"title": ""},
        {"title": "x" * 121},
        {"title": "Okay", "description": "y" * 2001},
        {"title": "Okay", "unexpected": "field"},
        {"description": "no title"},
    ],
)
async def test_invalid_create_returns_422(client: httpx.AsyncClient, payload: dict) -> None:
    response = await client.post("/api/v1/projects", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert isinstance(body["error"]["details"], list)
    assert body["error"]["details"]


@pytest.mark.anyio
async def test_invalid_uuid_returns_422(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/projects/not-a-uuid")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.anyio
async def test_invalid_pagination_returns_422(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/projects", params={"limit": 0})
    assert response.status_code == 422


@pytest.mark.anyio
async def test_unknown_route_uses_error_envelope(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "ROUTE_NOT_FOUND"
