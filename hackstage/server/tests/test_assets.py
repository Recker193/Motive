"""Asset metadata: create and list, plus invalid input."""

from __future__ import annotations

import uuid

import httpx
import pytest

VALID_ASSET = {
    "kind": "image",
    "filename": "cover.png",
    "mime_type": "image/png",
    "size_bytes": 2048,
}


async def create_project(client: httpx.AsyncClient) -> dict:
    response = await client.post("/api/v1/projects", json={"title": "Album cover"})
    assert response.status_code == 201
    return response.json()


@pytest.mark.anyio
async def test_create_asset_returns_201_with_fields(client: httpx.AsyncClient) -> None:
    project = await create_project(client)

    response = await client.post(f"/api/v1/projects/{project['id']}/assets", json=VALID_ASSET)
    assert response.status_code == 201, response.text
    asset = response.json()
    uuid.UUID(asset["id"])
    assert asset["project_id"] == project["id"]
    assert asset["kind"] == "image"
    assert asset["filename"] == "cover.png"
    assert asset["mime_type"] == "image/png"
    assert asset["size_bytes"] == 2048
    assert asset["created_at"]


@pytest.mark.anyio
async def test_list_assets_is_paginated(client: httpx.AsyncClient) -> None:
    project = await create_project(client)
    for kind, name in (("audio", "song.wav"), ("video", "clip.mp4")):
        payload = {**VALID_ASSET, "kind": kind, "filename": name}
        created = await client.post(f"/api/v1/projects/{project['id']}/assets", json=payload)
        assert created.status_code == 201, created.text

    response = await client.get(
        f"/api/v1/projects/{project['id']}/assets", params={"limit": 1, "offset": 0}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert len(body["items"]) == 1


@pytest.mark.anyio
async def test_create_asset_with_invalid_kind_returns_422(client: httpx.AsyncClient) -> None:
    project = await create_project(client)
    payload = {**VALID_ASSET, "kind": "document"}

    response = await client.post(f"/api/v1/projects/{project['id']}/assets", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert any("kind" in detail["field"] for detail in body["error"]["details"])


@pytest.mark.anyio
@pytest.mark.parametrize(
    "payload",
    [
        {**VALID_ASSET, "size_bytes": 0},
        {**VALID_ASSET, "size_bytes": -1},
        {**VALID_ASSET, "filename": ""},
        {**VALID_ASSET, "mime_type": ""},
    ],
)
async def test_invalid_asset_returns_422(client: httpx.AsyncClient, payload: dict) -> None:
    project = await create_project(client)
    response = await client.post(f"/api/v1/projects/{project['id']}/assets", json=payload)
    assert response.status_code == 422


@pytest.mark.anyio
async def test_asset_on_missing_project_returns_404(client: httpx.AsyncClient) -> None:
    missing_id = uuid.uuid4()

    created = await client.post(f"/api/v1/projects/{missing_id}/assets", json=VALID_ASSET)
    assert created.status_code == 404
    assert created.json()["error"]["code"] == "PROJECT_NOT_FOUND"

    listed = await client.get(f"/api/v1/projects/{missing_id}/assets")
    assert listed.status_code == 404
    assert listed.json()["error"]["code"] == "PROJECT_NOT_FOUND"


@pytest.mark.anyio
async def test_assets_are_removed_with_their_project(client: httpx.AsyncClient) -> None:
    project = await create_project(client)
    created = await client.post(f"/api/v1/projects/{project['id']}/assets", json=VALID_ASSET)
    assert created.status_code == 201

    deleted = await client.delete(f"/api/v1/projects/{project['id']}")
    assert deleted.status_code == 204
