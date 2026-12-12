import io
import sys
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as app_module  # noqa: E402
import editors  # noqa: E402


class FakeSession:
    """Deterministic stand-in: deblur returns the input, upscale repeats pixels 2x."""

    def __init__(self, scale: int = 1):
        self.scale = scale

    def run(self, blob: np.ndarray) -> np.ndarray:
        return np.repeat(np.repeat(blob, self.scale, axis=2), self.scale, axis=3)


@pytest.fixture
def client():
    return TestClient(app_module.app)


@pytest.fixture
def fake_models(monkeypatch):
    monkeypatch.setattr(
        editors,
        "load_session",
        lambda operation: FakeSession(2 if operation == "upscale" else 1),
    )


def png_bytes(width: int = 64, height: int = 64) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), (90, 120, 150)).save(buffer, format="PNG")
    return buffer.getvalue()
