"""Concept route: key resolution and output shaping, with Claude mocked."""

from app.main import app
from app.routers.concept import ConceptCard, get_concept_writer


def test_concept_needs_a_key(client, make_user, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    alice = make_user()
    response = client.post(
        "/api/v1/generate/concept", json={"brief": "neon night market"}, headers=alice["headers"]
    )
    assert response.status_code == 503
    assert response.json()["code"] == "ai_not_configured"
    status = client.get("/api/v1/settings/ai", headers=alice["headers"]).json()
    assert status["server_key"] is False


def test_concept_uses_header_key_and_shapes_output(client, make_user):
    seen = {}

    def fake(brief: str, key: str, model: str) -> ConceptCard:
        seen.update(brief=brief, key=key)
        return ConceptCard(
            title=" NIGHT MARKET ",
            moodWords=["electric", "humid", "", "crowded"],
            composition="Lanterns frame a central stall.",
            colorDirection="Tangerine over velvet red.",
        )

    app.dependency_overrides[get_concept_writer] = lambda: fake
    try:
        alice = make_user()
        response = client.post(
            "/api/v1/generate/concept",
            json={"brief": "neon night market"},
            headers={**alice["headers"], "X-Motive-AI-Key": "test-key"},
        )
    finally:
        app.dependency_overrides.pop(get_concept_writer, None)
    assert response.status_code == 200, response.text
    body = response.json()
    assert seen == {"brief": "neon night market", "key": "test-key"}
    assert body["title"] == "NIGHT MARKET"
    assert body["moodWords"] == ["electric", "humid", "crowded"]
    assert body["provider"] == "claude"


def test_concept_requires_login(client):
    response = client.post("/api/v1/generate/concept", json={"brief": "x y z"})
    assert response.status_code == 401
