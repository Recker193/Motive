# Motive Engine (Rust local service)

Local, stateless HTTP service used by Motive for image-processing work.  
**Status:** `POST /v1/render` supports solid background + image/shape compositing (deterministic); text layers and layer `filter` are not wired yet. `POST /v1/palette` and `POST /v1/filter` are implemented.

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

## Smoke & bench

Two scripts and one example verify the engine without touching any source:

- `engine/scripts/smoke.sh` (Linux) and `engine/scripts/smoke.ps1` (Windows) with the
  same behaviour: `cargo build --release`, start the binary in the background on
  `MOTIVE_PORT` (default 8787), wait until `/health` answers (max 10 s), call
  `/health`, `/v1/palette`, `/v1/filter` (neon, noir, warm, posterize) and
  `/v1/render` with a generated 1080x1350 request (one image layer, one rect, and a
  text layer that is skipped when the endpoint answers `422 NOT_IMPLEMENTED`),
  write `engine/target/smoke/poster.png`, print PASS/FAIL per call, exit non-zero on
  any failure, and always kill the server it started. They use only curl (plus
  base64 on Linux / certutil on Windows); no jq or python.

```bash
./engine/scripts/smoke.sh
```

`smoke.ps1` is the Windows equivalent; it was not run on this Linux machine.

- `engine/examples/bench.rs` (`cargo run --release --example bench`) calls the library
  router in-process (no HTTP) and prints the median of 20 runs for `/v1/palette` and
  each `/v1/filter` (neon, noir, warm, posterize) on a 1080x1350 image, and for a
  full demo `/v1/render` (1080x1350, one image layer + one rect).

```bash
cd engine
cargo run --release --example bench
```
