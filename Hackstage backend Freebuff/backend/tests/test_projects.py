"""Project CRUD and ownership tests."""

from fastapi.testclient import TestClient


def test_project_crud_is_limited_to_owner(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    bob = make_user("bob")

    created = client.post(
        "/api/v1/projects",
        json={
            "title": "Neon Postcards",
            "description": "Night city studies",
            "type": "image",
        },
        headers=alice["headers"],
    )
    assert created.status_code == 201
    project = created.json()
    assert project["owner_id"] == alice["data"]["id"]
    assert project["type"] == "image"

    project_id = project["id"]

    listing = client.get("/api/v1/projects", headers=alice["headers"])
    assert listing.status_code == 200
    assert listing.json()["total"] == 1
    assert listing.json()["items"][0]["id"] == project_id

    # Bob cannot see or open Alice's project.
    bob_listing = client.get("/api/v1/projects", headers=bob["headers"])
    assert bob_listing.json()["total"] == 0

    hidden = client.get(f"/api/v1/projects/{project_id}", headers=bob["headers"])
    assert hidden.status_code == 404
    assert hidden.json()["code"] == "project_not_found"

    updated = client.patch(
        f"/api/v1/projects/{project_id}",
        json={"title": "Neon Postcards Vol. 2"},
        headers=alice["headers"],
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "Neon Postcards Vol. 2"

    deleted = client.delete(
        f"/api/v1/projects/{project_id}",
        headers=alice["headers"],
    )
    assert deleted.status_code == 204

    missing = client.get(f"/api/v1/projects/{project_id}", headers=alice["headers"])
    assert missing.status_code == 404
