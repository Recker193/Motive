"""Defect detector: our fine-tuned MobileNetV3-Small, exported to ONNX.

Runtime: average the scores of 7 native-resolution 224x224 crops.  Never resize
the whole image to 224; that hides blur and noise.  The model file is made by
train.py.  This module never downloads anything.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

MODELS_DIR = Path(__file__).resolve().parent / "models"
MODEL_FILE = MODELS_DIR / "detector.onnx"
DEFECTS = ("blur", "noise", "low_resolution", "too_dark")
CROP = 224
CROPS_PER_IMAGE = 7
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

_session = None


class DetectorMissing(RuntimeError):
    def __init__(self):
        super().__init__("Detector model detector.onnx is missing. Run: python train.py")


def load():
    global _session
    if _session is not None:
        return _session
    if not MODEL_FILE.exists() or MODEL_FILE.stat().st_size == 0:
        raise DetectorMissing()
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    _session = ort.InferenceSession(str(MODEL_FILE), options, providers=["CPUExecutionProvider"])
    return _session


def _crop_box(height: int, width: int, index: int) -> tuple[int, int]:
    """Deterministic spread of crop positions, clamped to the image."""
    if index == 0:
        return (height - CROP) // 2, (width - CROP) // 2
    fractions = [(0.0, 0.0), (0.0, 1.0), (1.0, 0.0), (1.0, 1.0), (0.25, 0.5), (0.75, 0.5)]
    fy, fx = fractions[(index - 1) % len(fractions)]
    return int(fy * (height - CROP)), int(fx * (width - CROP))


def score(image: np.ndarray) -> dict[str, float]:
    """Return a score per defect in 0..1, averaged over native crops."""
    session = load()
    from PIL import Image

    pil = Image.fromarray(image)
    height, width = image.shape[:2]
    if height < CROP or width < CROP:
        side = max(CROP, height, width)
        padded = Image.new("RGB", (side, side))
        padded.paste(pil, (0, 0))
        pil = padded
        height, width = pil.size[1], pil.size[0]

    total = np.zeros(len(DEFECTS), dtype=np.float32)
    for index in range(CROPS_PER_IMAGE):
        top, left = _crop_box(height, width, index)
        crop = np.asarray(pil.crop((left, top, left + CROP, top + CROP)), dtype=np.float32) / 255.0
        blob = ((crop - MEAN) / STD).transpose(2, 0, 1)[None].astype(np.float32)
        total += session.run(None, {session.get_inputs()[0].name: blob})[0].reshape(-1)
    scores = np.clip(total / CROPS_PER_IMAGE, 0.0, 1.0)
    return {name: round(float(value), 4) for name, value in zip(DEFECTS, scores)}


def recommended(scores: dict[str, float], threshold: float = 0.8) -> list[str]:
    mapping = {"blur": "deblur", "low_resolution": "upscale", "too_dark": "brighten", "noise": "denoise"}
    return [mapping[name] for name, value in scores.items() if value >= threshold and name in mapping]
