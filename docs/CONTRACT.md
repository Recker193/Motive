# Motive Contract (slice)

Status: hackathon slice contract (engine + backend bridge). This is the source of truth for the UI ↔ backend ↔ engine boundary for the implemented endpoints.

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
- `422 INVALID_INPUT` — schema/value validation failure (bad dimensions, bad hex color, bad text length/size, bad base64, decode limit, etc.)
- `422 NOT_IMPLEMENTED` — reserved for a structurally valid request whose feature is not implemented; **no endpoint returns it in this slice** (text layers used to, and now render)
- `500 RENDER_ERROR` — internal render/encode failure (including a failed embedded-font load)

## Engine

### `GET /health`

Request: no body.

Response `200`:

```json
{"status":"ok","version":"0.1.0"}
```

`version` comes from the engine package version (`CARGO_PKG_VERSION`).

### `POST /v1/render` (implemented: solid background + image/shape/text compositing, per-layer filters)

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
  - `filter` is optional and applied to the decoded layer **before** it is scaled and composited: `neon`, `noir`, `warm` or `posterize`. Unknown name => `422 INVALID_INPUT` with `details.valid` listing the names.
- `image` layer: optional `fit`: `"fill"` (default, stretch to `w`×`h`) or `"cover"` (keep the aspect ratio,
  crop the centre; use this for photos). Anything else returns `422 INVALID_INPUT`.
- `shape` layer: `shape` must be `rect`; `color` must be `#rrggbb`; off-canvas is clipped.
  Optional `opacity` (0–1, default 1) blends the rect over what is below. Optional `to_opacity` (0–1)
  fades it vertically from `opacity` at the top edge to `to_opacity` at the bottom edge, e.g. a title
  scrim: `{"type":"shape","shape":"rect","x":0,"y":700,"w":1080,"h":650,"color":"#0b0d1a","opacity":0,"to_opacity":0.92}`.
  Out-of-range values return `422 INVALID_INPUT`.
- `text` layer: single-line, left-aligned, kerned, alpha-blended, clipped off-canvas (no error).
  - `text`: 1..=200 characters (Unicode scalar values), **no wrapping** — newlines are not special.
  - `x`, `y`: integers; `y` is the **top** of the text box, not the baseline (the baseline sits at `y + ascent`).
  - `size`: integer `8..=512`, the font's **line height in pixels**; the box is exactly `x .. x + width` by `y .. y + size`.
  - `color`: `#rrggbb`.
  - Font: embedded Bebas Neue Regular, SIL OFL 1.1 (see `engine/assets/fonts/`). Bebas Neue ships no
    `kern`/GPOS pairs, so advances are uniform even though kerning is applied per pair.
  - Out-of-range `text`/`size`/`color` => `422 INVALID_INPUT` with `details.field` (`layers[i].text`,
    `layers[i].size`, `layers[i].color`).

Response `200`:

```json
{
  "image": "<base64 png>",
  "width": 512,
  "height": 512
}
```

The output is deterministic for the same request (same bytes).

### `POST /v1/filter`, `POST /v1/palette`

Implemented (`engine/src/filter.rs`, `engine/src/palette.rs`); see `engine/README.md` for the request and
response shapes. Both share the image decoder described above (PNG/JPEG/WebP, 4096x4096 and alloc limits).

### `POST /v1/animate` (motion stage)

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

### Layer `rotation` and the `ellipse` shape

- Every layer accepts `"rotation": <degrees>` (−3600–3600, clockwise, like CSS) around the centre of its box.
  The box is `x, y, w, h` for images and shapes, and `x, y, measured width, size` for text. Out of range → 422
  with `details.field = "layers[i].rotation"`. Rotated layers are drawn upright on a tile and resampled
  (bilinear, premultiplied), so edges stay smooth.
- Shapes accept `"shape": "ellipse"` (inscribed in `x, y, w, h`, antialiased rim) next to `"rect"`; `opacity` /
  `to_opacity` fades work the same. Unknown shapes → 422.
- `/v1/svg` exports `<ellipse>` and `transform="rotate(deg cx cy)"`; `/v1/animate` and `/v1/batch` keep both.

### Shape gradients and textures (`engine/src/paint.rs`)

Shapes (rect and ellipse) accept two optional fields. A shape with neither renders exactly as before.

```json
{"type":"shape","shape":"rect","x":0,"y":0,"w":1080,"h":700,"color":"#E07A1F",
 "gradient":{"to":"#7A1F2B","angle":90,"kind":"linear"},
 "texture":{"kind":"stripes","color":"#ffffff","opacity":0.25,"scale":12,"angle":45,"overlay":false}}
```

- `gradient`: `color` is the start, `to` the end (`#rrggbb`). `kind` `linear` (default) or `radial` (start at the
  centre, end at the edge). `angle` degrees, 0 = left to right, 90 = top to bottom (default 90), ±3600.
- `texture`: `kind` one of `stripes`, `dots`, `grid`, `checker`, `noise`; `color` `#rrggbb`; `opacity` 0–1
  (default 0.25); `scale` 2–200 px (default 12); `angle` for stripes (default 45). `overlay: true` draws only the
  pattern with no fill underneath (grain, scanlines). `noise` is deterministic (same request, same pixels).
- Works with `opacity`/`to_opacity` fades, `rotation`, `/v1/animate` and `/v1/batch`. Bad values → 422 with
  `details.field` such as `layers[0].texture.kind`.
- `/v1/svg` exports `<linearGradient>`/`<radialGradient>` and `<pattern>` fills that match the PNG; `noise` is
  approximated with `feTurbulence`, so its grain differs slightly from the PNG.

### `POST /v1/variants` (seeded poster variants)

One brief and a seed give up to 12 different, deterministic posters. Same request and seed: byte-identical output.

```json
{"title": "Night Market on the Old Bridge", "subtitle": "Street food & jazz", "details": "Fri 14 Nov",
 "palette": ["#2B1A12", "#E07A1F", "#7A1F2B", "#F3E6D3"], "image": "<base64, optional>",
 "seed": 7, "count": 6, "width": 1080, "height": 1350, "render": true}
```

- `title` 1-80 chars (required); `subtitle`, `details` up to 120; `palette` 2-6 `#rrggbb` (default: the Motive palette);
  `count` 1-12 (default 6); `width`/`height` 200-4096 (default 1080x1350); `render` false returns documents only.
- Six layout archetypes (`stack-left`, `centered`, `top-banner`, `diagonal`, `badge`, `split`). The seed shuffles
  their order, so any six variants of one seed use six different layouts. Colour roles (background, accent, ink) come
  from the palette; text is always at least 4.5:1 against what it sits on. Type is wrapped and fitted to the canvas.
  With an `image`, each variant crops it (cover) and applies its own colour grade.
- Response: `{seed, hero_placeholder: "@hero", variants: [{index, seed, layout, colors: {background, accent, ink},
  document, image?}]}`. `document` is a `/v1/render` request (editable in the 2D app); the photo appears as the string
  `"@hero"`, so a client substitutes its own copy. `image` is the PNG (base64) unless `render` is false.
- Errors: 422 `INVALID_INPUT` with `details.field` (`title`, `count`, `palette`, `width`, `subtitle`, `details`).
- Also an MCP tool: `poster_variants` (saves each PNG and its document JSON).

### Image layer `grade` (colour page, in every endpoint that takes layers)

`"grade": {"exposure": 0, "contrast": 1, "saturation": 1, "temperature": 0, "vignette": 0}` on an image layer,
applied after `filter`. Ranges: exposure −2–2 (stops), contrast 0–2, saturation 0–2 (0 = black and white),
temperature −1 (cool) – 1 (warm), vignette 0–1. All fields optional; out of range → 422 with
`details.field = "layers[i].grade.<name>"`.

### Polygon shapes and `POST /v1/boolean`

A shape layer may have `"shape": "polygon"` with `"path"`: an array of contours, each an array of `[x, y]` points in
0..1 coordinates of the layer box (`x`, `y`, `w`, `h`). Contours are filled even-odd, so a nested contour is a hole.
Hexagons, stars, edited nodes and boolean results are polygons. Limits: 1..64 contours, at least 3 points each, at
most 5000 points in total, coordinates finite and within -10..10. Gradient, texture, opacity fade and rotation work
as for other shapes; `/v1/svg` emits a `<path fill-rule="evenodd">`.

`POST /v1/boolean` body `{"op": "union"|"intersect"|"difference"|"xor", "a": [[[x,y],...],...], "b": [...]}`
(`difference` is a minus b). Points are in any one coordinate space (the editor sends canvas pixels). Response
`{"path": [[[x,y],...],...]}`: the result's contours in the same space; holes are separate contours. Errors:
`422 INVALID_INPUT` for an unknown op, fewer than 3 points in a contour, non-finite numbers or over 20000 points.

### `POST /v1/svg` (vector export)

Same body as `/v1/render`, same validation. Response: `{"svg": "<svg ...>", "width", "height"}`. Rects stay
`<rect>` (fades become a `linearGradient`); text becomes outlined `<path>`s from the embedded Bebas Neue
(`aria-label` keeps the words), so it matches the raster in any viewer and opens in Inkscape/Illustrator;
image layers are embedded PNGs already fitted, filtered and graded. Every element has `id="layer<i>"`.

### `POST /v1/batch` (content automation)

```json
{ "template": { "width": 1080, "height": 1350, "background": "#0b0d1a", "layers": [ {"type": "text", "text": "{{title}}", ...} ] },
  "rows": [ {"title": "MONDAY JAZZ", "accent": "#e07a1f"}, {"title": "TUESDAY SOUL", "accent": "#7a1f2b"} ] }
```

In every string of `template`, `{{key}}` is replaced by the row's value. A string that is exactly `"{{key}}"`
takes the row's value as-is, so numbers (`"width": "{{w}}"`) and whole images can vary per row. 1–24 rows.
All rows are validated before any is rendered; a bad row → 422 with `details.row`. Response:
`{"images": [{"image": "<base64 png>", "width", "height"}, ...]}` in row order.

### MCP server (`motive-mcp`, for agents)

`cargo build --release` also builds `engine/target/release/motive-mcp`, an MCP server over stdio with the
tools `render_poster`, `export_svg`, `animate_poster`, `batch_render`, `poster_variants` and `extract_palette`, plus
`check_poster`, `resize_poster`, the brand-kit tools (`kit_list`, `kit_save`, `kit_preview`, `kit_delete`, `palette_combine`)
and the integration tools (`plugin_list`, `plugin_send`). Routes and rules for these are in `engine/README.md`
(poster check, size pack, kits and previews, plugins, 3D spatial). They take the same JSON as the endpoints above and run the same code (`engine::call`), with no network. Results are written to
`$MOTIVE_MCP_OUT` (default `./motive-out`); stills are also returned inline as PNG. An `"image"` value
`"file:/path/to.png"` is read from disk. The repo's `.mcp.json` registers it for Claude Code (build first).

#### Blender tools (live link to the user's Blender)

`blender_status`, `blender_scene`, `blender_ops`, `blender_render`, `blender_viewport`, `blender_snapshot`,
`blender_restore` forward a fixed set of calls to the **Motive Bridge** add-on running inside the user's Blender
(`blender/motive_bridge.py`, see its README for the protocol). They are the only MCP tools that use the network, and only
to `127.0.0.1`.

- Start the bridge in Blender (N-panel > Motive > Start), copy the token, and give it to the MCP server **through the
  environment**: `export MOTIVE_BLENDER_TOKEN=...` before launching your agent (and `MOTIVE_BLENDER_PORT` if not 8788).
  The token is per session and rotates, so don't commit it; it is never taken from tool arguments and never printed.
- `blender_status` needs no token. Every other call sends it as `X-Motive-Token`.
- Only the documented fields are forwarded (`ops`, and `width`/`height`/`samples`/`engine` for renders). The bridge refuses to
  change or delete objects Motive did not create (`motive=1`), returning 403, which the tool reports as an error.
- Renders and viewport captures are saved to `$MOTIVE_MCP_OUT` and returned inline as PNG.
- `blender_spatial`, `blender_place` and `blender_frame` read the live scene (`/v1/scene`) and compute relations, placements and camera
  framing in the engine; `blender_place` and `blender_frame` return ops for `blender_ops`, they change nothing themselves.
- Typical agent loop: `blender_status` -> `blender_snapshot` -> `blender_ops` -> `blender_render` (-> `blender_restore` to undo).

#### Third-party Blender server (optional)

`.mcp.json` also registers `blender`, the open-source [rust-blender-mcp](https://github.com/EL4CTEO/rust-blender-mcp)
(Apache-2.0, by EL4CTEO, not affiliated with the Blender Foundation; 21 typed tools: scene, object, material, render, batch...).
It is **not bundled or installed by this repo**: install it yourself (`npm install -g @el4cteo/rust-blender-mcp` or
`cargo install rust-blender-mcp`, then `rust-blender-mcp install` and `rust-blender-mcp doctor`) or the entry simply fails to start.
Its add-on is separate from Motive Bridge, so both can run. Leave its Python `exec` on the default `guarded` policy, or use
`--read-only` for inspection only. Use the `motive` `blender_*` tools for the Motive-specific spatial helpers and this server
for general modelling.

### Reference fixture

`engine/fixtures/demo_render.json` is the poster used by the smoke scripts and the bench: 1080x1350 on
`#0b0d1a`, a 16x16 embedded image layer at `540x675` with `"filter":"neon"`, an accent rect in `#ff3cac`
and the title `MIDNIGHT JAZZ` at size 120 in `#f5f5f5`. It is a regular request body: `--data-binary @engine/fixtures/demo_render.json`.
Any change to the contract above must keep this fixture rendering with `200`.

## Backend bridge

The Python backend wraps the engine for anything that must become a stored asset.
Both routes require a bearer token and the project's owner; an `asset_id` must
belong to the project in the URL (otherwise `404 asset_not_found`).

### `POST /api/v1/projects/{id}/render`

The body is exactly the `/v1/render` body above. One addition: an image layer may
name a project asset (`"asset_id": 12`) instead of embedding `"image"`. The
backend reads the file, base64-encodes it and sends it to the engine with the
`asset_id` removed; every other field (`fit`, `opacity`, `to_opacity`, `filter`,
`width`, ...) is forwarded untouched.

On success the response is `201` with the normal `AssetRead` shape for the new
PNG: `source` `generated`, `origin` `engine`, `parent_asset_id` set to the first
image layer's asset (or `null` for an inline-only render).

An SVG reference returns `422 asset_not_raster` before the engine is called; the
engine only decodes PNG, JPEG and WebP, and rasterising an SVG needs a new
dependency the slice does not add.

### `POST /api/v1/projects/{id}/palette`

```json
{"asset_id": 12, "count": 5}
```

`count` is 1–8 (default 5), matching the engine. The response is
`{"colors": ["#0b0d1a", ...]}`. The engine is not called for an SVG asset
(same `422 asset_not_raster`).

### Parented uploads and studio text output

`POST /api/v1/projects/{id}/assets` accepts two optional form fields beside
`file`: `origin` (`artist` default, `engine` allowed, `ai` refused) and
`parent_asset_id`. The parent must belong to the same project and the same owner
(`404 asset_not_found` otherwise), so a studio output hangs off the poster asset
it came from.

`.svg` is not a normal upload type and stays that way. Vector output is saved as
text instead: `POST /api/v1/projects/{id}/assets/text` with
`{"filename", "content", "parent_asset_id"}` returns a `text` asset
(`mime_type` `text/plain`, `origin` `engine`) and the same parent rules.

### Error mapping

| Situation | API response |
|---|---|
| Engine `{"error":{"code","message"}}` with 4xx | Same status, `{"detail": message, "code": lowercase(code)}` |
| Engine 5xx | `502 engine_error` |
| Engine unreachable or timed out | `503 engine_unavailable` |
| `asset_id` in another project / another owner | `404 asset_not_found` |
| `asset_id` not an image (audio/video) | `422 asset_not_image` |
| SVG reference | `422 asset_not_raster` |
