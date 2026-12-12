"""Folders, tags, search, tasks, reminders and auto-organise."""

import base64
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXQAAAAASUVORK5CYII="
)
API = "/api/v1"


def _project(client: TestClient, h: dict) -> int:
    return client.post(f"{API}/projects", json={"title": "P", "type": "mixed"}, headers=h).json()["id"]


def _upload(client: TestClient, h: dict, pid: int, name: str) -> dict:
    r = client.post(f"{API}/projects/{pid}/assets", files={"file": (name, PNG, "image/png")}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_tags_folders_search_and_isolation(client: TestClient, make_user) -> None:
    alice, bob = make_user("alice"), make_user("bob")
    h = alice["headers"]
    pid = _project(client, h)
    a = _upload(client, h, pid, "night-jazz-cover.png")
    _upload(client, h, pid, "logo.png")

    folder = client.post(f"{API}/projects/{pid}/folders", json={"name": "Jazz"}, headers=h).json()
    r = client.patch(f"{API}/assets/{a['id']}/organise", json={"tags": ["Poster!", "poster", "Jazz Night"], "folder_id": folder["id"]}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["tags"] == ["poster", "jazz night"]

    def find(**q):
        return [i["filename"] for i in client.get(f"{API}/projects/{pid}/files", params=q, headers=h).json()["items"]]

    assert find(tag="poster") == ["night-jazz-cover.png"]
    assert find(q="JAZZ") == ["night-jazz-cover.png"]
    assert find(folder_id=folder["id"]) == ["night-jazz-cover.png"]
    assert find(unfiled="true") == ["logo.png"]
    assert find(q="100%") == []  # LIKE wildcards are escaped
    assert len(find()) == 2

    # another user cannot see or touch them
    assert client.get(f"{API}/projects/{pid}/files", headers=bob["headers"]).status_code == 404
    assert client.patch(f"{API}/assets/{a['id']}/organise", json={"tags": ["x"]}, headers=bob["headers"]).status_code == 404

    # deleting a folder unfiles, never deletes, the file
    assert client.delete(f"{API}/folders/{folder['id']}", headers=h).status_code == 204
    assert sorted(find(unfiled="true")) == ["logo.png", "night-jazz-cover.png"]


def test_folder_cycle_is_refused(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    pid = _project(client, h)
    a = client.post(f"{API}/projects/{pid}/folders", json={"name": "A"}, headers=h).json()
    b = client.post(f"{API}/projects/{pid}/folders", json={"name": "B", "parent_id": a["id"]}, headers=h).json()
    r = client.patch(f"{API}/folders/{a['id']}", json={"parent_id": b["id"]}, headers=h)
    assert r.status_code == 422 and r.json()["code"] == "folder_cycle"


def test_tasks_reminders_and_file_classification(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    pid = _project(client, h)
    past = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    future = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    due = client.post(f"{API}/projects/{pid}/tasks", json={"title": "Finish festival poster", "assignee": "Ana", "remind_at": past}, headers=h).json()
    client.post(f"{API}/projects/{pid}/tasks", json={"title": "Later", "remind_at": future}, headers=h)

    rem = client.get(f"{API}/tasks/reminders", headers=h).json()
    assert [t["id"] for t in rem] == [due["id"]]
    client.post(f"{API}/tasks/{due['id']}/dismiss", headers=h)
    assert client.get(f"{API}/tasks/reminders", headers=h).json() == []

    # Quick file: a file named after the task is tagged and matched to it
    asset = _upload(client, h, pid, "festival-poster-v2.png")
    c = client.post(f"{API}/assets/{asset['id']}/classify", headers=h).json()
    assert c["task_id"] == due["id"]
    assert {"festival", "poster", "image"} <= set(c["tags"])
    tasks = client.get(f"{API}/projects/{pid}/tasks", headers=h).json()
    assert next(t for t in tasks if t["id"] == due["id"])["file_count"] == 1

    # marking done stops reminders and task matching
    client.patch(f"{API}/tasks/{due['id']}", json={"status": "done", "remind_at": past}, headers=h)
    assert client.get(f"{API}/tasks/reminders", headers=h).json() == []


def test_auto_organise_sorts_by_kind_without_an_engine(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    pid = _project(client, h)
    _upload(client, h, pid, "a.png")
    r = client.post(f"{API}/projects/{pid}/organise", headers=h)
    assert r.status_code == 200 and r.json() == {"moved": 1}
    names = [f["name"] for f in client.get(f"{API}/projects/{pid}/folders", headers=h).json()]
    assert names == ["Images"]
    assert client.post(f"{API}/projects/{pid}/organise", headers=h).json() == {"moved": 0}
