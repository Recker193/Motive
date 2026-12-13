# Motive Engine (Rust local service)

Local, stateless HTTP service used by Motive for image-processing work.  
**Status:** `POST /v1/render` supports solid background + image/shape/text compositing with per-layer filters (deterministic). `POST /v1/palette` and `POST /v1/filter` are implemented. No stub paths remain.

## Run

```bash
cd engine
cargo run --release
```

- Binds to `${MOTIVE_BIND:-127.0.0.1}:${MOTIVE_PORT:-8787}`. Loopback (the default) serves every route. A non-loopback `MOTIVE_BIND` (a hosted container) serves only the stateless routes: no kit writes, live previews or plugin webhooks, because the engine has no login. See `deploy/README.md`.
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

`image` layers may carry `"filter":"neon"|"noir"|"warm"|"posterize"`, applied to the decoded layer
before it is scaled and composited.

### Text layers

The renderer draws single-line text with an embedded **Bebas Neue Regular** (SIL OFL 1.1, `assets/fonts/`):

```bash
curl -s -X POST http://127.0.0.1:8787/v1/render \
  -H 'Content-Type: application/json' \
  -d '{
    "width": 1080,
    "height": 1350,
    "background": "#0b0d1a",
    "layers": [
      {"type":"shape","shape":"rect","x":80,"y":920,"w":320,"h":14,"color":"#ff3cac"},
      {"type":"text","text":"MIDNIGHT JAZZ","x":80,"y":760,"size":120,"color":"#f5f5f5"}
    ]
  }'
```

| Field | Rule |
|---|---|
| `text` | 1..=200 characters, one line, **no wrapping** |
| `x`, `y` | integers; `y` is the **top** of the text box (baseline at `y + ascent`) |
| `size` | 8..=512, the font's **line height in px**; the box is exactly `x..x+width` by `y..y+size` |
| `color` | `#rrggbb` |

Left-aligned, kerned (Bebas Neue ships no `kern`/GPOS pairs, so advances end up uniform),
alpha-blended with antialiasing, and clipped off-canvas without an error. Out-of-range values return
`422 INVALID_INPUT` with `details.field` pointing at the offending layer field.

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

## Motion: `POST /v1/animate`

Renders the same layer stack as `/v1/render` over several frames and returns a looping GIF. It is the
"poster comes alive" step: the motion version is derived from the still, so it belongs to the same lineage.

Request:

```json
{
  "render": { "width": 540, "height": 675, "background": "#0b0d1a", "layers": [ ... ] },
  "frames": 24,
  "fps": 12
}
```

- `frames` 2–48 (default 24), `fps` 1–30 (default 12); `render.width`/`height` at most 720 (GIF encoding cost).
- Any layer may carry `"animate": {"dx", "dy", "scale", "opacity", "start", "end"}`. At `start` (a 0–1
  fraction of the timeline) the layer is offset by `dx`/`dy`, scaled by `scale` (0.1–4) and, for shapes only,
  has its opacity multiplied by `opacity` (0–1). It eases out (cubic) to its normal state by `end`.
- Image layers with `scale` ≥ 1 zoom inside their own box (a push-in) and never paint outside it.
- The last frame is identical to the `/v1/render` result for the same `render` body.
- Response: `{"image": "<base64 gif>", "width", "height", "frames", "fps"}`.
- Image layers also accept `zoom` (1–4, default 1) in `/v1/render`: zoom into the centre inside the box.
- Measured: 24 frames at 540×675 with a photo, a scrim, a title and an accent in about 0.56 s, 225 KiB.
- Fixture: `engine/fixtures/demo_animate.json` (used by the smoke scripts).

## Studios on the same layers: grade, SVG, batch, MCP

- **Colour grade**: image layers take `"grade": {exposure, contrast, saturation, temperature, vignette}`.
- **`POST /v1/svg`**: the layer stack as an editable SVG (vector rects, outlined text, embedded images).
- **`POST /v1/batch`**: `{template, rows}` → one PNG per row, `{{key}}` placeholders filled from each row.
- **`motive-mcp`**: the same tools for agents over MCP stdio, plus `blender_*` tools that drive the user's live Blender through the Motive Bridge add-on (loopback only; token via `MOTIVE_BLENDER_TOKEN`, see `docs/CONTRACT.md`).
  `claude mcp add motive -- "$PWD/target/release/motive-mcp"` (or use the repo's `.mcp.json`).

Shapes and limits: `docs/CONTRACT.md`. Tests: `tests/studios.rs` (includes a stdio MCP round trip).

## Plugins and webhooks: `/v1/plugins`

The operator registers integrations in `plugins.json` (or the file named by `MOTIVE_PLUGINS`; copy
`plugins.example.json`; the real file is git-ignored). Entry: `{"id", "name", "description", "webhook"}`.

- `GET /v1/plugins` → `{"plugins": [{id, name, description}]}`. Webhook URLs are never returned.
- `POST /v1/plugins/{id}/send` with `{"render": {...}}` renders the poster and POSTs
  `{plugin, event: "render", image (base64 PNG), width, height}` to that plugin's webhook.
  Unknown id → 404 `PLUGIN_NOT_FOUND`; non-2xx, unreachable or slower than 5 s → 502 `WEBHOOK_FAILED`.
- Requests carry a plugin id, never a URL, so callers cannot aim the engine at other hosts.
- Webhooks are plain `http://` only (no TLS crate); use a local relay such as n8n for https services.
- MCP: `plugin_list` and `plugin_send`.

## Poster check, size pack, brand kits

- **`POST /v1/check`** (body = a `/v1/render` body) → `{"ok", "issues": [{layer, kind, severity, message, fix}]}`.
  Kinds: `off_canvas` and `low_contrast` (errors), `margin`, `too_small` and `overlap` (warnings). `fix` is
  the new value to apply to that layer (`x`/`y`, `size`, `color`). Contrast needs 4.5:1 (3:1 for type over 5% of
  the height). Text boxes ignore `rotation`; contrast uses the average colour behind the box.
  MCP: `check_poster`.
- **`POST /v1/resize`** `{render, targets?: [{name, width, height}], png?}` → `{"sizes": [{name, width, height,
  document, image}]}`. Defaults: square 1080², story 1080×1920, landscape 1200×630, a4 1240×1754 (max 8 targets).
  Layers covering the whole canvas stretch to fill the target; the rest scales to fit and centres.
  MCP: `resize_poster`.
- **Brand kits** (`kits.json`, or `MOTIVE_KITS`; git-ignored): `GET /v1/kits`, `POST /v1/kits {name, palette[, id]}`
  (3–6 colours with roles, upsert), `DELETE /v1/kits/{id}`. `POST /v1/variants` takes `"kit": "<id>"` when `palette` is absent.
  **`POST /v1/kits/combine`** `{base, scheme}` builds a 5-colour palette (monochrome, analogous, complementary,
  triadic, split) that ends with a dark and a light neutral. A kit may also carry a `style`:
  `{"layouts": [...], "grade": {"saturation": [lo, hi], ...}}` (layout names from `/v1/variants`; grade keys exposure,
  contrast, saturation, temperature, vignette). `/v1/variants` with that kit then uses only those layouts and draws the
  hero grade from those ranges. Seven **template kits** ship built in (`builtin: true`, listed first, read-only; save a
  copy under another name): night-market, swiss-minimal, neon-club, pastel-spring, retro-sunset, forest-calm, mono-noir. MCP: `kit_list`, `kit_save`, `kit_delete`, `palette_combine`.

### Kit structure and preview

A kit has **3 to 6 colours**, each with a role: **1–2 main, 2–4 secondary, 0–2 tertiary** (`roles` is one entry per
colour; omitted roles are derived, and colours are stored main first). Beyond those, a kit may carry an `accent` and a
`subaccent` (highlights), a `background` and an `ink` (page and text colour), up to 5 `mood` words, and the `style`
above. `POST /v1/kits/preview {kit: "<id>"}` or `{draft: {...}}` (an unsaved kit, for live editing) draws a brand board:
colour blocks sized by role with hex labels, a mock poster made from the kit, accent/sub-accent chips, background, ink,
mood and a type sample. Returns `{image, width, height, document}` (1200×800; the document is an ordinary layer stack).
Rule violations come back as a 422 that says which rule. MCP: `kit_preview`. A kit that names its `background` and `ink` (all templates do) also fixes them for `/v1/variants`: every variant keeps that
page and text colour and alternates the accent and sub-accent; an explicit `palette` still wins. `POST /v1/kits/apply {kit, render}`
(MCP `kit_apply`) recolours a document from a kit: page, text and plain shapes, leaving images and gradients.

### Live previews from other apps

`POST /v1/previews {app, name, image}` (base64 PNG/JPEG/WebP) shows a picture in the suite's **Tools > Live previews** tab;
`GET /v1/previews`, `GET /v1/previews/{id}/image` and `DELETE /v1/previews` read and clear. Same `app` + `name` replaces the
earlier picture (a live view); newest first, 12 kept in memory. Bridge scripts for Krita, Inkscape and DaVinci Resolve live in
`bridges/` (see its README for which are tested).

## 3D spatial understanding

An agent driving Blender through `blender_scene` only gets names and transforms. `engine/src/spatial.rs` turns that
into geometry (pure computation, no Blender needed), served as routes and as MCP tools that read the live scene:

- **`blender_spatial`** / `POST /v1/spatial {scene, fov_deg?, aspect?}`: real bounds and sizes per object (rotation- and
  scale-aware), `on_top_of` / `touching` / `overlapping` relations, nearest neighbour per object, ground level, and
  **issues with fixes**: `floating`, `interpenetrating`, `out_of_view`. With a camera, each object also gets whether it is in
  view, its depth, and where it appears (`upper left`, `centre`, `behind the camera`). A `summary` sentence is included.
- **`blender_place`** / `POST /v1/spatial/place`: where to put something instead of guessing coordinates. `relation`:
  `on_top_of`, `next_to` (`direction` +x/-x/+y/-y, `gap`), `toward_camera`, `on_ground`. Give `name` (move an existing
  object) or `kind` + `scale` (a new primitive). Returns `location` and a ready `op` for `blender_ops`.
- **`blender_frame`** / `POST /v1/spatial/frame`: camera location and rotation that frames the objects (default: all solid
  ones) from an azimuth/elevation with a margin; returns a ready `set_camera` op.

Limits: boxes are axis-aligned bounds of the rotated primitive (loose for spheres), the camera uses a default 39.6° lens
unless `fov_deg` is given (the bridge does not report lens), and the user's own meshes have no known size (the scene output
lacks dimensions), so they count as points. Occlusion between objects is not computed.

## Validation / limits / behavior

- Body limit: **20 MB** (`413 PAYLOAD_TOO_LARGE`, JSON error shape)
- `width` / `height`: integers, `1..=4096` (`422 INVALID_INPUT`)
- `background` / colors: `#rrggbb` hex (`422 INVALID_INPUT`)
- JSON syntax errors: `400 BAD_JSON`; wrong content type: `415 UNSUPPORTED_MEDIA_TYPE`
- Image layers: format detected from bytes (PNG/JPEG/WebP only; others `415`), decode limits enforced (max 4096x4096 + alloc guard), resized to `w x h` with fixed Triangle filter, alpha-blended, clipped off-canvas (no error)
- `image.filter`: optional `neon`/`noir`/`warm`/`posterize`, applied to the layer before scaling; unknown names `422 INVALID_INPUT`
- Image layers: optional `fit` = `fill` (default, stretch) or `cover` (keep aspect ratio, centre crop; use for photos); other values → `422`
- `shape` supports `rect` only; off-canvas clipped. Optional `opacity` (0–1) and `to_opacity` (0–1, vertical fade from top to bottom) for translucent overlays and title scrims; outside 0–1 → `422`
- `text`: 1..=200 chars, `size` 8..=512, `#rrggbb`; `y` is the box top; clipped off-canvas; out-of-range values `422 INVALID_INPUT`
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
- Fonts: `assets/fonts/BebasNeue-Regular.ttf` with its `OFL.txt` (SIL OFL 1.1), embedded at compile
  time via `include_bytes!`; sha256 and source are recorded in `../delivery/DISCLOSURE_LOG.md`.
- AI-assisted implementation (see `../delivery/DISCLOSURE_LOG.md`).

## Smoke & bench

Two scripts and one example verify the engine without touching any source:

- `engine/scripts/smoke.sh` (Linux) and `engine/scripts/smoke.ps1` (Windows) with the
  same behaviour: `cargo build --release`, start the binary in the background on
  `MOTIVE_PORT` (default 8787), wait until `/health` answers (max 10 s), call
  `/health`, `/v1/palette`, `/v1/filter` (neon, noir, warm, posterize) and
  `/v1/render` with `fixtures/demo_render.json` (1080x1350: neon-filtered image layer,
  accent rect, text title — no fallback, so a text regression fails the smoke),
  write `engine/target/smoke/poster.png`, print PASS/FAIL per call, exit non-zero on
  any failure, and always kill the server it started. They use only curl (plus
  base64 on Linux / certutil on Windows); no jq or python.

```bash
./engine/scripts/smoke.sh
```

`smoke.ps1` is the Windows equivalent; it was not run on this Linux machine.

- `engine/examples/bench.rs` (`cargo run --release --example bench`) calls the library
  router in-process (no HTTP) and prints the median of 20 runs for `/v1/palette` and
  each `/v1/filter` (neon, noir, warm, posterize) on a 1080x1350 image, for a
  full demo `/v1/render` (1080x1350, one image layer + one rect), and for the demo
  fixture itself (image + rect + 120 px title). Measured numbers and the exact machine
  and power state are recorded in `engine/BENCHMARKS.md`.

```bash
cd engine
cargo run --release --example bench
```
