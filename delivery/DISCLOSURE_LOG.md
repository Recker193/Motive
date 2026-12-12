# Disclosure Log — Motive

Version 7.0 template. Keep current as work happens (skill `disclosure-logging`). The final project description must disclose libraries, open-source components, datasets, AI tools, and which parts were AI-generated or AI-assisted (Fact, Art. 5.2, per summary; verify against the Romanian text).

Rules: one row per item; add the row in the same PR that introduces the item; "Unknown" licence means the item is not used until resolved; no secrets, credentials or private-path content in this file.

## A. Libraries and open-source components

| Name | Version | Source (registry/URL) | Licence | How used | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|
| axum | 0.8.9 | https://crates.io/crates/axum/0.8.9 | MIT | HTTP server/routing for engine `/health` and `/v1/render` | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| tokio | 1.54.2 | https://crates.io/crates/tokio/1.54.2 | MIT | Async runtime for engine server | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| serde | 1.0.230 | https://crates.io/crates/serde/1.0.230 | MIT OR Apache-2.0 | Request/response serialization structs | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| serde_json | 1.0.157 | https://crates.io/crates/serde_json/1.0.157 | MIT OR Apache-2.0 | JSON parsing/encoding and error payloads | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| image | 0.25.10 | https://crates.io/crates/image/0.25.10 | MIT OR Apache-2.0 | PNG render/encode for stub `/v1/render` (png/jpeg/webp decode features only) | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| base64 | 0.23.1 | https://crates.io/crates/base64/0.23.1 | MIT OR Apache-2.0 | Base64 encoding of rendered PNG in JSON response | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| tower | 0.5.3 (dev-dependency) | https://crates.io/crates/tower/0.5.3 | MIT | Test-only `ServiceExt::oneshot` for in-process router tests (no real port) | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| http-body-util | 0.1.5 (dev-dependency) | https://crates.io/crates/http-body-util/0.1.5 | MIT | Test-only response body collection in integration tests | feat/rust-local-app (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| ab_glyph | 0.2.33 | https://crates.io/crates/ab_glyph/0.2.33 | Apache-2.0 | Loads the embedded font, lays out glyphs and rasterises text layers in `/v1/render` (no imageproc/rusttype) | feat/rust-palette-filter (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| ab_glyph_rasterizer | 0.1.10 (transitive of ab_glyph) | https://crates.io/crates/ab_glyph_rasterizer/0.1.10 | Apache-2.0 | Antialiased glyph rasterisation, pulled in by ab_glyph | feat/rust-palette-filter (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| owned_ttf_parser | 0.25.3 (transitive of ab_glyph) | https://crates.io/crates/owned_ttf_parser/0.25.3 | Apache-2.0 | Owned TrueType face wrapper used by ab_glyph | feat/rust-palette-filter (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| ttf-parser | 0.25.1 (transitive of ab_glyph) | https://crates.io/crates/ttf-parser/0.25.1 | MIT OR Apache-2.0 | TrueType table parsing used by owned_ttf_parser | feat/rust-palette-filter (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| gif | 0.14.2 (via image feature `gif`) | https://crates.io/crates/gif/0.14.2 | MIT OR Apache-2.0 | GIF encoding for `/v1/animate` | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| color_quant | 1.1.0 (via image feature `gif`) | https://crates.io/crates/color_quant/1.1.0 | MIT | Palette quantisation for GIF frames | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| weezl | 0.1.12 (via image feature `gif`) | https://crates.io/crates/weezl/0.1.12 | MIT OR Apache-2.0 | LZW compression inside GIF | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| anthropic (Python SDK) | >=2.0,<3.0 | https://pypi.org/project/anthropic/ | MIT | Calls the Claude API for quick chat and the assignment maker in `Hackstage backend Freebuff/backend/app/services/chat.py` | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| anthropic (Python SDK) | 2.20.0 | https://pypi.org/project/anthropic/2.20.0/ | Apache-2.0 (PyPI metadata) | Backend `/generate/concept`: calls the Claude Messages API with the user's or the server's key | feat/studios | Claude Code (AI-assisted) | 2026-12-12 |
| fastapi | 0.115.6 | https://pypi.org/project/fastapi/0.115.6/ | MIT | HTTP service for the image doctor (`image-ml/app.py`, 127.0.0.1:8790) | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| uvicorn | 0.34.0 | https://pypi.org/project/uvicorn/0.34.0/ | BSD-3-Clause | ASGI server for the image doctor | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| python-multipart | 0.0.20 | https://pypi.org/project/python-multipart/0.0.20/ | Apache-2.0 | Multipart form parsing for image uploads | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| pillow | 11.1.0 | https://pypi.org/project/pillow/11.1.0/ | HPND (Historical Permission Notice and Disclaimer) | Header check, decode, resize and PNG encoding (classic baseline too) | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| numpy | 2.2.1 | https://pypi.org/project/numpy/2.2.1/ | BSD-3-Clause | Pixel arrays, tiling and blending | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| opencv-python-headless | 4.10.0.84 | https://pypi.org/project/opencv-python-headless/4.10.0.84/ | Apache-2.0 (OpenCV); python packaging MIT | Classic brighten/denoise filters and the `cv2.dnn` fallback when onnxruntime cannot load a model | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| onnxruntime | 1.20.1 | https://pypi.org/project/onnxruntime/1.20.1/ | MIT | CPU inference for the trained detector and the pretrained editor models | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| pytest | 8.3.4 | https://pypi.org/project/pytest/8.3.4/ | MIT | Tests (fake models, no network) | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| httpx | 0.28.1 | https://pypi.org/project/httpx/0.28.1/ | BSD-3-Clause | Test client transport for the API tests | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |

## B. Datasets

| Name | Source | Licence / terms | What part is used | Personal data? (yes/no) | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|

## C. Third-party assets (images, audio, video, fonts, icons, models)

| Asset | Source | Licence | Attribution required? | Where used | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|
| Bebas Neue Regular (`BebasNeue-Regular.ttf`, 61,400 bytes, sha256 `08e4623805102d819f58601e46e345648846075e363b2ceb23313c2d1c83ec73`) — Dharma Type / Ryoichi Tsunekawa | https://github.com/google/fonts/tree/main/ofl/bebasneue (`https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf`), upstream https://github.com/googlefonts/Bebas-Neue | SIL Open Font License 1.1 (`OFL.txt` stored beside the font, sha256 `72082f6cb4d04be2ecf7cc7d9e1e7d73787f0af8a5a278a47cade70c16b78341`, Copyright © 2010 Dharma Type) | No attribution required by the OFL; the copyright and licence notice is kept in `engine/assets/fonts/OFL.txt` and the font is not sold on its own | Text layers in `/v1/render` (embedded via `include_bytes!`) and the demo poster title | feat/rust-palette-filter (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |
| Bebas Neue Regular, second copy (same file, same sha256 `08e46238…`) with `OFL.txt` | — | `web/src/assets/fonts/` | SIL OFL 1.1 | Loaded in the browser so the 2D canvas overlay (selection, handles, in-place text editing) matches the engine's text | feat/suite | Claude Code (AI-assisted) | 2026-12-12 |
| NAFNet deblurring ONNX (`deblurring_nafnet_2025may.onnx`, about 88 MB, not committed) — megvii-research/NAFNet | https://huggingface.co/opencv/deblurring_nafnet (file `deblurring_nafnet_2025may.onnx`); upstream https://github.com/megvii-research/NAFNet | MIT | No (MIT notice kept with the downloaded file's source page) | `deblur` operation in `image-ml/editors.py` | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |
| Swin2SR lightweight x2 ONNX (`swin2sr_lightweight_x2_64.onnx`, about 8 MB, converted, not committed) | https://huggingface.co/Xenova/swin2SR-lightweight-x2-64 (file `onnx/model.onnx`); original model https://huggingface.co/caidas/swin2SR-lightweight-x2-64 | Apache-2.0 (original model); Xenova repository has no separate licence file | No | `upscale` operation in `image-ml/editors.py` | feat/image-ml | Image/ML lane (AI-assisted) | 2026-12-12 |

## D. AI tools used

| Tool | Version/model (if shown) | Account owner (team member) | Used for | Terms checked? (yes/no) |
|---|---|---|---|---|
| OpenCode (AI coding agent) | session model: big-pickle (provider opencode) | Team member account (local session) | AI-assisted Rust engine scaffold, endpoint stub, tests, and docs | To verify |
| Codebuff (AI coding agent) | DeepSeek V4.1 Flash | Team member account (local session) | AI-assisted text layers, alpha-blending fix, layer tests, demo fixture, benchmark record and contract/README updates | To verify |
| Claude Code (AI coding assistant) | Claude Opus 5.5 / Claude Sonnet 5.5 | PRSro (own account) | Project README and idea framing, agent prompts, branch integration/merges, end-to-end checks, engine shape opacity/fade | To verify |
| Claude API (runtime feature, not a coding tool) | claude-opus-5-5 (configurable `CHAT_MODEL`) | Team member API key in `backend/.env` (never committed) | Quick chat and assignment maker: sends the user's chat text, project file names/tags and task titles to Anthropic when the feature is used; off without a key | To verify |

## E. AI-generated and AI-assisted parts

Use "AI-generated" when the output was used mostly as produced; "AI-assisted" when a person wrote or substantially reworked it with AI help.

| Part (file, module, asset, text) | Generated / Assisted | Tool | Human reviewer | Labelled in product/slides/video? | PR | Date/time |
|---|---|---|---|---|---|---|
| `engine/` (Cargo project, `src/lib.rs`, `src/main.rs`, `tests/http.rs`, `README.md`) initial stub | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-local-app (pending PR) | 2026-12-12 |
| `engine/` render compositing (image+shape), `docs/CONTRACT.md` engine section | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-local-app (pending PR) | 2026-12-12 |
| `engine/src/filter.rs`, `engine/src/palette.rs`, `/v1/filter` + `/v1/palette` routes, `tests/palette_filter.rs`, engine README section | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-palette-filter → feat/rust-local-app (pending PR) | 2026-12-12 |
| `engine/scripts/smoke.sh`, `engine/scripts/smoke.ps1`, `engine/examples/bench.rs`, and the "Smoke & bench" section of `engine/README.md` | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |
| `engine/src/text.rs` (text layout, kerning, rasterisation and blending onto the canvas) plus the `Layer::Text` arm and validation in `engine/src/lib.rs` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |
| `engine/src/lib.rs` shape `opacity`/`to_opacity` (translucent rect, vertical fade scrim), 3 tests, docs | AI-assisted | Claude Code (Claude Opus 5.5) | Reviewed by PRSro (pending) | N/A (code) | feat/rust-local-app | 2026-12-12 |
| `engine/src/lib.rs` image layer `fit: cover` (aspect-safe centre crop), 3 tests, docs | AI-assisted | Claude Code (Claude Opus 5.5) | Reviewed by PRSro (pending) | N/A (code) | feat/rust-local-app | 2026-12-12 |
| `engine/src/animate.rs` motion stage `/v1/animate` (GIF), image `zoom`, `compose()` refactor, `tests/animate.rs`, `fixtures/demo_animate.json`, smoke checks, smoke.ps1 `Test-Path` fix, docs | AI-assisted | Claude Code (Claude Opus 5.5) | Reviewed by PRSro (pending) | N/A (code) | feat/rust-local-app | 2026-12-12 |
| `engine/src/grade.rs` colour grade, `engine/src/svg.rs` SVG export (outlined text in `text.rs`), `engine/src/batch.rs` template batch, `engine::call` dispatcher, `engine/src/bin/motive-mcp.rs` MCP stdio server, `.mcp.json`, `tests/studios.rs`, docs | AI-assisted | Claude Code (Claude Opus 5.5) | Reviewed by PRSro (pending) | N/A (code) | feat/rust-local-app | 2026-12-12 |
| `blend_pixel` fix in `engine/src/lib.rs`: the `u16` channel arithmetic overflowed for any partially transparent source (antialiased text edges); now `u32`, with a 50 %-coverage unit test | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |
| New tests: five `text` unit tests (ink inside the declared box, exact glyph colour, determinism, y-is-top, off-canvas clipping), three text endpoint tests (glyph colour with no ink above `y`, deterministic bytes, 422 for empty/201-char text, size 7/513 and bad colour), the JPEG and WebP layer tests, the 5000x5000-header rejection test and the demo-fixture render test | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |
| `engine/src/variants.rs` seeded poster variants `/v1/variants` (six layout archetypes, palette roles with WCAG contrast, fitted type, splitmix64 PRNG), layer `rotation` and `ellipse` shape in `engine/src/lib.rs` and `svg.rs`, MCP tool `poster_variants`, 8 tests, docs | AI-assisted | Claude Code (Claude Opus 5.5 / Sonnet 5.5) | Pending human review (PRSro) | N/A (code) | feat/rust-local-app | 2026-12-12 |
| `engine/src/blender.rs` and the `blender_*` tools in `engine/src/bin/motive-mcp.rs`: loopback-only HTTP client (std only, no new dependency) for the Motive Bridge add-on, fixed operations, token from `MOTIVE_BLENDER_TOKEN`, 3 tests with a fake bridge | AI-assisted | Claude Code (Claude Sonnet 5.5) | Pending human review (PRSro) | N/A (code) | feat/rust-local-app | 2026-12-12 |
| Plugins/webhooks, poster check, size pack, brand/template kits, animation templates (`engine/src/plugins.rs`, `check.rs`, `resize.rs`, `kits.rs`, `animate.rs`) | AI-assisted | Claude Code | Pending human review | N/A (code) | feat/rust-local-app | 2026-12-12 |
| i18n and web kit/plugin UI (`web/src/lib/i18n.ts`, `web/src/App.tsx`); Romanian, French, German, Spanish, Italian strings are machine-written and need a native check | AI-assisted | Claude Code | Pending human review | N/A (code) | feat/rust-local-app | 2026-12-12 |
| Backend file organiser, tasks/reminders, quick chat and assignment maker (`app/routers/organise.py`, `chat.py`, `app/services/organise.py`, `chat.py`) | AI-assisted | Claude Code | Pending human review | N/A (code) | feat/rust-local-app | 2026-12-12 |

## F. Pre-event material (ideas, sketches, research, process documents)

Allowed as ideas, sketches and research (Fact, Art. 5.2). List what was used; do not include excluded paths.

| Item | Type | Created before event? | In delivery repository? (yes/no) | Notes |
|---|---|---|---|---|

## G. Disclosure text (draft for submission)

> Motive was built during HACKSTAGE 2026 by [team]. It uses the following libraries and open-source components: axum 0.8.9 (MIT), tokio 1.54.2 (MIT), serde 1.0.230 (MIT OR Apache-2.0), serde_json 1.0.157 (MIT OR Apache-2.0), image 0.25.10 (MIT OR Apache-2.0), base64 0.23.1 (MIT OR Apache-2.0), tower 0.5.3 (MIT, dev-only), http-body-util 0.1.5 (MIT, dev-only), ab_glyph 0.2.33 (Apache-2.0) with ab_glyph_rasterizer 0.1.10 (Apache-2.0), owned_ttf_parser 0.25.3 (Apache-2.0) and ttf-parser 0.25.1 (MIT OR Apache-2.0). Datasets: none. Third-party assets: the Bebas Neue Regular typeface by Dharma Type / Ryoichi Tsunekawa, SIL Open Font License 1.1, taken from google/fonts (ofl/bebasneue); its copyright and licence notice ships in `engine/assets/fonts/OFL.txt`. AI tools: OpenCode (model big-pickle) and Codebuff (DeepSeek V4.1 Flash). AI-generated parts: none declared. AI-assisted parts: initial Rust engine stub (`engine/`), render compositing, filter/palette routes, text layers (`engine/src/text.rs`), the alpha-blending fix, the tests, the demo fixture, the smoke/bench scripts, the benchmarks record and the docs. Pre-event ideas and research: to be completed.
> Motive was built during HACKSTAGE 2026 by [team]. It uses the following libraries and open-source components: axum 0.8.9 (MIT), tokio 1.54.2 (MIT), serde 1.0.230 (MIT OR Apache-2.0), serde_json 1.0.157 (MIT OR Apache-2.0), image 0.25.10 (MIT OR Apache-2.0), base64 0.23.1 (MIT OR Apache-2.0), tower 0.5.3 (MIT, dev-only), http-body-util 0.1.5 (MIT, dev-only), ab_glyph 0.2.33 (Apache-2.0) with ab_glyph_rasterizer 0.1.10 (Apache-2.0), owned_ttf_parser 0.25.3 (Apache-2.0) and ttf-parser 0.25.1 (MIT OR Apache-2.0). Datasets: none. Third-party assets: the Bebas Neue Regular typeface by Dharma Type / Ryoichi Tsunekawa, SIL Open Font License 1.1, taken from google/fonts (ofl/bebasneue); its copyright and licence notice ships in `engine/assets/fonts/OFL.txt`. AI tools: OpenCode (model big-pickle) and Codebuff (DeepSeek V4.1 Flash). CI uses the GitHub Actions `actions/checkout` v7.0.1 (MIT), `dtolnay/rust-toolchain` v1 (MIT) and `Swatinem/rust-cache` v2.9.3 (LGPL-3.0), all pinned to commit SHAs and used only on the CI runner, never shipped with the demo. AI-generated parts: none declared. AI-assisted parts: initial Rust engine stub (`engine/`), render compositing, filter/palette routes, text layers (`engine/src/text.rs`), the alpha-blending fix, the tests, the demo fixture, the smoke/bench scripts, the benchmarks record and the docs; the Python backend's engine bridge (render/palette routes and lineage); and the web studio's motion, soundtrack and lineage-export steps. Pre-event ideas and research: to be completed.
| `image-ml/` module (FastAPI service, validation, tiled inference, downloader, demo page, tests) | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/image-ml | 2026-12-12 |
