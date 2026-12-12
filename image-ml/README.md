# image-ml — Motive image doctor

A small local service that looks at an artistic image, finds technical defects,
repairs them, and edits on request. This folder is self-contained: it does not
import or change any other part of the repository.

**Status:** step A. Manual mode with `deblur` and `upscale`. The defect detector
(step B) and `remove_background` / `remove_object` (step C) come next.

## Requirements

- Windows, Python 3.12 (CPU only; CUDA is not used).
- About 100 MB of models, downloaded once into `models/` (git-ignored).

## Setup

```bash
cd image-ml
py -3.12 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe download_models.py
```

`download_models.py` uses plain HTTPS with `Range` requests, so an interrupted
download resumes where it stopped. It never runs during an API request.

## Run

```bash
.venv/Scripts/python.exe app.py
```

- Service: `http://127.0.0.1:8790` (loopback only, no CORS).
- Demo page: `http://127.0.0.1:8790/`.

## API

| Route | Input | Output |
|---|---|---|
| `GET /health` | — | `{"status": "ok", "models": {...}}` |
| `POST /analyze` | `image` file | `{"defects": {"blur": 0.0, ...}, "recommended": [...]}` |
| `POST /edit` | `image`, `mode` (`auto`/`manual`), `operation`, optional `text`, optional `box` | `{"image": "<base64 PNG>", "steps": [{"operation", "engine", "before", "after", "kept", "reason"}], "timing": {...}, "limit": {...}}` |

- Accepted input: PNG, JPEG, WebP. Max 20 MB and 4096 px on the longest side.
  Both are checked from the header before the full decode.
- Errors are JSON: `{"error": {"code": "...", "message": "..."}}`.
- A missing model returns 503 and names the script to run (`download_models.py`
  or `train.py`). Models are never downloaded inside a request.
- One edit runs at a time; a second concurrent edit gets 409.
- Images longer than 1536 px on the longest side are scaled down first and the
  result says so in `limit.input_resized_from`.
- Inference runs in overlapping, blended tiles (deblur 384 px / 32 overlap,
  upscale 256 px / 16 overlap) so large images fit in CPU memory.
- Manual text box: simple Romanian or English phrases map to operations
  (`fa mai clar` → deblur, `mareste` → upscale). Unknown text returns the list.

## Tests

```bash
.venv/Scripts/python.exe -m pytest -q
```

No network, no real models: the tests use fake sessions and check validation,
the 503 for a missing model, tiling limits, keyword mapping and the busy lock.

## Measured time (step A)

Filled from `tools/bench.py` on this machine. See the step-A report.

| Operation | Input | Time |
|---|---|---|
| deblur | 800×600 | see report |
| upscale ×2 | 800×600 | see report |

## Files

| File | Purpose |
|---|---|
| `app.py` | FastAPI service on 127.0.0.1:8790, upload validation, JSON errors |
| `detector.py` | Loads `models/detector.onnx`, averages 7 native 224 px crops |
| `editors.py` | Pretrained model loaders and per-tile pre/post-processing |
| `pipeline.py` | Size limit, overlapping tiles, manual keywords, auto mode (step B) |
| `download_models.py` | Resumable HTTPS download into `models/` |
| `train.py` | Trains and exports the detector (step B) |
| `static/index.html` | Upload, defect scores, buttons, before/after view |

## Licences

NAFNet: MIT. Swin2SR: Apache-2.0 (original `caidas` model). Library and model
rows are in `delivery/DISCLOSURE_LOG.md`. Models are not committed.
