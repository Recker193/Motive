"""Pipeline: size limits, overlapping tiled inference, manual keyword mapping.

Step A has manual mode for deblur and upscale.  Auto mode needs the detector
from step B; until then it stops with a clear 503 error.
"""

from __future__ import annotations

import time
import unicodedata

import numpy as np

import detector
import editors

MAX_LONG_SIDE = 1536

# Keyword text -> operation.  Romanian without diacritics and English.
KEYWORDS = {
    "deblur": [
        "fa mai clar",
        "mai clar",
        "clarifica",
        "repara blur",
        "deblur",
        "sharpen",
        "make clearer",
        "fix blur",
        "less blurry",
    ],
    "upscale": [
        "mareste",
        "mareste imaginea",
        "dubleaza",
        "upscale",
        "up scale",
        "make bigger",
        "enlarge",
        "2x",
        "x2",
    ],
}


class UnknownText(ValueError):
    def __init__(self, text: str):
        self.text = text
        self.supported = sorted(editors.OPERATIONS)
        super().__init__(f"Unknown edit text: {text!r}. Supported edits: {', '.join(self.supported)}")


def _normalise(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(char for char in text if not unicodedata.combining(char))
    return " ".join(text.replace(",", " ").replace(".", " ").split())


def resolve_text(text: str) -> str:
    """Map a simple Romanian or English phrase to one operation."""
    cleaned = _normalise(text)
    for operation, phrases in KEYWORDS.items():
        for phrase in phrases:
            if cleaned == phrase or phrase in cleaned:
                return operation
    raise UnknownText(text)


class UnknownOperation(ValueError):
    def __init__(self, operation: str):
        self.operation = operation
        self.supported = sorted(editors.OPERATIONS)
        super().__init__(f"Unknown operation '{operation}'. Supported: {', '.join(self.supported)}")


def check_operation(operation: str) -> str:
    if operation not in editors.OPERATIONS:
        raise UnknownOperation(operation)
    return operation


def fit_limit(image: np.ndarray) -> tuple[np.ndarray, tuple[int, int] | None]:
    """Downscale so the longest side is at most MAX_LONG_SIDE."""
    from PIL import Image

    height, width = image.shape[:2]
    longest = max(height, width)
    if longest <= MAX_LONG_SIDE:
        return image, None
    scale = MAX_LONG_SIDE / longest
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    resized = Image.fromarray(image).resize(size, Image.LANCZOS)
    return np.asarray(resized), (width, height)


def _steps(length: int, tile: int, overlap: int) -> list[int]:
    if length <= tile:
        return [0]
    step = tile - overlap
    starts = list(range(0, length - tile + 1, step))
    if starts[-1] + tile < length:
        starts.append(length - tile)
    return starts


def _weights(shape: tuple[int, int], overlap: int, top: bool, bottom: bool, left: bool, right: bool) -> np.ndarray:
    """Feather weights so overlapping tiles blend without seams."""
    height, width = shape
    ramp_y = np.ones(height, dtype=np.float32)
    ramp_x = np.ones(width, dtype=np.float32)
    span_y = min(overlap, height)
    span_x = min(overlap, width)
    fade = (np.arange(1, span_y + 1, dtype=np.float32) / (span_y + 1))[:, None]
    if top:
        ramp_y[:span_y] = np.minimum(ramp_y[:span_y], fade[:, 0])
    if bottom:
        ramp_y[-span_y:] = np.minimum(ramp_y[-span_y:], fade[::-1, 0])
    fade = (np.arange(1, span_x + 1, dtype=np.float32) / (span_x + 1))
    if left:
        ramp_x[:span_x] = np.minimum(ramp_x[:span_x], fade)
    if right:
        ramp_x[-span_x:] = np.minimum(ramp_x[-span_x:], fade[::-1])
    return np.maximum(np.outer(ramp_y, ramp_x), 1e-3)


def run_tiled(image: np.ndarray, operation: str) -> tuple[np.ndarray, float]:
    """Apply one operation tile by tile with blended overlap. Returns image, ms."""
    tile, overlap = editors.tile_size(operation)
    height, width = image.shape[:2]
    scale = 2 if operation == "upscale" else 1
    canvas = np.zeros((height * scale, width * scale, 3), dtype=np.float32)
    total = np.zeros((height * scale, width * scale), dtype=np.float32)

    started = time.perf_counter()
    for top in _steps(height, tile, overlap):
        for left in _steps(width, tile, overlap):
            crop = image[top : top + tile, left : left + tile]
            result = editors.run_tile(operation, crop)
            out_h, out_w = result.shape[:2]
            weight = _weights(
                (out_h, out_w),
                overlap * scale,
                top > 0,
                top + crop.shape[0] < height,
                left > 0,
                left + crop.shape[1] < width,
            )
            y, x = top * scale, left * scale
            canvas[y : y + out_h, x : x + out_w] += result.astype(np.float32) * weight[..., None]
            total[y : y + out_h, x : x + out_w] += weight

    canvas /= np.maximum(total[..., None], 1e-6)
    result = np.clip(canvas, 0, 255).astype(np.uint8)
    return result, (time.perf_counter() - started) * 1000.0


def manual_edit(image: np.ndarray, operation: str) -> dict:
    """Run the requested operation once. The user decides to keep it."""
    check_operation(operation)
    scaled, original_size = fit_limit(image)
    result, elapsed_ms = run_tiled(scaled, operation)
    _, _, engine, _ = editors.OPERATIONS[operation]
    return {
        "image": result,
        "steps": [
            {
                "operation": operation,
                "engine": engine,
                "before": None,
                "after": None,
                "kept": True,
                "reason": "Manual mode: applied as requested (defect detector not trained yet).",
            }
        ],
        "timing": {"total_ms": round(elapsed_ms, 1)},
        "limit": {
            "max_long_side": MAX_LONG_SIDE,
            "input_resized_from": list(original_size) if original_size else None,
        },
    }


def auto_edit(image: np.ndarray) -> dict:
    """Auto mode needs the trained detector (step B)."""
    detector.score(image)  # raises DetectorMissing until train.py has exported models/detector.onnx
    raise RuntimeError("auto mode is added in step B")
