"""Account deletion: password check, full removal, files gone."""

from fastapi.testclient import TestClient

from tests.conftest import TEST_ROOT


def _delete(client: TestClient, user: dict, password: str):
    return client.request("DELETE", "/api/v1/users/me", json={"password": password}, headers=user["headers"])


def test_wrong_password_keeps_the_account(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    assert _delete(client, alice, "not-the-password").status_code == 403
    assert client.get("/api/v1/auth/me", headers=alice["headers"]).status_code == 200


def test_delete_removes_account_data_and_files_but_not_other_users(client: TestClient, make_user, user_password) -> None:
    alice, bob = make_user("alice"), make_user("bob")
    for u in (alice, bob):
        project = client.post("/api/v1/projects", json={"title": "P", "description": "", "type": "image"}, headers=u["headers"]).json()
        client.post(f"/api/v1/projects/{project['id']}/tasks", json={"title": "t"}, headers=u["headers"])
        up = client.post(
            f"/api/v1/projects/{project['id']}/assets",
            files={"file": ("a.png", b"\x89PNG\r\n\x1a\n" + b"0" * 64, "image/png")},
            headers=u["headers"],
        )
        assert up.status_code == 201, up.text
    stored = lambda: [p for p in (TEST_ROOT / "storage").rglob("*") if p.is_file()]
    assert len(stored()) == 2

    assert _delete(client, alice, user_password).status_code == 204
    assert client.get("/api/v1/auth/me", headers=alice["headers"]).status_code == 401  # token no longer maps to a user
    assert client.post("/api/v1/auth/login", json={"username": "alice", "password": user_password}).status_code == 401
    assert client.get("/api/v1/users/alice").status_code == 404
    assert len(stored()) == 1
    assert client.get("/api/v1/projects", headers=bob["headers"]).json()["total"] == 1
