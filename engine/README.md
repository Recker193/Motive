# Motive Engine (Rust local service)

Local, stateless HTTP service used by Motive for image-processing work.  
**Status:** `POST /v1/render` supports solid background + image/shape compositing (deterministic). Text layers and `filter` application are not implemented yet.

## Run

```bash
cd engine
cargo run --release
```

- Binds to `127.0.0.1:${MOTIVE_PORT:-8787}` (localhost only, never `0.0.0.0`).
- Health check: `curl -s http://127.0.0.1:8787/health`

## Environment variables

| Variable | Default | Purpose |
|---|---:|---|
| `MOTIVE_PORT` | `8787` | Local engine listen port |

## Endpoints

### `GET /health`

```bash
curl -s http://127.0.0.1:8787/health
```

Response:

```json
{"status":"ok","version":"0.1.0"}
```

### `POST /v1/render`

Composites layers in order over a solid `background` and returns a PNG (`base64`).

```bash
curl -s -X POST http://127.0.0.1:8787/v1/render \
  -H 'Content-Type: application/json' \
  -d '{"width":256,"height":128,"background":"#1b1f3a","layers":[]}'
```

Shape + image example (image is base64 PNG/JPEG/WebP bytes):

```bash
curl -s -X POST http://127.0.0.1:8787/v1/render \
  -H 'Content-Type: application/json' \
  -d '{
    "width": 512,
    "height": 512,
    "background": "#1b1f3a",
    "layers": [
      {"type":"shape","shape":"rect","x":20,"y":20,"w":200,"h":100,"color":"#ff3366"},
      {"type":"image","image":"<BASE64_PNG_JPEG_OR_WEBP>","x":40,"y":40,"w":128,"h":128}
    ]
  }'
```

Response:

```json
{"image":"<base64-png>","width":512,"height":512}
```

## Validation / limits / behavior

- Body limit: **20 MB** (`413 PAYLOAD_TOO_LARGE`, JSON error shape)
- `width` / `height`: integers, `1..=4096` (`422 INVALID_INPUT`)
- `background` / colors: `#rrggbb` hex (`422 INVALID_INPUT`)
- JSON syntax errors: `400 BAD_JSON`; wrong content type: `415 UNSUPPORTED_MEDIA_TYPE`
- Image layers: format detected from bytes (PNG/JPEG/WebP only; others `415`), decode limits enforced (max 4096x4096 + alloc guard), resized to `w x h` with fixed Triangle filter, alpha-blended, clipped off-canvas (no error)
- `image.filter` is accepted but ignored for now (filter module to be integrated later; do not add `filter.rs` here)
- `shape` supports `rect` only; off-canvas clipped
- `text` layers return `422 NOT_IMPLEMENTED` (planned)
- Deterministic: same request => byte-identical PNG

Error shape:

```json
{"error":{"code":"INVALID_INPUT","message":"...","details":{}}}
```

## Checks

```bash
cargo fmt --check
cargo clippy -- -D warnings
cargo test
```

## Notes

- Stateless: no disk writes, no outbound network.
- Binds localhost only.
- AI-assisted implementation (see `../delivery/DISCLOSURE_LOG.md`).
