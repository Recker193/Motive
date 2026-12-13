"""Pytest setup: use a temporary SQLite database and storage folder.

Environment variables are set before the app is imported, because the settings
and database engine are created at import time.
"""

import json
import os
import secrets
import shutil
import sys
import tempfile
from collections.abc import Callable, Generator
from pathlib import Path

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

TEST_ROOT = Path(tempfile.mkdtemp(prefix="hackstage-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(TEST_ROOT / 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(TEST_ROOT / "storage")
os.environ["JWT_SECRET_KEY"] = secrets.token_urlsafe(48)
os.environ["MAX_UPLOAD_SIZE_MB"] = "1"

from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.subscription import Plan  # noqa: E402


@pytest.fixture(scope="session")
def client() -> Generator[TestClient, None, None]:
    # The context manager runs the app lifespan, which creates the tables.
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def reset_state() -> Generator[None, None, None]:
    """Give each test a clean database and storage folder."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    storage = TEST_ROOT / "storage"
    shutil.rmtree(storage, ignore_errors=True)
    storage.mkdir(parents=True, exist_ok=True)

    # Seed subscription plans
    with SessionLocal() as db:
        free_plan = Plan(
            name="free",
            display_name="Free",
            price_monthly=0,
            features=json.dumps([
                "5 projects",
                "Basic asset tools",
                "Standard export quality",
            ]),
        )
        pro_plan = Plan(
            name="pro",
            display_name="Pro",
            price_monthly=999,
            features=json.dumps([
                "Unlimited projects",
                "HD export quality",
                "Advanced asset tools",
                "Priority support",
            ]),
        )
        db.add_all([free_plan, pro_plan])
        db.commit()

    yield


@pytest.fixture
def user_password() -> str:
    """Return a random password, so no password is written in the test code."""
    return secrets.token_urlsafe(16)


@pytest.fixture
def make_user(
    client: TestClient,
    user_password: str,
) -> Callable[..., dict]:
    """Return a helper that registers a user and logs in.

    Keeping this in a fixture avoids repeating the same five lines in every
    test that needs an authenticated request.
    """

    def factory(
        username: str = "alice",
        email: str | None = None,
        password: str = user_password,
    ) -> dict:
        email = email or f"{username}@example.com"
        response = client.post(
            "/api/v1/auth/register",
            json={
                "username": username,
                "email": email,
                "password": password,
                "display_name": username.title(),
            },
        )
        assert response.status_code == 201, response.text

        login = client.post(
            "/api/v1/auth/login",
            json={"username": username, "password": password},
        )
        assert login.status_code == 200, login.text
        token = login.json()["access_token"]
        return {
            "data": response.json(),
            "token": token,
            "headers": {"Authorization": f"Bearer {token}"},
        }

    return factory
