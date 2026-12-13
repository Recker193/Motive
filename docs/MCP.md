# MCP servers

Motive exposes its tools to coding agents (Claude Code and others) over the Model Context Protocol. The repository's
`.mcp.json` registers four servers; the first is the main one.

| Server | Command | What it is |
|---|---|---|
| `motive` | `engine/target/release/motive-mcp` | Rust engine tools below, plus the live Blender tools |
| `motive-fonts` | `python3 mcp/fonts_mcp.py` | Search and fetch open fonts (3 tools) |
| `motive-music` | `python3 mcp/music_mcp.py` | Compose patterns and themes (8 tools, see `docs/MUSIC_MCP.md`) |
| `blender` | `rust-blender-mcp` | Optional third-party Blender server (Apache-2.0), installed by you |

## Set up

```bash
cd engine && cargo build --release       # builds motive-mcp (rebuild after every pull: the binary is not in git)
claude mcp add motive -- "$PWD/target/release/motive-mcp"   # or just open the repo: .mcp.json is picked up
```

A stale release binary serves an old tool list, so after pulling run `cargo build --release` again. Quick check:

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | engine/target/release/motive-mcp
```

## Tools of `motive` (27)

| Tool | What it does |
|---|---|
| `render_poster` | Render a layered poster to PNG. |
| `export_svg` | Export the same layers as an editable SVG (vector rects and text). |
| `animate_poster` | Animate the layers into a looping GIF (max 720x720). |
| `batch_render` | Content automation: fill {{key}} placeholders in a template render request from each row (max 24) and render each to PNG. |
| `poster_variants` | Seeded poster variants: from one brief (title, subtitle?, details?, palette?, image?) and a seed, compose up to 12 different layouts (six archetypes, readable colour roles, fitted type, per-variant grade). |
| `check_poster` | QA a layer stack without a model: finds text cut off by the canvas, inside the safe margin, too small for a phone, low-contrast against what is behind it, or overlapping other text. |
| `resize_poster` | One design, many formats: re-fit a layer stack to square 1080x1080, story 1080x1920, landscape 1200x630 and a4 1240x1754 (or your own targets, max 8). |
| `kit_list` | List brand kits: the 7 built-in templates and saved ones (id, name, 3-6 colours with roles main/secondary/tertiary, accent, subaccent, background, ink, mood, style). |
| `kit_save` | Create or update a brand kit: a name and 3-6 #rrggbb colours, each with a role: 1-2 main, 2-4 secondary, 0-2 tertiary (roles are derived when omitted). |
| `kit_apply` | Recolour a poster document from a kit: page, text and plain shapes (images and gradients stay). |
| `preview_push` | Show a picture in the creative suite's Live previews tab (needs the engine server running on 127.0.0.1:$MOTIVE_ENGINE_PORT, default 8787). |
| `kit_preview` | Draw a brand board PNG for a kit: colour blocks sized by role with hex labels, a mock poster, accent and sub-accent chips, background, ink, mood and a type sample. |
| `kit_delete` | Delete a brand kit by id. |
| `palette_combine` | Build a 5-colour palette from one base colour: scheme monochrome, analogous, complementary, triadic or split. |
| `plugin_list` | List the plugins the operator registered (id, name, description). |
| `plugin_send` | Render a poster and deliver it to a registered plugin's webhook (JSON with the PNG in base64). |
| `blender_status` | Is the user's Blender running the Motive Bridge add-on? |
| `blender_spatial` | Understand the live Blender scene in space: real sizes and bounds, which objects touch, overlap or sit on top of others, floating and out-of-view objects (each with a fix), what the camera sees and where each object appears on screen (left/right/upper/lower). |
| `blender_place` | Compute WHERE to put something without guessing coordinates: on top of an object, next to it (+x/-x/+y/-y) with a gap, toward the camera, or on the ground. |
| `blender_frame` | Compute a camera position and rotation that frames objects (all solid objects by default) from an azimuth and elevation, with margin. |
| `blender_scene` | List the objects in the user's live Blender scene (name, type, transform, colour, and motive=true for objects Motive created). |
| `blender_ops` | Edit the live Blender scene as ONE undo step. |
| `blender_render` | Render the live Blender scene to a PNG (saved to the output folder and returned). |
| `blender_viewport` | Quick low-resolution capture of the Blender scene as PNG (fast preview). |
| `blender_snapshot` | Remember every object Motive created, so blender_restore can undo later AI edits. |
| `blender_restore` | Put the Motive-created objects back to the last blender_snapshot. |
| `extract_palette` | Dominant colours of an image as #rrggbb. |

Tools take the same JSON as the engine routes in `docs/CONTRACT.md` and `engine/README.md`; an `"image"` value of
`"file:/path/to.png"` is read from disk. Results are saved under `$MOTIVE_MCP_OUT` (default `./motive-out`, git-ignored) and stills also come back inline.

## Environment

| Variable | Used by | Meaning |
|---|---|---|
| `MOTIVE_MCP_OUT` | all | Where renders and previews are written |
| `MOTIVE_BLENDER_TOKEN`, `MOTIVE_BLENDER_PORT` | `blender_*` | Token from Blender's N-panel > Motive; port defaults to 8788. Never passed as a tool argument |
| `MOTIVE_ENGINE_PORT` | `preview_push` | Port of the running engine server (default 8787) |
| `MOTIVE_KITS`, `MOTIVE_PLUGINS` | kits, plugins | Paths of `kits.json` and `plugins.json` (both git-ignored) |

## Things to know

- **Two processes.** The MCP server runs the engine in-process. Anything that lives in the long-running engine server (live previews) is
  reached over loopback by `preview_push`; start the server with `cd engine && cargo run --release`.
- **Safety.** Network use is limited to `127.0.0.1`. The Blender tools only change objects Motive created (the bridge refuses the rest
  with 403) and every edit is one undo step; take a `blender_snapshot` first and use `blender_restore` to roll back.
- **Third-party Blender server.** `rust-blender-mcp` is not bundled. Install it yourself (`npm install -g @el4cteo/rust-blender-mcp`, then
  `rust-blender-mcp install` and `rust-blender-mcp doctor`). Keep its Python `exec` on the default `guarded` setting, or use `--read-only`.
  It is not affiliated with the Blender Foundation.
- **Typical loops.** Poster: `poster_variants` (with `kit`) -> `check_poster` -> `kit_apply` -> `resize_poster` -> `render_poster`.
  3D: `blender_spatial` -> `blender_place` / `blender_frame` -> `blender_ops` -> `blender_render`.
