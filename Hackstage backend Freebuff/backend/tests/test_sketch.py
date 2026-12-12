"""The image concept sketch: key handling, labelling, validation and errors.

Every test injects the sketch writer or a fake HTTP transport, so no real key
and no network call is ever used.
"""

from types import SimpleNamespace

import anthropic
import httpx2 as httpx
import pytest

from app.core.errors import AppError
from app.main import app
from app.routers import generate
from app.services.sketch import SvgSketch, claude_sketch, clean_svg, get_sketch_writer

SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="10" height="10" fill="#2b1a12"/></svg>'


def _settings(monkeypatch, *, server_key=None):
    monkeypatch.setattr(
        generate,
        "get_settings",
        lambda: SimpleNamespace(anthropic_api_key=server_key, motive_ai_model="test-model"),
    )


def _project(client, headers):
    response = client.post(
        "/api/v1/projects",
        json={"title": "Sketch", "type": "image"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_sketch_uses_the_caller_key_and_is_labelled_ai_generated(client, make_user, monkeypatch):
    _settings(monkeypatch)
    seen = {}

    def fake(prompt, key, model):
        seen.update(prompt=prompt, key=key, model=model)
        return SvgSketch(svg=SVG)

    app.dependency_overrides[get_sketch_writer] = lambda: fake
    try:
        alice = make_user()
        project_id = _project(client, alice["headers"])
        response = client.post(
            "/api/v1/generate/image",
            json={"project_id": project_id, "prompt": "a velvet jazz club", "options": {}},
            headers={**alice["headers"], "X-Motive-AI-Key": "caller-key"},
        )
    finally:
        app.dependency_overrides.pop(get_sketch_writer, None)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["ai_generated"] is True
    assert body["provider"] == "claude"
    assert body["origin"] == "ai"
    assert body["mime_type"] == "image/svg+xml"
    assert seen == {"prompt": "a velvet jazz club", "key": "caller-key", "model": "test-model"}

    stored = client.get(f"/api/v1/assets/{body['id']}/file", headers=alice["headers"])
    assert stored.status_code == 200
    assert stored.content.decode("utf-8") == SVG


def test_without_a_key_the_route_keeps_the_labelled_mock(client, make_user, monkeypatch):
    _settings(monkeypatch)
    alice = make_user()
    project_id = _project(client, alice["headers"])
    response = client.post(
        "/api/v1/generate/image",
        json={"project_id": project_id, "prompt": "a calm studio", "options": {}},
        headers=alice["headers"],
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["ai_generated"] is False
    assert body["provider"] == "mock"
    assert body["origin"] == "ai"


def test_unsafe_or_malformed_svg_is_rejected(client, make_user, monkeypatch):
    _settings(monkeypatch)

    def fake(prompt, key, model):
        return SvgSketch(svg="<svg><script>alert(1)</script></svg>")

    app.dependency_overrides[get_sketch_writer] = lambda: fake
    try:
        alice = make_user()
        project_id = _project(client, alice["headers"])
        response = client.post(
            "/api/v1/generate/image",
            json={"project_id": project_id, "prompt": "sketch", "options": {}},
            headers={**alice["headers"], "X-Motive-AI-Key": "k"},
        )
    finally:
        app.dependency_overrides.pop(get_sketch_writer, None)

    assert response.status_code == 502
    assert response.json()["code"] == "ai_bad_image"


def test_clean_svg_accepts_a_plain_document_and_limits_size():
    assert clean_svg(f"  {SVG}  ") == SVG
    with pytest.raises(AppError) as too_big:
        clean_svg("<svg>" + "x" * 200_000 + "</svg>")
    assert too_big.value.code == "ai_bad_image"


def test_clean_svg_strips_a_markdown_fence_and_xml_prolog():
    fenced = f'```svg\n<?xml version="1.0" encoding="UTF-8"?>\n{SVG}\n```'
    assert clean_svg(fenced) == SVG


@pytest.mark.parametrize(
    ("status_code", "expected_status", "expected_code"),
    [
        (401, 400, "ai_key_invalid"),
        (429, 429, "ai_rate_limited"),
        (500, 502, "ai_failed"),
    ],
)
def test_provider_errors_are_mapped_without_network(
    monkeypatch, status_code, expected_status, expected_code
):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            status_code,
            json={"type": "error", "error": {"type": "api_error", "message": "fake"}},
            request=request,
        )

    transport = httpx.MockTransport(handler)

    def fake_client(api_key: str) -> anthropic.Anthropic:
        return anthropic.Anthropic(
            api_key=api_key,
            max_retries=0,
            http_client=httpx.Client(transport=transport),
        )

    monkeypatch.setattr("app.services.sketch._client", fake_client)
    with pytest.raises(AppError) as error:
        claude_sketch("a sketch", "k", "test-model")
    assert error.value.status_code == expected_status
    assert error.value.code == expected_code
