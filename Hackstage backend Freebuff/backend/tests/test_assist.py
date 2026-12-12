"""AI co-pilot route with Claude mocked."""

from app.main import app
from app.routers.assist import AssistOutput, get_assistant

DOC = {"width": 1080, "height": 1350, "background": "#2b1a12", "layers": []}


def _call(client, headers, **body):
    return client.post("/api/v1/ai/assist", json={"studio": "vector", "instruction": "add a title", "document": DOC, **body}, headers=headers)


def test_assist_returns_the_edited_document(client, make_user):
    seen = {}

    def fake(system, user, key, model):
        seen.update(system=system, user=user, key=key)
        return AssistOutput(summary="Added a title.", document_json='{"width":1080,"layers":[{"type":"text"}]}')

    app.dependency_overrides[get_assistant] = lambda: fake
    try:
        alice = make_user()
        response = _call(client, {**alice["headers"], "X-Motive-AI-Key": "k"})
    finally:
        app.dependency_overrides.pop(get_assistant, None)
    assert response.status_code == 200, response.text
    assert response.json()["document"]["layers"] == [{"type": "text"}]
    assert "2D poster" in seen["system"] and "add a title" in seen["user"] and seen["key"] == "k"


def test_assist_rejects_bad_json_unknown_studio_and_no_key(client, make_user, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    alice = make_user()
    assert _call(client, alice["headers"]).json()["code"] == "ai_not_configured"
    assert _call(client, alice["headers"], studio="audio").status_code == 422

    app.dependency_overrides[get_assistant] = lambda: (lambda *a: AssistOutput(summary="x", document_json="not json"))
    try:
        response = _call(client, {**alice["headers"], "X-Motive-AI-Key": "k"})
    finally:
        app.dependency_overrides.pop(get_assistant, None)
    assert response.json()["code"] == "ai_bad_document"
