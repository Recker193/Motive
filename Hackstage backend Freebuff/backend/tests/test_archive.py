"""Tools archive: Pro entries are locked unless the viewer's plan is pro."""

from fastapi.testclient import TestClient

from app.services import archive

API = "/api/v1/archive"


def test_free_viewer_sees_pro_entries_locked(client: TestClient) -> None:
    body = client.get(API).json()
    assert body["plan"] == "free"
    by_id = {t["id"]: t for t in body["tools"]}
    assert by_id["blender"]["locked"] is False and by_id["blender"]["url"].startswith("https://")
    assert by_id["davinci-resolve"]["locked"] and by_id["davinci-resolve"]["url"].startswith("https://")  # link stays public
    assert by_id["davinci-resolve"]["bridge"] is True
    runway = by_id["runway"]
    assert runway["locked"] is True
    assert all(runway[f] is None for f in archive.LOCKED_FIELDS) and runway["url"]
    assert runway["name"] == "Runway" and runway["pricing"] == "freemium"  # still listed


def test_pro_subscription_unlocks_and_cancel_locks_again(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    assert client.get(API, headers=h).json()["plan"] == "free"  # signed in but not subscribed
    pro = next(p for p in client.get("/api/v1/plans").json() if p["name"] == "pro")
    assert client.post("/api/v1/subscription/checkout", json={"plan_id": pro["id"]}, headers=h).status_code == 201
    body = client.get(API, headers=h).json()
    assert body["plan"] == "pro" and not any(t["locked"] for t in body["tools"])
    assert next(t for t in body["tools"] if t["id"] == "runway")["summary"]
    assert client.get(API).json()["plan"] == "free"  # anonymous stays locked
    assert client.post("/api/v1/subscription/cancel", headers=h).status_code == 200
    assert client.get(API, headers=h).json()["plan"] == "free"


def test_filters_and_data_sanity(client: TestClient) -> None:
    oss = client.get(API, params={"pricing": "open-source"}).json()["tools"]
    assert oss and all(t["pricing"] == "open-source" for t in oss)
    assert [t["id"] for t in client.get(API, params={"q": "artcraft"}).json()["tools"]] == ["artcraft"]
    tools = archive._load()["tools"]
    assert len({t["id"] for t in tools}) == len(tools)
    assert all(t["url"].startswith("https://") for t in tools)
    assert all(t["tier"] in ("free", "pro") for t in tools)
    # open-source tools are set up by the user, so each says how
    assert all(t.get("setup") for t in tools if t["pricing"] == "open-source")
