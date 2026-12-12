# Motive Contract (slice)

Status: hackathon slice contract (engine section only). This is the source of truth for the UI ↔ backend ↔ engine boundary for the implemented endpoints.

## Shared rules

- Transport: HTTP + JSON.
- Engine binds localhost only (`127.0.0.1:${MOTIVE_PORT:-8787}`).
- Images are base64-encoded PNG bytes in JSON fields (e.g. `image`).
- Max request body: 20 MB.
- Max image/canvas dimension: 4096x4096.
- Error shape (all endpoints):

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "Human-readable message",
    "details": {}
  }
}
```

Common error codes/statuses (engine):
- `400 BAD_JSON` — malformed JSON
- `413 PAYLOAD_TOO_LARGE` — body exceeds 20 MB
- `415 UNSUPPORTED_MEDIA_TYPE` — missing/wrong content type, or unsupported image format (supported: PNG, JPEG, WebP)
- `422 INVALID_INPUT` — schema/value validation failure (bad dimensions, bad hex color, bad base64, decode limit, etc.)
- `422 NOT_IMPLEMENTED` — request is structurally valid but feature not implemented yet (e.g. text layer)
- `500 RENDER_ERROR` — internal render/encode failure

## Engine

### `GET /health`

Request: no body.

Response `200`:

```json
{"status":"ok","version":"0.1.0"}
```

`version` comes from the engine package version (`CARGO_PKG_VERSION`).

### `POST /v1/render` (implemented: solid background + image/shape compositing; STUB for filters/text)

Composites layers in order over a solid background and returns a PNG.

Request `application/json`:

```json
{
  "width": 512,
  "height": 512,
  "background": "#1b1f3a",
  "layers": [
    {"type":"image","image":"<base64 png/jpeg/webp>","x":0,"y":0,"w":256,"h":256,"filter":"neon"},
    {"type":"shape","shape":"rect","x":20,"y":20,"w":200,"h":100,"color":"#ff3366"},
    {"type":"text","text":"Motive","x":40,"y":80,"size":48,"color":"#ffffff"}
  ]
}
```

Notes:
- `width`/`height`: integers `1..=4096`.
- `background`: `#rrggbb`.
- `layers` are drawn in order.
- `image` layer:
  - `image` is base64 of PNG/JPEG/WebP bytes (format detected from bytes; others => `415`).
  - Decode limits enforced before/while decoding (max 4096x4096, alloc guard). Oversize/limit failures => `422 INVALID_INPUT`.
  - Image is resized to `w x h` using a fixed Triangle filter (deterministic).
  - Alpha-blended over canvas.
  - Off-canvas placement is clipped (no error).
  - `filter` field is accepted but **ignored for now** (filter module will be integrated after merge).
- `shape` layer: `shape` must be `rect`; `color` must be `#rrggbb`; off-canvas is clipped.
- `text` layer: currently **not implemented**; returns `422 NOT_IMPLEMENTED` with a JSON error.

Response `200`:

```json
{
  "image": "<base64 png>",
  "width": 512,
  "height": 512
}
```

The output is deterministic for the same request (same bytes).

### Not implemented yet (planned)

- `POST /v1/filter`
- `POST /v1/palette`
- Text rendering in `/v1/render`
- Applying `image.filter` via `engine/src/filter.rs` (`apply(img, name)`) once merged
