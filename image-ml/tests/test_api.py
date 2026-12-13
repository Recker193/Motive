import base64
import io
import threading
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest
from PIL import Image

import app as app_module
from conftest import FailingSketch, FakeSketch, FakeSketchMissing, png_bytes


def decode(payload: str) -> Image.Image:
    return Image.open(io.BytesIO(base64.b64decode(payload)))


def upload(data=None, name="drawing.png"):
    return {"image": (name, data or png_bytes(), "image/png")}


def test_health_reports_models(client, fake_sketch):
    payload = client.get("/health").json()
    assert payload["status"] == "ok"
    assert payload["service"] == "sketch-ocr"
    assert set(payload["models"]) == {"upscale", "sketch_fix", "high_quality"}
    assert payload["models"]["sketch_fix"] is True


def test_health_without_sketch_module(client, no_sketch):
    payload = client.get("/health").json()
    assert payload["models"]["sketch_fix"] is False


def test_invalid_file_rejected(client):
    response = client.post("/analyze", files=upload(b"not an image", name="notes.txt"))
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_type"


def test_too_many_bytes_rejected(client):
    raw = b"\x89PNG\r\n\x1a\n" + b"0" * (app_module.MAX_BYTES + 1)
    response = client.post("/analyze", files=upload(raw))
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_too_many_pixels_rejected(client):
    buffer = io.BytesIO()
    Image.new("RGB", (4100, 8), (255, 255, 255)).save(buffer, format="PNG")
    response = client.post("/analyze", files=upload(buffer.getvalue()))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "image_too_large"


def test_analyze_returns_labelled_parts(client, fake_sketch):
    response = client.post("/analyze", files=upload())
    assert response.status_code == 200
    parts = response.json()["parts"]
    assert [part["part"] for part in parts] == ["arm", "hand"]
    assert parts[0]["box"] == [8, 8, 40, 20]
    assert 0.0 <= parts[0]["confidence"] <= 1.0


def test_analyze_without_sketch_module_returns_503(client, no_sketch):
    response = client.post("/analyze", files=upload())
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "model_missing"
    assert "sketch_fix.py" in response.json()["error"]["message"]


def test_sketch_fix_returns_same_size_png_and_numbers(client, fake_sketch):
    response = client.post(
        "/sketch-fix",
        files=upload(),
        data={"part": "hand", "strength": "0.5", "box": "8,8,40,40"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert decode(payload["image"]).size == (64, 64)
    assert decode(payload["image"]).mode == "RGBA"
    assert payload["part"] == "hand"
    assert payload["changed_percent"] == 1.25
    assert payload["kept"] is True
    assert fake_sketch.calls[-1] == {"box": (8, 8, 40, 40), "part": "hand", "strength": 0.5}
    assert decode(payload["moved_mask"]).size == (64, 64)


def test_sketch_fix_accepts_manual_box(client, fake_sketch):
    response = client.post(
        "/sketch-fix",
        files=upload(),
        data={"part": "auto", "strength": "0.7", "box": "10,12,40,30"},
    )
    assert response.status_code == 200
    assert fake_sketch.calls[-1]["box"] == (10, 12, 40, 30)


def test_sketch_fix_rejects_bad_box(client, fake_sketch):
    response = client.post("/sketch-fix", files=upload(), data={"box": "10,12,0,30"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "bad_box"


def test_sketch_fix_needs_a_box(client, fake_sketch):
    response = client.post("/sketch-fix", files=upload(), data={"part": "hand"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "bad_box"


def test_health_answers_while_a_drawing_is_read(client, fake_sketch, monkeypatch):
    started, release = threading.Event(), threading.Event()

    def slow_read(rgba):
        started.set()
        assert release.wait(10)
        return []

    monkeypatch.setattr(fake_sketch, "read", staticmethod(slow_read))
    with client, ThreadPoolExecutor(1) as pool:
        reading = pool.submit(client.post, "/analyze", files=upload())
        assert started.wait(10)
        assert client.get("/health").status_code == 200
        release.set()
        assert reading.result().status_code == 200


def test_hd_export_keeps_clear_paper_white(client, fake_models):
    buffer = io.BytesIO()
    Image.new("RGBA", (64, 64), (0, 0, 0, 0)).save(buffer, format="PNG")
    response = client.post("/edit", files=upload(buffer.getvalue()), data={"mode": "manual", "operation": "upscale"})
    assert decode(response.json()["image"]).getpixel((5, 5))[:3] == (255, 255, 255)


@pytest.mark.parametrize("strength", ["1.5", "-0.1", "high"])
def test_sketch_fix_rejects_bad_strength(client, fake_sketch, strength):
    response = client.post("/sketch-fix", files=upload(), data={"strength": strength, "box": "8,8,40,40"})
    assert response.status_code == 422


def test_sketch_fix_value_error_returns_422(client, monkeypatch):
    monkeypatch.setattr(app_module, "sketch_fix", FailingSketch)
    response = client.post("/sketch-fix", files=upload(), data={"box": "8,8,40,40"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "bad_sketch_input"
    assert "outside the drawing" in response.json()["error"]["message"]


def test_sketch_fix_missing_model_returns_503(client, fake_sketch, monkeypatch):
    fake_sketch.error = FakeSketchMissing("Sketch model file is missing. Run: python train_sketch.py")

    def boom(*_args, **_kwargs):
        raise fake_sketch.error

    monkeypatch.setattr(fake_sketch, "fix", boom)
    response = client.post("/sketch-fix", files=upload(), data={"box": "8,8,40,40"})
    assert response.status_code == 503
    assert "train_sketch.py" in response.json()["error"]["message"]


def test_sketch_fix_one_at_a_time(client, fake_sketch):
    assert app_module.edit_lock.acquire(blocking=False)
    try:
        response = client.post("/sketch-fix", files=upload(), data={"box": "8,8,40,40"})
    finally:
        app_module.edit_lock.release()
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "busy"


def test_edit_auto_returns_parts_to_pick(client, fake_sketch):
    response = client.post("/edit", files=upload(), data={"mode": "auto"})
    assert response.status_code == 200
    payload = response.json()
    assert [part["part"] for part in payload["parts"]] == ["arm", "hand"]
    assert decode(payload["image"]).size == (64, 64)
    assert payload["steps"][0]["operation"] == "read"


def test_edit_manual_upscale_doubles_size(client, fake_models):
    response = client.post("/edit", files=upload(), data={"mode": "manual", "operation": "upscale"})
    assert response.status_code == 200
    payload = response.json()
    assert decode(payload["image"]).size == (128, 128)
    assert payload["steps"][0]["operation"] == "upscale"
    assert payload["timing"]["total_ms"] >= 0


def test_edit_manual_missing_model_returns_503(client, monkeypatch):
    import editors

    def missing(operation):
        raise editors.ModelMissing(operation)

    monkeypatch.setattr(editors, "load_session", missing)
    response = client.post("/edit", files=upload(), data={"mode": "manual", "operation": "upscale"})
    assert response.status_code == 503
    assert "download_models.py" in response.json()["error"]["message"]


def test_edit_manual_unknown_operation_rejected(client, fake_models):
    response = client.post("/edit", files=upload(), data={"mode": "manual", "operation": "deblur"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unknown_operation"


@pytest.mark.parametrize("mode", ["fast", ""])
def test_bad_mode_rejected(client, mode):
    response = client.post("/edit", files=upload(), data={"mode": mode, "operation": "upscale"})
    assert response.status_code == 422


def test_long_side_limited_to_1536(client, fake_models):
    buffer = io.BytesIO()
    Image.new("RGB", (4096, 1024), (255, 255, 255)).save(buffer, format="PNG")
    response = client.post(
        "/edit",
        files=upload(buffer.getvalue(), name="wide.png"),
        data={"mode": "manual", "operation": "upscale"},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["limit"]["input_resized_from"] == [4096, 1024]
    assert decode(payload["image"]).size == (3072, 768)


def test_png_jpeg_webp_accepted(client, fake_sketch):
    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), (255, 255, 255)).save(buffer, format="JPEG")
    jpeg = client.post("/analyze", files=upload(buffer.getvalue(), name="photo.jpg"))
    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), (255, 255, 255)).save(buffer, format="WEBP")
    webp = client.post("/analyze", files=upload(buffer.getvalue(), name="photo.webp"))
    assert jpeg.status_code == 200 and webp.status_code == 200


def test_high_quality_falls_back_to_the_normal_correction(client, fake_sketch, monkeypatch):
    class Broken:
        error = RuntimeError("out of memory")

        @classmethod
        def fix(cls, *_args, **_kwargs):
            raise cls.error

    monkeypatch.setattr(app_module, "sketch_hq", Broken)
    form = {"box": "8,8,40,40", "part": "hand", "high_quality": "true"}
    payload = client.post("/sketch-fix", files=upload(), data=form).json()
    assert payload["engine"] == "geometry" and payload["kept"]
    assert payload["reason"].startswith("High quality is not available")
    Broken.error = ValueError("Only hands")
    assert client.post("/sketch-fix", files=upload(), data=form).status_code == 422
