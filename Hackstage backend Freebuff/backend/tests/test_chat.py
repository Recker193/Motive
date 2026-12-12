"""Quick chat and assignment maker, with a scripted fake Claude client."""

import json
from types import SimpleNamespace as NS

from fastapi.testclient import TestClient

from app.main import app
from app.services import chat as chat_svc

API = "/api/v1"


def _text(t):
    return NS(type="text", text=t)


def _resp(content, stop="end_turn"):
    return NS(content=content, stop_reason=stop)


class FakeClient:
    def __init__(self, replies):
        self.replies, self.calls = list(replies), []
        self.beta = NS(messages=NS(create=self._create))
        self.messages = NS(create=self._create)

    def _create(self, **kw):
        self.calls.append(kw)
        return self.replies.pop(0)


def _project(client, h):
    return client.post(f"{API}/projects", json={"title": "P", "type": "mixed"}, headers=h).json()["id"]


def _use(fake):
    app.dependency_overrides[chat_svc.get_client] = lambda: fake


def teardown_function():
    app.dependency_overrides.clear()


def test_chat_runs_a_tool_then_answers(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    pid = _project(client, h)
    use = NS(type="tool_use", id="t1", name="create_task", input={"title": "Book the venue", "assignee": "Ana", "due_in_days": 3})
    fake = FakeClient([_resp([use], "tool_use"), _resp([_text("Created the task.")])])
    _use(fake)
    r = client.post(f"{API}/chat", json={"project_id": pid, "view": "tasks", "messages": [{"role": "user", "content": "add a task"}]}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["reply"] == "Created the task."
    tasks = client.get(f"{API}/projects/{pid}/tasks", headers=h).json()
    assert [(t["title"], t["assignee"]) for t in tasks] == [("Book the venue", "Ana")]
    # the model saw the window, and the tool result went back as one user message
    assert "'tasks'" in fake.calls[0]["system"]
    last = fake.calls[1]["messages"][-1]
    assert last["role"] == "user" and last["content"][0]["type"] == "tool_result"
    assert fake.calls[0]["model"] == "claude-opus-5-5"


def test_chat_tool_errors_reach_the_model_and_refusals_are_polite(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    pid = _project(client, h)
    bad = NS(type="tool_use", id="t1", name="tag_file", input={"asset_id": 999, "tags": ["x"]})
    fake = FakeClient([_resp([bad], "tool_use"), _resp([], "refusal")])
    _use(fake)
    r = client.post(f"{API}/chat", json={"project_id": pid, "messages": [{"role": "user", "content": "tag"}]}, headers=h)
    assert r.status_code == 200
    assert fake.calls[1]["messages"][-1]["content"][0]["is_error"] is True
    assert "can't help" in r.json()["reply"]


def test_chat_needs_key_login_and_own_project(client: TestClient, make_user) -> None:
    alice, bob = make_user("alice"), make_user("bob")
    pid = _project(client, alice["headers"])
    body = {"project_id": pid, "messages": [{"role": "user", "content": "hi"}]}
    assert client.post(f"{API}/chat", json=body).status_code == 401
    chat_svc.get_client.cache_clear()
    r = client.post(f"{API}/chat", json=body, headers=alice["headers"])
    assert r.status_code == 503 and r.json()["code"] == "chat_not_configured"
    _use(FakeClient([_resp([_text("x")])]))
    assert client.post(f"{API}/chat", json=body, headers=bob["headers"]).status_code == 404


def test_assignment_maker_creates_tasks_for_listed_people_only(client: TestClient, make_user) -> None:
    h = make_user("alice")["headers"]
    pid = _project(client, h)
    plan = {"tasks": [
        {"title": "Design poster", "notes": "A3", "assignee": "Ana", "due_in_days": 2},
        {"title": "Print", "notes": "", "assignee": "Mallory", "due_in_days": None},
    ]}
    fake = FakeClient([_resp([_text(json.dumps(plan))])])
    _use(fake)
    r = client.post(f"{API}/projects/{pid}/assignments", json={"brief": "Festival poster by Friday", "people": ["Ana", "Bo"]}, headers=h)
    assert r.status_code == 201, r.text
    got = r.json()
    assert [(t["title"], t["assignee"]) for t in got] == [("Design poster", "Ana"), ("Print", None)]
    assert got[0]["due_at"] is not None and got[1]["due_at"] is None
    assert fake.calls[0]["output_config"]["format"]["type"] == "json_schema"
