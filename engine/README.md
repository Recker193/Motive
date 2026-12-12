# Motive Engine (Rust local service)

Local, stateless HTTP service used by Motive for image-processing work.  
**Status:** `POST /v1/render` is a **STUB** (solid-colour PNG only); `POST /v1/palette` and `POST /v1/filter` are implemented.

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

### `POST /v1/render` (STUB)

Validates the request shape and returns a **solid-colour PNG** using `background` at `width x height`.
Layers are accepted structurally (validated) but **not rendered yet**.

```bash
curl -s -X POST http://127.0.0.1:8787/v1/render \
  -H 'Content-Type: application/json' \
  -d '{"width":256,"height":128,"background":"#1b1f3a","layers":[]}'
```

Response:

```json
{"image":"<base64-png>","width":256,"height":128}
```

Example with layer shapes (accepted by stub; not composited yet):

```bash
curl -s -X POST http://127.0.0.1:8787/v1/render \
  -H 'Content-Type: application/json' \
  -d '{
    "width": 512,
    "height": 512,
    "background": "#1b1f3a",
    "layers": [
      {"type":"shape","shape":"rect","x":20,"y":20,"w":200,"h":100,"color":"#ff3366"},
      {"type":"text","text":"Motive","x":40,"y":80,"size":48,"color":"#ffffff"}
    ]
  }'
```

## Palette & filter

Both routes take a base64 image. The format is detected from the bytes; only **PNG, JPEG or WebP** are
accepted (anything else: `415 UNSUPPORTED_MEDIA_TYPE`), and dimensions are checked from the header
(**max 4096x4096**, `422 INVALID_INPUT`) before the full decode.

### `POST /v1/filter`

Applies one deterministic pixel filter and returns the result as a base64 PNG.

| Filter | Effect |
|---|---|
| `neon` | Boost saturation and contrast, push toward magenta/cyan |
| `noir` | Grayscale with high contrast |
| `warm` | Shift toward orange |
| `posterize` | 4 levels per channel (0, 85, 170, 255) |

```bash
curl -s -X POST http://127.0.0.1:8787/v1/filter \
  -H 'Content-Type: application/json' \
  -d '{"image":"<base64-image>","filter":"neon"}'
```

Response:

```json
{"image":"<base64-png>"}
```

An unknown filter name returns `422 INVALID_INPUT` and lists the valid names in `message`/`details`.

### `POST /v1/palette`

```bash
curl -s -X POST http://127.0.0.1:8787/v1/palette \
  -H 'Content-Type: application/json' \
  -d '{"image":"<base64-image>","count":5}'
```

- `count` is optional (`1..=8`, default `5`).
- Downscales to at most 128 px before k-means, ignores fully transparent pixels.
- Fixed initialisation (centroids picked by sorted luminance, no RNG): same input always gives the
  same palette. Colours are ordered by cluster size, largest first.

Response:

```json
{"colors":["#1b1f3a","#ff3366","#f2e9dc"]}
```

Bad base64 on either route returns `400 INVALID_INPUT`.

## Validation / limits (enforced now)

- Body limit: **20 MB** (`413 PAYLOAD_TOO_LARGE`, JSON error shape)
- `width` / `height`: integers, `1..=4096` (`422 INVALID_INPUT` on bad values)
- `background`: `#rrggbb` hex (`422 INVALID_INPUT`)
- JSON syntax errors: `400 BAD_JSON`
- Wrong content type: `415 UNSUPPORTED_MEDIA_TYPE`
- Unsupported/invalid input values: `422 INVALID_INPUT`

Error shape:

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "...",
    "details": {}
  }
}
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
