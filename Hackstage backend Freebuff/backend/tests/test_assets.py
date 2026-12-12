"""Upload, listing, streaming and deletion tests for assets."""

import base64

from fastapi.testclient import TestClient

# A small valid 1x1 PNG. The API does not decode images, but a real image makes
# the test closer to a browser upload.
PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXQAAAAASUVORK5CYII="
)


def _create_project(client: TestClient, headers: dict) -> int:
    response = client.post(
        "/api/v1/projects",
        json={"title": "Uploads", "type": "mixed"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_upload_list_download_and_delete(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    bob = make_user("bob")
    project_id = _create_project(client, alice["headers"])

    upload = client.post(
        f"/api/v1/projects/{project_id}/assets",
        files={"file": ("cover.png", PNG_BYTES, "image/png")},
        headers=alice["headers"],
    )
    assert upload.status_code == 201, upload.text
    asset = upload.json()
    assert asset["kind"] == "image"
    assert asset["source"] == "upload"
    assert asset["origin"] == "artist"
    assert asset["mime_type"] == "image/png"
    assert asset["size_bytes"] == len(PNG_BYTES)
    assert asset["path"].startswith("uploads/")

    listing = client.get(
        f"/api/v1/projects/{project_id}/assets",
        headers=alice["headers"],
    )
    assert listing.status_code == 200
    assert listing.json()["total"] == 1

    file_response = client.get(
        f"/api/v1/assets/{asset['id']}/file",
        headers=alice["headers"],
    )
    assert file_response.status_code == 200
    assert file_response.content == PNG_BYTES
    assert file_response.headers["content-type"] == "image/png"

    # Bob is not the owner and the asset has no public post yet.
    forbidden = client.get(
        f"/api/v1/assets/{asset['id']}/file",
        headers=bob["headers"],
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "forbidden"

    deleted = client.delete(
        f"/api/v1/assets/{asset['id']}",
        headers=alice["headers"],
    )
    assert deleted.status_code == 204

    missing = client.get(
        f"/api/v1/assets/{asset['id']}/file",
        headers=alice["headers"],
    )
    assert missing.status_code == 404
    assert missing.json()["code"] == "asset_not_found"


def test_upload_can_keep_an_engine_origin(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])

    upload = client.post(
        f"/api/v1/projects/{project_id}/assets",
        files={"file": ("motion.gif", b"GIF89a", "image/gif")},
        data={"origin": "engine"},
        headers=alice["headers"],
    )
    assert upload.status_code == 201, upload.text
    assert upload.json()["origin"] == "engine"
    assert upload.json()["parent_asset_id"] is None


def test_upload_rejects_an_ai_origin(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])

    upload = client.post(
        f"/api/v1/projects/{project_id}/assets",
        files={"file": ("reference.png", PNG_BYTES, "image/png")},
        data={"origin": "ai"},
        headers=alice["headers"],
    )
    assert upload.status_code == 422
    assert upload.json()["code"] == "validation_error"


def test_rejects_unsupported_file_type(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])

    response = client.post(
        f"/api/v1/projects/{project_id}/assets",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        headers=alice["headers"],
    )
    assert response.status_code == 400
    assert response.json()["code"] == "unsupported_file_type"
    assert set(response.json()) == {"detail", "code"}
