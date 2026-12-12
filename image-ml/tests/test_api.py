import base64
import io

import pytest
from PIL import Image

import app as app_module
from conftest import png_bytes


def edit(client, operation=None, text=None, mode="manual", data=None):
    form = {"mode": mode}
    if operation:
        form["operation"] = operation
    if text:
        form["text"] = text
    return client.post("/edit", files={"image": ("photo.png", data or png_bytes(), "image/png")}, data=form)


def decode(payload: str) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(payload)))


def test_health_reports_models(client):
    payload = client.get("/health").json()
    assert payload["status"] == "ok"
    assert set(payload["models"]) == {"deblur", "upscale", "detector"}


def test_invalid_file_rejected(client):
    response = client.post(
        "/edit",
        files={"image": ("notes.txt", b"not an image at all", "text/plain")},
        data={"mode": "manual", "operation": "deblur"},
    )
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_type"


def test_too_many_bytes_rejected(client):
    raw = b"\x89PNG\r\n\x1a\n" + b"0" * (app_module.MAX_BYTES + 1)
    response = client.post(
        "/edit",
        files={"image": ("big.png", raw, "image/png")},
        data={"mode": "manual", "operation": "deblur"},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_too_many_pixels_rejected(client):
    buffer = io.BytesIO()
    Image.new("RGB", (4100, 8), (10, 10, 10)).save(buffer, format="PNG")
    response = client.post(
        "/edit",
        files={"image": ("wide.png", buffer.getvalue(), "image/png")},
        data={"mode": "manual", "operation": "deblur"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "image_too_large"


def test_missing_model_returns_503_with_script(client):
    response = edit(client, operation="deblur")
    assert response.status_code == 503
    body = response.json()["error"]
    assert body["code"] == "model_missing"
    assert "download_models.py" in body["message"]


def test_manual_deblur_returns_png_and_step(client, fake_models):
    response = edit(client, operation="deblur")
    assert response.status_code == 200
    payload = response.json()
    assert decode(payload["image"]).size == (64, 64)
    step = payload["steps"][0]
    assert step["operation"] == "deblur"
    assert step["engine"] == "deep_learning"
    assert step["kept"] is True
    assert payload["timing"]["total_ms"] >= 0
    assert payload["limit"]["max_long_side"] == 1536


def test_manual_upscale_doubles_size(client, fake_models):
    response = edit(client, operation="upscale")
    assert response.status_code == 200
    payload = response.json()
    assert decode(payload["image"]).size == (128, 128)
    assert payload["steps"][0]["operation"] == "upscale"


def test_long_side_limited_to_1536(client, fake_models):
    response = edit(client, operation="deblur", data=png_bytes(1200, 800))
    assert response.status_code == 200
    assert response.json()["limit"]["input_resized_from"] is None

    tall = png_bytes(1200, 800)
    # 4096 px input passes validation; longest side must shrink to 1536.
    buffer = io.BytesIO()
    Image.new("RGB", (4096, 1024), (40, 40, 40)).save(buffer, format="PNG")
    response = client.post(
        "/edit",
        files={"image": ("tall.png", buffer.getvalue(), "image/png")},
        data={"mode": "manual", "operation": "deblur"},
    )
    assert response.status_code == 200
    assert response.json()["limit"]["input_resized_from"] == [4096, 1024]


def test_keyword_text_maps_to_operation(client, fake_models):
    response = edit(client, text="Fa mai clar, te rog")
    assert response.status_code == 200
    assert response.json()["steps"][0]["operation"] == "deblur"


def test_unknown_keyword_lists_supported_edits(client, fake_models):
    response = edit(client, text="make it pop")
    assert response.status_code == 422
    body = response.json()["error"]
    assert body["code"] == "unknown_text"
    assert "deblur" in body["message"] and "upscale" in body["message"]


def test_analyze_without_detector_returns_503(client):
    response = client.post("/analyze", files={"image": ("photo.png", png_bytes(), "image/png")})
    assert response.status_code == 503
    assert "train.py" in response.json()["error"]["message"]


def test_auto_without_detector_returns_503(client):
    response = edit(client, mode="auto")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "model_missing"


def test_one_edit_at_a_time(client, fake_models):
    assert app_module.edit_lock.acquire(blocking=False)
    try:
        response = edit(client, operation="deblur")
    finally:
        app_module.edit_lock.release()
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "busy"


@pytest.mark.parametrize("mode", ["fast", ""])
def test_bad_mode_rejected(client, mode):
    response = edit(client, operation="deblur", mode=mode)
    assert response.status_code == 422
