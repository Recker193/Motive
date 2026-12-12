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

## B. Datasets

| Name | Source | Licence / terms | What part is used | Personal data? (yes/no) | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|

## C. Third-party assets (images, audio, video, fonts, icons, models)

| Asset | Source | Licence | Attribution required? | Where used | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|

## D. AI tools used

| Tool | Version/model (if shown) | Account owner (team member) | Used for | Terms checked? (yes/no) |
|---|---|---|---|---|
| OpenCode (AI coding agent) | session model: big-pickle (provider opencode) | Team member account (local session) | AI-assisted Rust engine scaffold, endpoint stub, tests, and docs | To verify |

## E. AI-generated and AI-assisted parts

Use "AI-generated" when the output was used mostly as produced; "AI-assisted" when a person wrote or substantially reworked it with AI help.

| Part (file, module, asset, text) | Generated / Assisted | Tool | Human reviewer | Labelled in product/slides/video? | PR | Date/time |
|---|---|---|---|---|---|---|
| `engine/` (Cargo project, `src/lib.rs`, `src/main.rs`, `tests/http.rs`, `README.md`) initial stub | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-local-app (pending PR) | 2026-12-12 |
| `engine/` render compositing (image+shape), `docs/CONTRACT.md` engine section | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-local-app (pending PR) | 2026-12-12 |
| `engine/src/filter.rs`, `engine/src/palette.rs`, `/v1/filter` + `/v1/palette` routes, `tests/palette_filter.rs`, engine README section | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-palette-filter → feat/rust-local-app (pending PR) | 2026-12-12 |
| `engine/scripts/smoke.sh`, `engine/scripts/smoke.ps1`, `engine/examples/bench.rs`, and the "Smoke & bench" section of `engine/README.md` | AI-assisted | OpenCode (big-pickle) | Pending human review | N/A (code) | feat/rust-palette-filter (pending PR) | 2026-12-12 |

## F. Pre-event material (ideas, sketches, research, process documents)

Allowed as ideas, sketches and research (Fact, Art. 5.2). List what was used; do not include excluded paths.

| Item | Type | Created before event? | In delivery repository? (yes/no) | Notes |
|---|---|---|---|---|

## G. Disclosure text (draft for submission)

> Motive was built during HACKSTAGE 2026 by [team]. It uses the following libraries and open-source components: axum 0.8.9 (MIT), tokio 1.54.2 (MIT), serde 1.0.230 (MIT OR Apache-2.0), serde_json 1.0.157 (MIT OR Apache-2.0), image 0.25.10 (MIT OR Apache-2.0), base64 0.23.1 (MIT OR Apache-2.0), tower 0.5.3 (MIT, dev-only), http-body-util 0.1.5 (MIT, dev-only). Datasets: none. Third-party assets: none yet. AI tools: OpenCode (model big-pickle). AI-generated parts: none declared. AI-assisted parts: initial Rust engine stub (`engine/`), render compositing, filter/palette routes, and the smoke/bench scripts and docs. Pre-event ideas and research: to be completed.
