"""Model loading and per-tile inference for the editor operations.

Pretrained models only, onnxruntime on CPU, loaded lazily and never downloaded
here.  Each operation exposes a tile function that takes and returns an RGB
uint8 numpy array; pipeline.py handles tiling, blending and size limits.

Pre/post-processing follows the model owners' demo code:
- NAFNet (opencv/deblurring_nafnet demo): RGB float 0..1, no resize, output
  clipped back to 0..255.
- Swin2SR (Xenova/swin2SR-lightweight-x2-64): rescale 1/255, pad to a multiple
  of the 64-pixel window, output is 2x in both sides.
"""

from __future__ import annotations

import threading
from pathlib import Path

import numpy as np

MODELS_DIR = Path(__file__).resolve().parent / "models"

# operation -> (file, script to run, engine, licence)
OPERATIONS = {
    "deblur": ("deblurring_nafnet_2025may.onnx", "download_models.py", "deep_learning", "MIT"),
    "upscale": ("swin2sr_lightweight_x2_64.onnx", "download_models.py", "deep_learning", "Apache-2.0"),
}


class ModelMissing(RuntimeError):
    def __init__(self, operation: str):
        filename, script, _, _ = OPERATIONS[operation]
        self.operation = operation
        self.filename = filename
        self.script = script
        super().__init__(f"Model {filename} for '{operation}' is missing. Run: python {script}")


class _OnnxSession:
    """ONNX Runtime session with a cv2.dnn fallback for unwrapped models."""

    def __init__(self, path: Path):
        self.path = path
        self.backend = "onnxruntime"
        self._net = None
        self._cv_net = None
        try:
            import onnxruntime as ort

            options = ort.SessionOptions()
            options.intra_op_num_threads = 4
            options.inter_op_num_threads = 1
            self._net = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
            self.input_name = self._net.get_inputs()[0].name
        except Exception:
            import cv2

            self._cv_net = cv2.dnn.readNetFromONNX(str(path))
            self._cv_net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
            self._cv_net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
            self.backend = "cv2.dnn"

    def run(self, blob: np.ndarray) -> np.ndarray:
        if self._net is not None:
            return self._net.run(None, {self.input_name: blob})[0]
        self._cv_net.setInput(blob)
        return self._cv_net.forward()


_lock = threading.Lock()
_sessions: dict[str, _OnnxSession] = {}


def load_session(operation: str) -> _OnnxSession:
    with _lock:
        if operation in _sessions:
            return _sessions[operation]
        filename, _, _, _ = OPERATIONS[operation]
        path = MODELS_DIR / filename
        if not path.exists() or path.stat().st_size == 0:
            raise ModelMissing(operation)
        session = _OnnxSession(path)
        _sessions[operation] = session
        return session


def available() -> dict[str, bool]:
    return {op: (MODELS_DIR / spec[0]).exists() for op, spec in OPERATIONS.items()}


def tile_size(operation: str) -> tuple[int, int]:
    """(tile, overlap) in pixels, small enough for CPU inference."""
    return {"deblur": (384, 32), "upscale": (256, 16)}[operation]


def _pad_to(image: np.ndarray, multiple: int) -> np.ndarray:
    height, width = image.shape[:2]
    pad_h = (-height) % multiple
    pad_w = (-width) % multiple
    if pad_h == 0 and pad_w == 0:
        return image
    return np.pad(image, ((0, pad_h), (0, pad_w), (0, 0)), mode="edge")


def deblur_tile(image: np.ndarray) -> np.ndarray:
    """NAFNet, RGB uint8 in and out, same size."""
    session = load_session("deblur")
    padded = _pad_to(image, 32)
    blob = padded.astype(np.float32).transpose(2, 0, 1)[None] / 255.0
    output = session.run(blob)[0]
    output = np.clip(output.transpose(1, 2, 0), 0.0, 1.0) * 255.0
    return np.clip(output, 0, 255).astype(np.uint8)[: image.shape[0], : image.shape[1]]


def upscale_tile(image: np.ndarray) -> np.ndarray:
    """Swin2SR x2, RGB uint8 in, RGB uint8 2x out."""
    session = load_session("upscale")
    padded = _pad_to(image, 64)
    blob = padded.astype(np.float32).transpose(2, 0, 1)[None] / 255.0
    output = session.run(blob)[0]
    output = np.clip(output.transpose(1, 2, 0), 0.0, 1.0) * 255.0
    output = np.clip(output, 0, 255).astype(np.uint8)
    return output[: image.shape[0] * 2, : image.shape[1] * 2]


def run_tile(operation: str, image: np.ndarray) -> np.ndarray:
    return {"deblur": deblur_tile, "upscale": upscale_tile}[operation](image)
