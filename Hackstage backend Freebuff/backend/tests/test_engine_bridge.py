"""Engine-backed routes with a mocked engine.

The fake transport is injected through the same FastAPI dependency the app uses
in production, so the tests exercise the real client, error mapping and asset
resolution without opening a socket.
"""

import base64
import json
from collections.abc import Callable

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.engine import EngineClient, get_engine_client
from tests.test_assets import PNG_BYTES

PNG_BASE64 = base64.b64encode(PNG_BYTES).decode("ascii")


@pytest.fixture
def use_engine() -> Callable[[Callable[[httpx.Request], httpx.Response]], list[dict]]:
    """Install a fake engine and return the list of request bodies it received."""
    calls: list[dict] = []

    def install(handler: Callable[[httpx.Request], httpx.Response]) -> list[dict]:
        client = EngineClient(
            "http://engine.test", transport=httpx.MockTransport(handler)
        )
        app.dependency_overrides[get_engine_client] = lambda: client
        return calls

    yield install
    app.dependency_overrides.pop(get_engine_client, None)


def _ok(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"image": PNG_BASE64, "width": 1080, "height": 1350})


def _create_project(client: TestClient, headers: dict, title: str = "Poster") -> int:
    response = client.post(
        "/api/v1/projects",
        json={"title": title, "description": "A poster", "type": "image"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def _upload_png(client: TestClient, project_id: int, headers: dict) -> int:
    response = client.post(
        f"/api/v1/projects/{project_id}/assets",
        files={"file": ("reference.png", PNG_BYTES, "image/png")},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def _render_body(asset_id: int, **image: object) -> dict:
    return {
        "width": 1080,
        "height": 1350,
        "background": "#0b0d1a",
        "layers": [
            {
                "type": "image",
                "asset_id": asset_id,
                "x": 0,
                "y": 0,
                "w": 1080,
                "h": 760,
                "fit": "cover",
                **image,
            },
            {"type": "shape", "shape": "rect", "x": 0, "y": 460, "w": 1080, "h": 300,
             "color": "#0b0d1a", "opacity": 0, "to_opacity": 1},
            {"type": "text", "text": "MIDNIGHT", "x": 80, "y": 800, "size": 100,
             "color": "#f3e6d3"},
        ],
    }


def test_render_resolves_asset_and_stores_engine_child(
    client: TestClient, make_user, use_engine
) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])
    reference_id = _upload_png(client, project_id, alice["headers"])

    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return _ok(request)

    use_engine(handler)

    response = client.post(
        f"/api/v1/projects/{project_id}/render",
        json=_render_body(reference_id, filter="neon"),
        headers=alice["headers"],
    )
    assert response.status_code == 201, response.text
    rendered = response.json()

    assert rendered["origin"] == "engine"
    assert rendered["parent_asset_id"] == reference_id
    assert rendered["source"] == "generated"
    assert rendered["kind"] == "image"
    assert rendered["mime_type"] == "image/png"
    assert rendered["path"].startswith("generated/")
    assert rendered["filename"].startswith("render-")

    # The engine saw file bytes, not the backend's asset_id, and kept the extras.
    sent = calls[0]
    image_layer = sent["layers"][0]
    assert image_layer["image"] == PNG_BASE64
    assert "asset_id" not in image_layer
    assert image_layer["fit"] == "cover"
    assert image_layer["filter"] == "neon"
    assert sent["layers"][1]["to_opacity"] == 1

    listing = client.get(
        f"/api/v1/projects/{project_id}/assets", headers=alice["headers"]
    )
    assert listing.json()["total"] == 2


def test_render_maps_engine_validation_error(
    client: TestClient, make_user, use_engine
) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])
    reference_id = _upload_png(client, project_id, alice["headers"])

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422,
            json={
                "error": {
                    "code": "INVALID_INPUT",
                    "message": "layers[1].w is out of range",
                    "details": {"field": "layers[1].w"},
                }
            },
        )

    use_engine(handler)

    response = client.post(
        f"/api/v1/projects/{project_id}/render",
        json=_render_body(reference_id),
        headers=alice["headers"],
    )
    assert response.status_code == 422
    assert response.json() == {
        "detail": "layers[1].w is out of range",
        "code": "invalid_input",
    }


def test_render_reports_unreachable_engine(
    client: TestClient, make_user, use_engine
) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])
    reference_id = _upload_png(client, project_id, alice["headers"])

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    use_engine(handler)

    response = client.post(
        f"/api/v1/projects/{project_id}/render",
        json=_render_body(reference_id),
        headers=alice["headers"],
    )
    assert response.status_code == 503
    assert response.json()["code"] == "engine_unavailable"


def test_render_rejects_an_asset_from_another_project(
    client: TestClient, make_user, use_engine
) -> None:
    alice = make_user("alice")
    first = _create_project(client, alice["headers"], "First")
    second = _create_project(client, alice["headers"], "Second")
    other_asset = _upload_png(client, second, alice["headers"])

    use_engine(_ok)

    response = client.post(
        f"/api/v1/projects/{first}/render",
        json=_render_body(other_asset),
        headers=alice["headers"],
    )
    assert response.status_code == 404
    assert response.json()["code"] == "asset_not_found"


def test_render_rejects_svg_reference_with_clear_error(
    client: TestClient, make_user, use_engine
) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])

    generated = client.post(
        "/api/v1/generate/image",
        json={"project_id": project_id, "prompt": "neon street", "options": {}},
        headers=alice["headers"],
    )
    assert generated.status_code == 201, generated.text
    svg_asset = generated.json()
    assert svg_asset["mime_type"] == "image/svg+xml"

    use_engine(_ok)

    response = client.post(
        f"/api/v1/projects/{project_id}/render",
        json=_render_body(svg_asset["id"]),
        headers=alice["headers"],
    )
    assert response.status_code == 422
    assert response.json()["code"] == "asset_not_raster"
    assert "rasterise" in response.json()["detail"].lower()


def test_palette_forwards_image_and_count(
    client: TestClient, make_user, use_engine
) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])
    reference_id = _upload_png(client, project_id, alice["headers"])

    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(json.loads(request.content))
        return httpx.Response(200, json={"colors": ["#0b0d1a", "#e07a1f"]})

    use_engine(handler)

    response = client.post(
        f"/api/v1/projects/{project_id}/palette",
        json={"asset_id": reference_id, "count": 2},
        headers=alice["headers"],
    )
    assert response.status_code == 200
    assert response.json() == {"colors": ["#0b0d1a", "#e07a1f"]}
    assert calls == [{"image": PNG_BASE64, "count": 2}]


def test_lineage_origins_on_upload_and_generation(
    client: TestClient, make_user
) -> None:
    alice = make_user("alice")
    project_id = _create_project(client, alice["headers"])

    upload = client.post(
        f"/api/v1/projects/{project_id}/assets",
        files={"file": ("reference.png", PNG_BYTES, "image/png")},
        headers=alice["headers"],
    )
    assert upload.status_code == 201
    assert upload.json()["origin"] == "artist"
    assert upload.json()["parent_asset_id"] is None

    generated = client.post(
        "/api/v1/generate/image",
        json={"project_id": project_id, "prompt": "neon street", "options": {}},
        headers=alice["headers"],
    )
    assert generated.status_code == 201
    assert generated.json()["origin"] == "ai"
    assert generated.json()["parent_asset_id"] is None
