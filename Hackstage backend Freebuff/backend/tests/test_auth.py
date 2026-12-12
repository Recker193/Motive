"""Basic authentication tests."""

from fastapi.testclient import TestClient


def test_register_login_and_me(client: TestClient, user_password: str) -> None:
    register = client.post(
        "/api/v1/auth/register",
        json={
            "username": "Alice",
            "email": "alice@example.com",
            "password": user_password,
            "display_name": "Alice Artist",
        },
    )
    assert register.status_code == 201
    body = register.json()
    assert body["username"] == "alice"  # Normalized to lower case.
    assert body["email"] == "alice@example.com"
    assert "hashed_password" not in body

    login = client.post(
        "/api/v1/auth/login",
        json={"username": "ALICE", "password": user_password},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    assert login.json()["token_type"] == "bearer"

    me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me.status_code == 200
    assert me.json()["display_name"] == "Alice Artist"


def test_duplicate_registration_uses_error_format(
    client: TestClient, user_password: str
) -> None:
    payload = {
        "username": "alice",
        "email": "alice@example.com",
        "password": user_password,
    }
    assert client.post("/api/v1/auth/register", json=payload).status_code == 201

    duplicate = client.post("/api/v1/auth/register", json=payload)
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "username_taken"
    assert set(duplicate.json()) == {"detail", "code"}


def test_bad_login_and_missing_token(client: TestClient, make_user) -> None:
    make_user("alice")

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"username": "alice", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401
    assert bad_login.json()["code"] == "invalid_credentials"

    anonymous = client.get("/api/v1/auth/me")
    assert anonymous.status_code == 401
    assert anonymous.json() == {
        "detail": "Authentication is required.",
        "code": "not_authenticated",
    }
