"""FastAPI service for Sketch OCR.

Reads a drawing, names the body parts it finds, and applies one subtle
correction to a chosen part.  Binds 127.0.0.1:8790 only; no CORS.  Uploads are
checked (type, size, pixel count) before the full decode.  One edit runs at a
time.  Models are read from disk and never downloaded during a request.

The sketch reading and fixing live in sketch_fix.py (owned by Claude):
    read(rgba) -> [{"part", "box", "confidence"}]
    fix(rgba, box, part="auto", strength=0.7) -> {"image", "moved_mask", ...}
"""

from __future__ import annotations

import base64
import io
import logging
import threading
from pathlib import Path

import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image

import editors
import pipeline

try:  # Claude's module is added in parallel.
    import sketch_fix
except Exception:  # pragma: no cover - depends on the other lane
    sketch_fix = None

try:  # needs PyTorch; without it the normal correction still works
    import sketch_hq
except Exception:
    sketch_hq = None

MAX_BYTES = 20 * 1024 * 1024
MAX_SIDE = 4096
FORMATS = {"PNG", "JPEG", "WEBP"}
MAGIC = {
    b"\x89PNG\r\n\x1a\n": "PNG",
    b"\xff\xd8\xff": "JPEG",
}


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message
        super().__init__(message)


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})


app = FastAPI(title="Motive Sketch OCR", version="0.2.0")


@app.exception_handler(ApiError)
def _api_error(_request, error: ApiError):
    return _error(error.status, error.code, error.message)


@app.exception_handler(RequestValidationError)
def _validation_error(_request, error: RequestValidationError):
    return _error(422, "bad_request", f"Invalid request: {error.errors()[0].get('msg', 'missing field')}")


def _sniff(raw: bytes) -> str:
    for magic, name in MAGIC.items():
        if raw.startswith(magic):
            return name
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "WEBP"
    return ""


def _read_upload(upload: UploadFile) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = upload.file.read(1024 * 256)
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_BYTES:
            raise ApiError(413, "file_too_large", f"Image is larger than the {MAX_BYTES // (1024 * 1024)} MB limit.")
        chunks.append(chunk)
    raw = b"".join(chunks)
    if not raw:
        raise ApiError(400, "empty_file", "The uploaded file is empty.")
    return raw


def _open(raw: bytes) -> Image.Image:
    """Check the header, size and pixel count before decoding the pixels."""
    name = _sniff(raw)
    if name not in FORMATS:
        raise ApiError(415, "unsupported_type", "Only PNG, JPEG and WebP images are accepted.")
    try:
        probe = Image.open(io.BytesIO(raw))
        width, height = probe.size
        actual = probe.format
    except Exception:
        raise ApiError(400, "corrupt_image", "The image header cannot be read.")
    if actual not in FORMATS:
        raise ApiError(415, "unsupported_type", f"Detected {actual or 'unknown'} content, not PNG, JPEG or WebP.")
    if max(width, height) > MAX_SIDE:
        raise ApiError(
            422,
            "image_too_large",
            f"Image is {width}x{height} px. The longest side must be at most {MAX_SIDE} px.",
        )
    try:
        image = Image.open(io.BytesIO(raw))
        image.load()
        return image
    except Exception:
        raise ApiError(400, "corrupt_image", "The image could not be decoded.")


def _rgba(image: Image.Image) -> np.ndarray:
    return np.asarray(image.convert("RGBA"))


def _on_white(image: Image.Image) -> np.ndarray:
    """RGB for models without transparency; a plain convert would turn clear paper black."""
    paper = Image.new("RGBA", image.size, "white")
    return np.asarray(Image.alpha_composite(paper, image.convert("RGBA")).convert("RGB"))


def _parse_box(box: str | None) -> tuple[int, int, int, int] | None:
    if not box:
        return None
    try:
        values = [int(part) for part in box.replace(";", ",").split(",")]
    except ValueError:
        values = []
    if len(values) != 4 or min(values[2], values[3]) <= 0 or min(values[0], values[1]) < 0:
        raise ApiError(422, "bad_box", "Box must be 'x,y,width,height' with positive size.")
    return tuple(values)  # type: ignore[return-value]


def _png_base64(image: np.ndarray) -> str:
    buffer = io.BytesIO()
    Image.fromarray(image).save(buffer, format="PNG")
    return base64.b64encode(buffer.getvalue()).decode("ascii")


def _sketch():
    if sketch_fix is None or not hasattr(sketch_fix, "read") or not hasattr(sketch_fix, "fix"):
        raise ApiError(503, "model_missing", "sketch_fix.py is missing. Add the Sketch OCR model file.")
    return sketch_fix


def _run_sketch(name: str, *args, **kwargs):
    module = _sketch()
    missing = getattr(module, "ModelMissing", None)
    try:
        return getattr(module, name)(*args, **kwargs)
    except Exception as error:
        if missing is not None and isinstance(error, missing):
            raise ApiError(503, "model_missing", str(error))
        if isinstance(error, ValueError):
            raise ApiError(422, "bad_sketch_input", str(error))
        raise


def _highlight(mask: np.ndarray) -> str:
    """The moved lines in orange on a transparent picture, to lay over the drawing."""
    picture = np.zeros(mask.shape + (4,), dtype=np.uint8)
    picture[mask] = (255, 122, 0, 255)
    return _png_base64(picture)


# The routes below are plain functions on purpose: FastAPI runs them in worker
# threads, so /health keeps answering while a model works.
edit_lock = threading.Lock()


@app.get("/health")
def health():
    models = {name: bool(present) for name, present in editors.available().items()}
    models["sketch_fix"] = sketch_fix is not None and sketch_fix.MODEL_FILE.exists()
    models["high_quality"] = sketch_hq is not None and sketch_hq.available()
    return {"status": "ok", "service": "sketch-ocr", "models": models}


@app.post("/analyze")
def analyze(image: UploadFile = File(...)):
    """Read the drawing: labelled body parts with boxes and confidence."""
    raw = _read_upload(image)
    rgba = _rgba(_open(raw))
    parts = _run_sketch("read", rgba)
    return {"parts": parts}


@app.post("/sketch-fix")
def sketch_fix_endpoint(
    image: UploadFile = File(...),
    part: str = Form("auto"),
    strength: float = Form(0.7),
    box: str | None = Form(None),
    high_quality: bool = Form(False),
    what: str = Form("", max_length=200),
):
    """Apply one subtle correction to the chosen part (or to a manual box).

    high_quality: draw the area again; `what` says what it shows, for Stable
    Diffusion. Empty means a hand drawn in lines, which needs no model. If that cannot run, the subtle
    correction is made instead and `reason` says so.
    """
    if not 0.0 <= strength <= 1.0:
        raise ApiError(422, "bad_strength", "strength must be between 0.0 and 1.0.")
    parsed_box = _parse_box(box)
    if parsed_box is None:
        raise ApiError(422, "bad_box", "Choose a part or draw a box: 'x,y,width,height'.")
    raw = _read_upload(image)
    rgba = _rgba(_open(raw))

    if not edit_lock.acquire(blocking=False):
        raise ApiError(409, "busy", "Another edit is running. Try again when it finishes.")
    try:
        result, note = None, ""
        if high_quality:
            try:
                result = sketch_hq.fix(rgba, parsed_box, part=part or "auto", what=what)
            except ValueError as error:
                raise ApiError(422, "bad_sketch_input", str(error))
            except Exception:  # no PyTorch, no model files, or the graphics card is full
                logging.getLogger("uvicorn.error").exception("High-quality repair failed")
                note = "High quality is not available now, so the normal correction was used. "
        engine = result.get("engine", "stable_diffusion") if result else "geometry"
        if result is None:
            result = _run_sketch("fix", rgba, parsed_box, part=part or "auto", strength=strength)
    finally:
        edit_lock.release()

    if not isinstance(result, dict) or "image" not in result:
        raise ApiError(500, "sketch_fix_output", "sketch_fix.fix() did not return an image.")
    output = np.asarray(result["image"])
    if output.ndim != 3 or output.shape[:2] != rgba.shape[:2]:
        raise ApiError(500, "sketch_fix_output", "sketch_fix.fix() returned a different image size.")

    payload = {
        "image": _png_base64(output),
        "format": "PNG",
        "size": [output.shape[1], output.shape[0]],
        "part": result.get("part"),
        "box": parsed_box,
        "strength": strength,
        "confidence_before": result.get("confidence_before"),
        "confidence_after": result.get("confidence_after"),
        "moved_mask": _highlight(result["moved_mask"]),
        "max_shift_px": result.get("max_shift_px"),
        "changed_percent": result.get("changed_percent"),
        "kept": bool(result.get("kept", True)),
        "reason": note + result.get("reason", ""),
        "engine": engine,
    }
    return payload


@app.post("/edit")
def edit(
    image: UploadFile = File(...),
    mode: str = Form(...),
    operation: str | None = Form(None),
):
    """auto: read the drawing and return the parts to choose from.
    manual: the optional HD export (upscale) of an accepted correction."""
    raw = _read_upload(image)
    pixels = _open(raw)
    if mode not in {"auto", "manual"}:
        raise ApiError(422, "bad_mode", "mode must be 'auto' or 'manual'.")

    if not edit_lock.acquire(blocking=False):
        raise ApiError(409, "busy", "Another edit is running. Try again when it finishes.")
    try:
        if mode == "auto":
            parts = _run_sketch("read", _rgba(pixels))
            payload = {
                "image": _png_base64(_rgba(pixels)),
                "format": "PNG",
                "size": list(pixels.size),
                "parts": parts,
                "steps": [
                    {
                        "operation": "read",
                        "engine": "deep_learning",
                        "before": None,
                        "after": None,
                        "kept": True,
                        "reason": f"{len(parts)} part(s) found. Pick one to fix, then apply.",
                    }
                ],
            }
            return payload
        if not operation:
            raise ApiError(422, "missing_operation", "Manual mode needs an operation (upscale).")
        try:
            pipeline.check_operation(operation)
        except pipeline.UnknownOperation as error:
            raise ApiError(422, "unknown_operation", str(error))
        try:
            result = pipeline.manual_edit(_on_white(pixels), operation)
        except editors.ModelMissing as error:
            raise ApiError(503, "model_missing", str(error))
    finally:
        edit_lock.release()

    return {
        "image": _png_base64(result["image"]),
        "format": "PNG",
        "size": [result["image"].shape[1], result["image"].shape[0]],
        "steps": result["steps"],
        "timing": result["timing"],
        "limit": result["limit"],
    }


app.mount("/", StaticFiles(directory=str(Path(__file__).parent / "static"), html=True), name="static")


if __name__ == "__main__":
    import uvicorn

    if sketch_fix:  # prepare the good hands now, so the first correction is not slow
        threading.Thread(target=sketch_fix._good_hands, daemon=True).start()
    if sketch_hq and sketch_hq.available():  # loading takes minutes; do it before the first repair
        threading.Thread(target=sketch_hq.warm_up, daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=8790)
