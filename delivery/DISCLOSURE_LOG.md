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
| actions/checkout | v7.0.1 (pinned to commit `3d3c42e5aac5ba805825da76410c181273ba90b1`) | https://github.com/actions/checkout | MIT | **CI only:** checks out the repository in `.github/workflows/engine.yml`. Runs on the GitHub runner; not linked into, vendored in or shipped with the demo. | feat/engine-bridge (pending PR) | Middleware/engine lane (AI-assisted) | 2026-12-12 |
| dtolnay/rust-toolchain | v1 (pinned to commit `d915a31d3cb64096b97269d1c7dd6373c82e7d31`) | https://github.com/dtolnay/rust-toolchain | MIT | **CI only:** installs Rust stable with rustfmt and clippy on the runner. Not shipped. | feat/engine-bridge (pending PR) | Middleware/engine lane (AI-assisted) | 2026-12-12 |
| Swatinem/rust-cache | v2.9.3 (pinned to commit `d1527c8f67ef9af357290475d4af4b0fab8f12e0`) | https://github.com/Swatinem/rust-cache | **LGPL-3.0** | **CI only:** caches the cargo registry and `engine/target` between runs. Executed as a GitHub Action on the runner; not linked into, vendored in or distributed with the product. LGPL-3.0 noted here so the team can swap to the MIT `actions/cache` if the Captain prefers permissive-only tooling before submission. | feat/engine-bridge (pending PR) | Middleware/engine lane (AI-assisted) | 2026-12-12 |
| gif | 0.14.2 (via image feature `gif`) | https://crates.io/crates/gif/0.14.2 | MIT OR Apache-2.0 | GIF encoding for `/v1/animate` | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| color_quant | 1.1.0 (via image feature `gif`) | https://crates.io/crates/color_quant/1.1.0 | MIT | Palette quantisation for GIF frames | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| weezl | 0.1.12 (via image feature `gif`) | https://crates.io/crates/weezl/0.1.12 | MIT OR Apache-2.0 | LZW compression inside GIF | feat/rust-local-app | Claude Code (AI-assisted) | 2026-12-12 |
| anthropic (Python SDK) | 2.20.0 | https://pypi.org/project/anthropic/2.20.0/ | Apache-2.0 (PyPI metadata) | Backend `/generate/concept`: calls the Claude Messages API with the user's or the server's key | feat/studios | Claude Code (AI-assisted) | 2026-12-12 |

## B. Datasets

| Name | Source | Licence / terms | What part is used | Personal data? (yes/no) | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|

## C. Third-party assets (images, audio, video, fonts, icons, models)

| Asset | Source | Licence | Attribution required? | Where used | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|
| Bebas Neue Regular (`BebasNeue-Regular.ttf`, 61,400 bytes, sha256 `08e4623805102d819f58601e46e345648846075e363b2ceb23313c2d1c83ec73`) — Dharma Type / Ryoichi Tsunekawa | https://github.com/google/fonts/tree/main/ofl/bebasneue (`https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf`), upstream https://github.com/googlefonts/Bebas-Neue | SIL Open Font License 1.1 (`OFL.txt` stored beside the font, sha256 `72082f6cb4d04be2ecf7cc7d9e1e7d73787f0af8a5a278a47cade70c16b78341`, Copyright © 2010 Dharma Type) | No attribution required by the OFL; the copyright and licence notice is kept in `engine/assets/fonts/OFL.txt` and the font is not sold on its own | Text layers in `/v1/render` (embedded via `include_bytes!`) and the demo poster title | feat/rust-palette-filter (pending PR) | Rust engine lane (AI-assisted) | 2026-12-12 |

## D. AI tools used

| Tool | Version/model (if shown) | Account owner (team member) | Used for | Terms checked? (yes/no) |
|---|---|---|---|---|
| OpenCode (AI coding agent) | session model: big-pickle (provider opencode) | Team member account (local session) | AI-assisted Rust engine scaffold, endpoint stub, tests, and docs | To verify |
| Codebuff (AI coding agent) | DeepSeek V4.1 Flash | Team member account (local session) | AI-assisted text layers, alpha-blending fix, layer tests, demo fixture, benchmark record and contract/README updates | To verify |
| Claude Code (AI coding assistant) | Claude Opus 5.5 / Claude Sonnet 5.5 | PRSro (own account) | Project README and idea framing, agent prompts, branch integration/merges, end-to-end checks, engine shape opacity/fade | To verify |
| Claude API (runtime, in the product) | claude-opus-5-5 (configurable via MOTIVE_AI_MODEL) | The user's own key (browser Settings) or the deployer's `ANTHROPIC_API_KEY` | Writes the concept card (title, mood words, composition, colour direction) from the brief; output is labelled "AI" in the UI, and the offline concept is labelled when no key is set | To verify |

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
| `web/src/studios/Studios.tsx` (Design / Colour & Motion / Automation / AI & Agents studios), Workflow/Studios switch and AI concept in `web/src/App.tsx`, `web/src/lib/api.ts` additions and the upload auth-header fix, backend `app/routers/concept.py` + `tests/test_concept.py` | AI-assisted | Claude Code (Claude Opus 5.5) | Reviewed by PRSro (pending) | N/A (code) | feat/studios | 2026-12-12 |
| `blend_pixel` fix in `engine/src/lib.rs`: the `u16` channel arithmetic overflowed for any partially transparent source (antialiased text edges); now `u32`, with a 50 %-coverage unit test | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |
| New tests: five `text` unit tests (ink inside the declared box, exact glyph colour, determinism, y-is-top, off-canvas clipping), three text endpoint tests (glyph colour with no ink above `y`, deterministic bytes, 422 for empty/201-char text, size 7/513 and bad colour), the JPEG and WebP layer tests, the 5000x5000-header rejection test and the demo-fixture render test | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |
| `.github/workflows/engine.yml` — engine CI: path-filtered push/PR triggers, ubuntu + windows matrix, SHA-pinned checkout/toolchain/cache, fmt + clippy + test + smoke steps, read-only token | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (CI config) | feat/engine-bridge (pending PR) | 2026-12-12 |
| Backend engine bridge: `app/services/engine.py` (HTTP client and error mapping), `app/services/rendering.py` (asset resolution, SVG refusal), `app/schemas/render.py`, `POST /projects/{id}/render` and `/palette` in `app/routers/projects.py`, asset lineage columns, `tests/test_engine_bridge.py` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| Web studio extensions: poster quality pass (`fit: cover`, fade scrim, WCAG-contrast accent, theme tokens), motion stage from the active version, mock soundtrack player, motion/soundtrack lineage nodes and export in `web/src/App.tsx`, `lib/api.ts`, `lib/lineage.ts`, `index.css`, `components/ui.tsx` and `components/Brand.tsx` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| Studio-to-lineage bridge: version poster assets, parented uploads (`parent_asset_id`), SVG-as-text assets, per-studio Save to project, lineage children in the panel and `motive-lineage.json` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| Video app: timeline and titles track, canvas preview and playback, per-clip colour grade with copy-to-all, WebM export via `canvas.captureStream` + `MediaRecorder` with shelf publish/download, and the AI collaborator with schema, collaboration log and undo in `web/src/studios/video/` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| 3D app: Blender session binding over a local WebSocket bridge (session token, bind/ready/render protocol, render publish to the shared shelf) in `web/src/studios/scene/SceneStudio.tsx` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| 2D colour system and styles: palette extraction, background/ink/accent/surface roles, WCAG text-contrast checks with one-click fix, and five poster style presets with undo in `web/src/lib/colour.ts` and `web/src/studios/Studios.tsx` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| 2D typography and layout presets: four Bebas Neue type scales with width fitting and case control, four composition presets that move text and rules but not images or panels, each with undo in `web/src/lib/typography.ts` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| Video editor expansion: per-clip camera motion (zoom/pan), duplicate clips, and title size/colour/alignment/animation in `web/src/studios/video/model.ts`, `render.ts` and `VideoStudio.tsx` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |
| Video transitions: dip to black and directional left/right wipes alongside cut and crossfade, in `web/src/studios/video/model.ts`, `render.ts` and `VideoStudio.tsx`; contract documented in `docs/VIDEO_TRANSITIONS.md` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code/docs) | feat/engine-bridge | 2026-12-12 |
| Poster generation: selectable look, Bebas Neue type scale and composition layout applied to generated render requests, with the choice stored per version in `web/src/App.tsx` and `web/src/lib/lineage.ts` | AI-assisted | Codebuff (DeepSeek V4.1 Flash) | Pending human review | N/A (code) | feat/engine-bridge | 2026-12-12 |

## F. Pre-event material (ideas, sketches, research, process documents)

Allowed as ideas, sketches and research (Fact, Art. 5.2). List what was used; do not include excluded paths.

| Item | Type | Created before event? | In delivery repository? (yes/no) | Notes |
|---|---|---|---|---|

## G. Disclosure text (draft for submission)

> Motive was built during HACKSTAGE 2026 by [team]. It uses the following libraries and open-source components: axum 0.8.9 (MIT), tokio 1.54.2 (MIT), serde 1.0.230 (MIT OR Apache-2.0), serde_json 1.0.157 (MIT OR Apache-2.0), image 0.25.10 (MIT OR Apache-2.0), base64 0.23.1 (MIT OR Apache-2.0), tower 0.5.3 (MIT, dev-only), http-body-util 0.1.5 (MIT, dev-only), ab_glyph 0.2.33 (Apache-2.0) with ab_glyph_rasterizer 0.1.10 (Apache-2.0), owned_ttf_parser 0.25.3 (Apache-2.0) and ttf-parser 0.25.1 (MIT OR Apache-2.0). Datasets: none. Third-party assets: the Bebas Neue Regular typeface by Dharma Type / Ryoichi Tsunekawa, SIL Open Font License 1.1, taken from google/fonts (ofl/bebasneue); its copyright and licence notice ships in `engine/assets/fonts/OFL.txt`. AI tools: OpenCode (model big-pickle) and Codebuff (DeepSeek V4.1 Flash). CI uses the GitHub Actions `actions/checkout` v7.0.1 (MIT), `dtolnay/rust-toolchain` v1 (MIT) and `Swatinem/rust-cache` v2.9.3 (LGPL-3.0), all pinned to commit SHAs and used only on the CI runner, never shipped with the demo. AI-generated parts: none declared. AI-assisted parts: initial Rust engine stub (`engine/`), render compositing, filter/palette routes, text layers (`engine/src/text.rs`), the alpha-blending fix, the tests, the demo fixture, the smoke/bench scripts, the benchmarks record and the docs; the Python backend's engine bridge (render/palette routes and lineage); and the web studio's motion, soundtrack and lineage-export steps. Pre-event ideas and research: to be completed.
