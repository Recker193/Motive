"""FastAPI service for the Motive image doctor.

Binds 127.0.0.1:8790 only.  No CORS middleware.  Uploads are checked (type,
size, pixel count) before the full decode.  One edit runs at a time.  Models
are read from models/ and never downloaded during a request.
"""

from __future__ import annotations

import base64
import io
import threading

import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image

import detector
import editors
import pipeline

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


app = FastAPI(title="Motive image doctor", version="0.1.0")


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


async def _read_upload(upload: UploadFile) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 256)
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


def _decode(raw: bytes) -> np.ndarray:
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
        with Image.open(io.BytesIO(raw)) as image:
            image = image.convert("RGB")
            return np.asarray(image)
    except Exception:
        raise ApiError(400, "corrupt_image", "The image could not be decoded.")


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


edit_lock = threading.Lock()


@app.get("/health")
def health():
    models = {name: bool(present) for name, present in editors.available().items()}
    models["detector"] = detector.MODEL_FILE.exists()
    return {"status": "ok", "service": "image-ml", "models": models}


@app.post("/analyze")
async def analyze(image: UploadFile = File(...)):
    raw = await _read_upload(image)
    pixels = _decode(raw)
    try:
        scores = detector.score(pixels)
    except detector.DetectorMissing as error:
        raise ApiError(503, "model_missing", str(error))
    return {"defects": scores, "recommended": detector.recommended(scores)}


@app.post("/edit")
async def edit(
    image: UploadFile = File(...),
    mode: str = Form(...),
    operation: str | None = Form(None),
    text: str | None = Form(None),
    box: str | None = Form(None),
):
    size_box = _parse_box(box)
    raw = await _read_upload(image)
    pixels = _decode(raw)
    if mode not in {"auto", "manual"}:
        raise ApiError(422, "bad_mode", "mode must be 'auto' or 'manual'.")

    if not edit_lock.acquire(blocking=False):
        raise ApiError(409, "busy", "Another edit is running. Try again when it finishes.")
    try:
        if mode == "auto":
            try:
                result = pipeline.auto_edit(pixels)
            except detector.DetectorMissing as error:
                raise ApiError(503, "model_missing", str(error))
            except Exception:
                raise ApiError(501, "auto_not_enabled", "Auto mode arrives in step B with the trained detector.")
        else:
            if not operation and text:
                try:
                    operation = pipeline.resolve_text(text)
                except pipeline.UnknownText as error:
                    raise ApiError(422, "unknown_text", str(error))
            if not operation:
                raise ApiError(422, "missing_operation", "Manual mode needs an operation or an edit text.")
            try:
                pipeline.check_operation(operation)
            except pipeline.UnknownOperation as error:
                raise ApiError(422, "unknown_operation", str(error))
            if operation == "remove_object" and not size_box:
                raise ApiError(422, "bad_box", "remove_object needs a box 'x,y,width,height'.")
            try:
                result = pipeline.manual_edit(pixels, operation)
            except editors.ModelMissing as error:
                raise ApiError(503, "model_missing", str(error))
        payload = {
            "image": _png_base64(result["image"]),
            "format": "PNG",
            "size": [result["image"].shape[1], result["image"].shape[0]],
            "steps": result["steps"],
            "timing": result["timing"],
            "limit": result["limit"],
        }
        return payload
    finally:
        edit_lock.release()


app.mount("/", StaticFiles(directory=str(__import__("pathlib").Path(__file__).parent / "static"), html=True), name="static")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8790)
