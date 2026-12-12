# image-ml — Sketch OCR

Sketch OCR reads a drawing, names the body parts it sees, and makes one subtle
correction to the part the user picks. The user stays in control: the original
is never overwritten, the before/after view shows the change, and Accept or
Reject decides. A manual box fixes a region the reader missed, and an optional
HD export (×2 upscale) comes after an accepted correction.

This folder is self-contained: it does not import or change any other part of
the repository.

**What can be corrected today:** hands. The reader names hands, feet, arms,
faces, eyes and ears, but only open hands are changed. The drawn outline is
matched finger by finger (Coherent Point Drift) with the closest of 2000
generated, well-proportioned hands and redrawn a little closer to it, in the
artist's own line colour and width. The network only reads; it does not draw.

**Measured on 12 December:** the reader is right for 95% of 1,920 drawings it
never trained on (97% for hands, 90% for feet). On 48 whole characters put
together by a script, with 96 hands and 96 feet, it named 85 hands and 68 feet
correctly, called one foot a hand and one hand a foot, and missed most of the
rest. On a standing figure a "hand" at the ground is shown as a foot. Names under
75% confidence are shown as a question ("foot? not sure").

The correction works on an open hand with five fingers and wobbly lines, like the
one in `examples/character.png`: 37 of 40 such test hands were corrected, and the
visibly shaky ones ended about a quarter closer to the true shape. Very simple
doodles are usually left as they were: of 42 quick hands drawn by real people it
changed none.

## Requirements

- Windows, Python 3.12 (CPU only).
- About 8 MB for the optional HD export model, downloaded once into `models/`
  (git-ignored).
- The reader model `models/sketch_reader.onnx` is also git-ignored, so a fresh
  clone has to train it once (see "Train the reader").

## Setup

```bash
cd image-ml
py -3.12 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe download_models.py
```

`download_models.py` uses plain HTTPS with `Range` requests, so an interrupted
download resumes where it stopped. It never runs during an API request.

## Train the reader

Needs about 1.5 GB of disk for PyTorch and 25 minutes on a laptop CPU.

```bash
py -3.12 -m venv .venv-train
.venv-train/Scripts/python.exe -m pip install torch numpy==2.2.1 opencv-python-headless==4.10.0.84 onnx
.venv-train/Scripts/python.exe sketch_data.py
.venv-train/Scripts/python.exe train_sketch.py --minutes 25
```

`sketch_data.py` downloads about 100 MB of Google Quick, Draw! drawings
(CC BY 4.0). Training prints the accuracy on drawings it never trained on.

## Run

```bash
.venv/Scripts/python.exe app.py
```

- Service: `http://127.0.0.1:8790` (loopback only, no CORS).
- Demo page: `http://127.0.0.1:8790/` — pen canvas, load PNG, Read drawing,
  labelled boxes with confidence, strength slider, manual box, before/after,
  "AI changed X%", Accept, Reject, Download, HD export.

## API

| Route | Input | Output |
|---|---|---|
| `GET /health` | — | `{"status": "ok", "models": {"upscale": ..., "sketch_fix": ...}}` |
| `POST /analyze` | `image` file | `{"parts": [{"part", "box", "confidence"}]}` |
| `POST /sketch-fix` | `image`, `box`, optional `part`, `strength` (0..1) | `{"image": "<base64 PNG>", "part", "confidence_before", "confidence_after", "max_shift_px", "changed_percent", "kept", "reason", "moved_mask"}` |
| `POST /edit` | `image`, `mode` (`auto`/`manual`), optional `operation` | auto: the parts to pick from; manual: HD export (`upscale`) |

`sketch_fix` interface used here (implemented in `sketch_fix.py`):

```python
read(rgba) -> [{"part": str, "box": [x, y, w, h], "confidence": float}]
fix(rgba, box, part="auto", strength=0.7) -> {"image": RGBA array, ...}
```

`rgba` is a uint8 numpy array HxWx4. `sketch_fix.ModelMissing` becomes a 503;
`ValueError` becomes a 422.

## Rules kept by the service

- Accepted input: PNG, JPEG, WebP. Max 20 MB and 4096 px on the longest side.
  Both are checked from the header before the full decode.
- Errors are JSON: `{"error": {"code": "...", "message": "..."}}`.
- A missing model returns 503 and names the script to run (`download_models.py`
  or `train_sketch.py`). Models are never downloaded inside a request.
- One edit (`/sketch-fix`, `/edit`) runs at a time; a second one gets 409.
- HD export limits the longest side to 1536 px first and says so in `limit`.
  Inference runs in overlapping, blended 256 px tiles.

## Tests

```bash
.venv/Scripts/python.exe -m pytest -q
```

`tests/test_api.py` uses a fake `sketch_fix` and a fake upscale session: no
network, no real models. It checks the upload checks, the 503 for a missing
model, part selection, manual box, strength limits, the busy lock and HD export.

## Licences

Swin2SR: Apache-2.0 (original `caidas` model). Rows are in
`delivery/DISCLOSURE_LOG.md`. Models are not committed.

## Files

| File | Purpose |
|---|---|
| `app.py` | FastAPI service on 127.0.0.1:8790, upload checks, sketch routes |
| `editors.py` | Swin2SR loader and per-tile pre/post-processing (HD export) |
| `pipeline.py` | 1536 px limit, overlapping tiles, HD export edit |
| `download_models.py` | Resumable HTTPS download into `models/` |
| `static/index.html` | Sketch OCR page: canvas, parts, fix, accept/reject |
