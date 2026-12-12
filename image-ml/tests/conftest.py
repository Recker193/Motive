import io
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as app_module  # noqa: E402
import editors  # noqa: E402


class FakeSession:
    """Deterministic stand-in for Swin2SR: repeats pixels 2x."""

    def run(self, blob: np.ndarray) -> np.ndarray:
        return np.repeat(np.repeat(blob, 2, axis=2), 2, axis=3)


class FakeSketchMissing(RuntimeError):
    pass


class FakeSketch:
    """Same interface as sketch_fix.read/fix, without a model."""

    ModelMissing = FakeSketchMissing
    MODEL_FILE = Path(__file__)  # any file that exists
    calls = []

    @staticmethod
    def read(rgba: np.ndarray):
        assert rgba.ndim == 3 and rgba.shape[2] == 4
        return [
            {"part": "arm", "box": [8, 8, 40, 20], "confidence": 0.91},
            {"part": "hand", "box": [56, 20, 30, 30], "confidence": 0.74},
        ]

    @classmethod
    def fix(cls, rgba, box, part="auto", strength=0.7):
        cls.calls.append({"box": box, "part": part, "strength": strength})
        output = rgba.copy()
        output[0, 0, :3] = (255, 0, 0)
        return {
            "image": output,
            "moved_mask": np.zeros(rgba.shape[:2], dtype=bool),
            "part": part if part != "auto" else "arm",
            "confidence_before": 0.62,
            "confidence_after": 0.88,
            "max_shift_px": 3,
            "changed_percent": 1.25,
            "kept": True,
            "reason": "Subtle correction applied.",
        }


class FailingSketch(FakeSketch):
    error = ValueError("box is outside the drawing")

    @classmethod
    def fix(cls, rgba, box, part="auto", strength=0.7):
        raise cls.error


@pytest.fixture
def client():
    return TestClient(app_module.app)


@pytest.fixture
def fake_models(monkeypatch):
    monkeypatch.setattr(editors, "load_session", lambda operation: FakeSession())


@pytest.fixture
def fake_sketch(monkeypatch):
    FakeSketch.calls = []
    monkeypatch.setattr(app_module, "sketch_fix", FakeSketch)
    return FakeSketch


@pytest.fixture
def no_sketch(monkeypatch):
    monkeypatch.setattr(app_module, "sketch_fix", None)


def png_bytes(width: int = 64, height: int = 64) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), (250, 250, 250)).save(buffer, format="PNG")
    return buffer.getvalue()
