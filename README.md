# Motive

**Motive** is a creative suite where an artist and an AI make work together: separate 2D, 3D and video apps (in the spirit of Inkscape, Blender and DaVinci Resolve) in one window, with an AI collaborator inside each app and a shared, traceable shelf between them. It is a prototype created during **HACKSTAGE 2026** (12–13 Dec 2026, Bucharest).

> **Status: alpha stage.** Problems found while testing the demo have been fixed, but the project is still early: expect bugs and unfinished parts. This README describes the intended end-of-hackathon state and the plan to get there.

---

## Table of contents

- [Vision](#vision)
- [End-of-hackathon outcome](#end-of-hackathon-outcome)
- [Demo story (vertical slice)](#demo-story-vertical-slice)
- [Product capabilities](#product-capabilities)
- [System architecture](#system-architecture)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Lane ownership & branch model](#lane-ownership--branch-model)
- [Local development](#local-development)
- [Rust local engine service](#rust-local-engine-service)
- [API contract (slice)](#api-contract-slice)
- [Quality, testing, and demo guardrails](#quality-testing-and-demo-guardrails)
- [Security & privacy](#security--privacy)
- [Disclosure & compliance](#disclosure--compliance)
- [Milestones (hackathon timeline)](#milestones-hackathon-timeline)
- [Team roles](#team-roles)
- [Documentation index](#documentation-index)
- [License / third-party notice](#license--third-party-notice)

---

## Vision

Motive is a **creative suite where the artist and AI work on the same piece together**. Instead of typing a prompt and receiving a finished image, the artist works in real editors and the AI works in them too, as a collaborator:

| App | Feels like | What the artist does | What the AI does |
|---|---|---|---|
| **2D** | Inkscape | Layers, text, shapes, images; drag, align, export PNG/SVG | Edits the same layer document on request ("add a frame", "tidy to a grid"), as one undoable step |
| **3D** | Blender | Primitives, transforms, materials, lights, camera; render to the shelf | Builds or rearranges the scene from an instruction |
| **Video** | DaVinci Resolve | Timeline of clips from the other apps, cuts, transitions, colour page, export | Proposes cuts, pacing, titles and grades on the same timeline |
| **Promo** | a content dashboard | Picks a brief and a reference | Writes posts from a reference prompt (with the artist's API key); the engine renders them in batch, or as seeded poster variants |
| **Publish** | a social scheduler | Links the socials, picks finished work, reviews and posts | Labels AI-made work automatically; never posts without the artist's confirmation |

The apps are separate tabs in one application, and they share one **shelf**: anything published from one app (a 2D design, a 3D render, a motion GIF) can be used in another. Every item records **who made it** (`artist`, `ai` or `engine`) and **what it came from**. That is the project's lineage, so the final piece can always be traced back through every hand-off.

Principles:
- **Collaboration, not generation:** the AI edits the artist's document, never replaces it. Every AI step is labelled, logged and undoable.
- **The artist stays in control:** the collaboration log shows who changed what; the artist can undo or keep editing at any point.
- **Local-first performance:** pixels are rendered by a local Rust engine, not a remote service.
- **Your key, your AI:** the AI runs on the artist's own Anthropic key (stored in their browser) or the deployer's server key; without one, every app still works by hand.
- **Agents welcome:** the engine is also an MCP server, so coding agents can drive the same tools.
- **Transparent disclosure** of AI-assisted and third-party components.

## End-of-hackathon outcome

By the end of HACKSTAGE 2026, the project will deliver:

1. **A runnable suite** on the demo machine: 2D, 3D, Video, Promo, Publish and Settings apps in one window, sharing a shelf.
2. **An AI collaborator in each app** that edits that app's own document through one backend route (`/api/v1/ai/assist`).
3. **A Python FastAPI backend** (small scale) for accounts, projects, assets and the AI step. A Go modular monolith is the bigger-scale path after the event.
4. **A Rust creative engine** on `127.0.0.1:8787`: compositing, text, palette, filters, colour grade, SVG export, motion (GIF), batch templating, and an MCP server for agents.
5. **A stable contract** between UI ↔ backend ↔ engine (documented, versioned in-repo).
6. **A fallback demo path** (recorded video + reproducible local run) in case of live-demo failure.
7. **Complete event disclosure** (libraries, assets, AI tools, AI-generated/assisted parts).
8. **Submission-ready materials**: repository, run instructions, presentation, demo video and disclosure text.

### Definition of done (hackathon)

- [ ] The demo story below runs end to end on a clean demo setup.
- [ ] `main` contains the demoable suite (merged via reviewed PRs).
- [ ] Engine, backend and web checks pass (tests, lint, build).
- [ ] Each app can publish to the shelf, and the shelf shows origin and parent.
- [ ] Every AI edit is labelled in the UI, logged, undoable, and listed in the disclosure log.
- [ ] No secrets, no excluded/pre-event material, no undisclosed dependencies.
- [ ] Fallback video recorded and accessible on two devices.
- [ ] Disclosure log and submission checklist completed.

## Demo story (vertical slice)

**Story: "An artist and an AI make a launch campaign together."** In under four minutes the jury sees one piece move through three editors and a promo layer, with the human and the AI both visibly at work, and every hand-off remembered.

| Step | Artist | AI collaborator | Visible result |
|---|---|---|---|
| 1. 2D | Lays out a poster: title, accent bar, a photo | "Make it feel like a velvet jazz-club poster" edits the same layers; the artist undoes one change and keeps the rest | Live render from the Rust engine, collaboration log (artist / AI), SVG export, published to the shelf |
| 2. 3D | Adds a stage and two pillars, moves the camera | "Warm light from the left, low-poly" adjusts the scene | A 3D render published to the shelf, parented to nothing (new branch of the work) |
| 3. Video | Drops the poster and the 3D render on the timeline, sets a crossfade, grades the clips | Suggests pacing and a title card | An exported clip on the shelf, parented to the first clip |
| 4. Promo | Writes one reference prompt for the campaign | Writes N post titles and captions | N posts rendered in one batch by the engine |
| 5. Lineage | Opens the shelf | — | Every item shows who made it and what it came from |

**What the jury should remember:** the AI did not replace the artist; it worked inside the artist's tools, on the artist's documents, and every step is visible and reversible.

**Status (12 Dec, 15:00):** 2D (with AI collaborator, log, undo, publish), Promo (brief → concept → poster → motion → soundtrack, batch posts) and Settings (API key, MCP) are built and tested. 3D and Video are being built in their own branches; until Video lands, its tab shows the working colour grade and motion timeline.

## Product capabilities

### Core (must ship in the slice)

- **Separate apps in one window:** 2D, 3D, Video, Promo, Publish and Settings in the app bar (Alt+1 to Alt+6).
- **Publish:** link Mastodon and Bluesky and post directly (token or app password; stored only in this browser; every post is reviewed and confirmed; alt text per image; AI-made images add a disclosure line). X, Instagram, TikTok, LinkedIn, Facebook, Threads, YouTube and Pinterest are *assisted*: Motive copies the caption, saves the images and opens their composer, because those platforms only allow direct posting through an approved developer app.
- **AI collaborator per app:** instruction → Claude edits the app's document → validated → applied as one undoable step, logged as "AI".
- **Shared shelf with lineage:** published items carry `origin` (`artist`, `ai`, `engine`) and `parentId`.
- **2D editor:** image/shape/text layers, drag to move, properties panel, canvas presets (post, story, square, banner), PNG and SVG export.
- **Rust creative engine:** compositing, text (Bebas Neue, OFL), palette, filters, colour grade, SVG, motion GIF, batch templating.
- **Promo layer:** brief → AI concept (or a labelled offline concept) → poster → motion → soundtrack; CSV/AI-driven batch posts.
- **Bring your own key:** the Anthropic key is entered in Settings, kept in the browser, sent per request, never stored or logged by the backend.
- **MCP server for agents:** `motive-mcp` exposes render, SVG export, animate, batch and palette tools.
- **Health and status visibility:** health checks for the backend and engine.

### Added on day two (see `docs/FEATURES.md` for routes and tools)

- **Poster check and size pack:** find unreadable or cut-off text, and re-fit one design to square, story, landscape and A4 (2D > Check & Ship).
- **Brand kits:** 3-6 colours with roles (1-2 main, 2-4 secondary, 0-2 tertiary), accent, sub-accent, page and text colours, mood and style; seven templates, a live-preview editor, recolour-a-poster, and kit-aware variants.
- **Integrations:** plugin registry with outbound webhooks, live previews pushed from Krita, Inkscape, DaVinci Resolve or any app (`bridges/`), and an optional third-party Blender MCP server.
- **3D spatial understanding for the AI:** sizes, contacts, placement and camera framing computed from the live Blender scene.
- **Files and tasks:** tags, folders, search, auto-organise, tasks with reminders, quick drop, and a quick chat that works in every window (needs an Anthropic key).
- **Tools archive and subscription:** a catalogue of open-source and paid creative tools with Pro entries locked behind a demo subscription.
- **Deployment files:** Fly.io (backend, engine) and Vercel (web), see `deploy/README.md`.

### Supporting (should ship if time allows)

- Shelf persisted to the backend project (today it lives in the browser session).
- Click-to-select and resize handles on the 2D canvas; ellipses and paths in the engine.
- Audio track on the video timeline from the soundtrack generator.
- Tauri desktop packaging for the demo machine.

### Explicitly out of scope (hackathon)

- Real-time multi-user collaboration, teams and permissions.
- Real payments (the subscription is a demo checkout) and a marketplace.
- A third-party plugin marketplace (the plugin registry is operator-configured webhooks).
- Multiple AI providers live at once (one provider, Claude, is wired; the route is provider-agnostic).
- PostgreSQL, Redis and S3 (SQLite and local files for the slice).
- Unvetted dependencies, datasets, models or assets.
- Any pre-event code or material.

## System architecture

Motive uses a **lane-based modular architecture**: three components, one contract, one local machine.

```text
+----------------------------------+   HTTP/JSON via Vite proxy   +--------------------------------+
|  Web suite  (web/)               | ---------------------------> |  Backend  (Python FastAPI)     |
|  React 19 + TS + Tailwind 4      |   /api/v1/...  -> :8000      |  127.0.0.1:8000                |
|  lateral app bar:                |                              |  - auth, projects, assets      |
|   2D | 3D | Video | Promo | Set. |                              |  - /ai/assist  (Claude edits   |
|  shared shelf (origin + parent)  |                              |    any app's document)         |
|  AI collaborator in every app    |                              |  - /generate/concept, mocks    |
+----------------+-----------------+                              |  - /projects/{id}/render       |
                 |  /engine/v1/... -> :8787                       +---------------+----------------+
                 v                                                                |
+----------------------------------+  <-----------------------------------------+
|  Rust Creative Engine (engine/)  |        (backend render/palette bridge)
|  127.0.0.1:8787, stateless       |
|  render, svg, animate, batch,    |  <----  motive-mcp (stdio MCP server, same code)
|  palette, filter, grade          |          for Claude Code / other agents
+----------------------------------+
```

### Why each piece exists

| Component | Owns | Does not own |
|---|---|---|
| Web suite | The apps, editing, the shelf, applying/undoing AI edits | Storage, pixel processing |
| Backend | Accounts, projects, assets, the AI step (key handling, per-app guides) | Pixel processing |
| Rust engine | CPU-heavy image work: compositing, text, palette, filters, grade, SVG, GIF, batch | State, storage, network beyond localhost |

### Scale path: Python now, Go when it grows

| Stage | Backend | Data | Files |
|---|---|---|---|
| **Hackathon / small scale** (now) | **Python FastAPI** (`Hackstage backend Freebuff/backend/`): fastest to build, tested | SQLite | Local `storage/` |
| **Bigger scale** (post-event) | **Go modular monolith** (`arhitect design/`: projects, job queue with workers and timeouts, HTTP API on `:8080`): concurrency, a single binary, predictable memory under load | PostgreSQL (the models already use standard SQLAlchemy types) | S3-compatible (the `StorageService` interface is ready for it) |

The UI and engine contracts stay the same across the switch: the UI talks to `/api/v1`, and every backend talks to the engine over HTTP. Rust stays the engine at every scale.

### Design principles

- **Shared documents:** each app keeps its work as plain JSON that both the artist's UI and the AI edit. The AI never gets a private copy.
- **Lineage is the core data model:** every shared item has an origin and a parent.
- **Contract-first boundaries:** `web/src/suite/types.ts` for apps, `docs/CONTRACT.md` for the engine.
- **The engine is stateless:** inputs in, PNG/SVG/GIF/JSON out; easy to test, safe to restart.
- **Images never go to the AI:** embedded images are swapped for `@asset:N` tokens before a document is sent, and restored after.
- **Measure before optimizing:** Rust does the pixel work because it is measurably hot (see `engine/BENCHMARKS.md`).
- **Fallback-ready:** without an AI key every app works by hand; if the engine is down, the UI says so.

## Tech stack

| Layer | Technology | Role in Motive | Status |
|---|---|---|---|
| Web suite | React 19 + TypeScript 5.9 + Vite 8 + Tailwind CSS 4 | App bar, 2D/Video/Promo/Settings apps, shelf, AI collaborator | Built (3D and Video in progress) |
| 3D | three.js (planned, MIT) | 3D app viewport | In progress |
| Tooling | Bun (package manager) with Node/npm fallback | Dev server, build, lint | In use |
| Backend (small scale) | Python 3.11+, FastAPI, SQLAlchemy, Pydantic v2, `anthropic` SDK | Auth, projects, assets, AI step | Built + tested |
| Backend (bigger scale) | Go (stdlib `net/http`, `log/slog`), modular monolith | Projects, job queue and workers | Skeleton (post-event) |
| Engine | Rust: axum 0.8, tokio, image 0.25 (+gif), ab_glyph + Bebas Neue (OFL) | Compositing, text, palette, filters, grade, SVG, GIF, batch, MCP | Built + tested |
| AI | Claude (`claude-opus-5-5`, configurable via `MOTIVE_AI_MODEL`) | AI collaborator and concept step | Built; needs a key |
| Storage | SQLite + local files → PostgreSQL + S3 at scale | Projects, assets | SQLite in use |

> Exact dependency versions live in `engine/Cargo.lock`, `web/bun.lock` and `requirements.txt`. Every library, font and AI tool goes in `delivery/DISCLOSURE_LOG.md`.

**UI theme:** rustic tangerine `#E07A1F`, wood brown `#6B4226` and velvet red `#7A1F2B` on dark wood `#2B1A12`, with cream `#F3E6D3` text. Never put tangerine text on wood brown (contrast 2.9).

## Repository layout

```text
.
├── README.md                          # This file
├── docs/
│   ├── CONTRACT.md                    # UI ↔ backend ↔ engine contract
│   ├── FEATURES.md  MCP.md  RUNBOOK.md  # feature map, agent tools, run/test/demo
│   └── TERMS.md  PRIVACY.md  COOKIES.md
├── bridges/                           # Preview scripts for Krita, Inkscape, Resolve (push to the suite)
├── blender/                           # Motive Bridge add-on for live Blender control
├── deploy/  fly.*.toml                # Dockerfiles and Fly.io configs (web/vercel.json for Vercel)
├── mcp/  .mcp.json                    # Font and music MCP servers; MCP registry for agents
├── web/                               # Frontend lane (React/TS, Vite, Tailwind)
│   └── src/
│       ├── suite/                     # App contract (types.ts), shelf, AI collaborator
│       └── studios/                   # Studios.tsx (2D, colour & motion, automation, settings),
│                                      #   scene/ (3D app), video/ (video app)
├── Hackstage backend Freebuff/
│   └── backend/                       # Backend lane, small scale (Python FastAPI)
├── arhitect design/                   # Backend lane, bigger scale (Go skeleton, post-event)
├── engine/                            # Engine lane (Rust creative engine)
│   ├── src/  tests/  examples/bench.rs  # src/bin/motive-mcp.rs = MCP server
│   ├── fixtures/demo_render.json      # The demo poster request
│   ├── scripts/smoke.sh / smoke.ps1   # End-to-end engine smoke test
│   └── BENCHMARKS.md
└── delivery/
    └── DISCLOSURE_LOG.md
```

The starter kit, pre-event idea documents and agent prompts are kept **outside** this repository (IP separation rule 5). They are disclosed as pre-event process/research material.

> The backend folder names contain spaces. Quote them in shells (`cd "Hackstage backend Freebuff/backend"`). A rename to `server/` and `server-go/` is planned after the demo freeze, by the backend lane.

## Lane ownership & branch model

| Branch | Lane | Responsibility |
|---|---|---|
| `main` | Captain (integration) | Protected, demo-able integration branch |
| `frontend/*` | Frontend | `web/`: UI and demo flow |
| `backend-matei` | Backend | Python backend (and the Go skeleton) |
| `feat/rust-local-app` | Middleware & engine | `engine/`, `docs/CONTRACT.md` |
| `feat/suite` | Integration (middleware lane) | App bar, shelf, AI collaborator, `/ai/assist` |
| `feat/engine-bridge` → Video app | Agent 2 (human owner: middleware lane) | `web/src/studios/video/` |
| `feat/3d-studio` | 3D agent (human owner: middleware lane) | `web/src/studios/scene/` |

### Working rules

- One owner per lane; no direct pushes to another lane's ownership without coordination.
- Lane → `main` only via PR with independent human review.
- No self-merge. No force-push. No history rewrite.
- Sync `main` into lane branches at hourly syncs.
- At most 2–3 agents active at a time; each agent has a human owner.
- Features/bugfixes go to the lane that owns the code.

## Local development

Three terminals, one per service. Commands work on Arch Linux and Windows (PowerShell variants shown where they differ).

### Prerequisites

- Git
- Rust toolchain (`rustup`, stable)
- Python 3.11+
- Bun, or Node.js + npm as the fallback
- Go 1.27+ (only for the post-event Go backend, per `arhitect design/go.mod`)

### One command (all three services)

```bash
./scripts/dev.sh                                            # Linux/macOS
.\scripts\dev.ps1                                           # Windows PowerShell
```

The script starts the engine, backend and Vite server, seeds the demo user if it is missing, waits for both health checks, prints one line per service and stops everything on Ctrl+C. It generates `JWT_SECRET_KEY` for that run in the process environment only (never in a file). On the first run it creates the backend virtualenv and installs the requirements. The three-terminal steps below are the manual equivalent.

### 1. Rust engine (terminal 1)

```bash
cd engine
cargo run --release                     # 127.0.0.1:8787
curl -s http://127.0.0.1:8787/health    # {"status":"ok","version":"0.1.0"}
./scripts/smoke.sh                      # Windows: .\scripts\smoke.ps1
```

### 2. Python backend (terminal 2)

```bash
cd "Hackstage backend Freebuff/backend"
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt     # Windows: .\.venv\Scripts\python.exe -m pip ...
cp .env.example .env                                    # Windows: Copy-Item .env.example .env
# Set JWT_SECRET_KEY in .env:  python -c "import secrets; print(secrets.token_urlsafe(48))"
.venv/bin/python seed.py                                # demo user: demo / demo1234
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
# API docs: http://localhost:8000/docs
```

Tests: `.venv/bin/python -m pytest -q` (temporary database and storage; the dev data is untouched).

### 3. Web UI (terminal 3)

```bash
cd web
bun install          # or: npm install --legacy-peer-deps  (eslint-plugin-react does not list ESLint 10 yet)
bun run dev          # or: npm run dev   → http://localhost:5173
```

Sign in with the seeded `demo` / `demo1234`. The app bar switches between 2D, 3D, Video, Promo, Publish and Settings; paste an Anthropic key in **Settings** to turn on the AI collaborator.

The Vite dev server proxies `/api` → `127.0.0.1:8000` and `/engine` → `127.0.0.1:8787`, so the browser needs no CORS setup.

### Environment variables

| Variable | Default | Component | Purpose |
|---|---|---|---|
| `MOTIVE_PORT` | `8787` | Rust engine | Engine listen port |
| `MOTIVE_BIND` | `127.0.0.1` | Rust engine | Listen address; a non-loopback address (hosting) serves only the stateless routes |
| `ANTHROPIC_API_KEY` | unset | Python backend | Enables quick chat and the assignment maker (503 without it); never commit it |
| `ENGINE_URL` | `http://127.0.0.1:8787` | Python backend | Render engine base URL used by `/projects/{id}/render` and `/palette` |
| `JWT_SECRET_KEY` | random per start | Python backend | Signs login tokens; set it in `.env`, never commit it |
| `DATABASE_URL` | `sqlite:///backend/hackstage.db` | Python backend | Switch to PostgreSQL at scale |
| `CORS_ORIGINS` | `http://localhost:5173` | Python backend | Allowed browser origins |
| `STORAGE_DIR` | `storage` | Python backend | Uploaded and generated files |
| `VITE_API_BASE_URL` | `/api/v1` | Web UI | Backend base URL (proxied in dev) |
| `VITE_ENGINE_BASE_URL` | `/engine` | Web UI | Engine base URL (proxied in dev) |

The demo path uses the mock AI provider and needs no external keys. A future AI key lives only in the backend `.env`. It is never sent to the UI, committed or logged.

## Rust local engine service

The Rust engine is Motive's local image-processing core. It is **stateless**: it receives images and parameters, returns pixels and data, and never writes to disk.

### Behavior

- Binds to `127.0.0.1` by default; port `8787` (`MOTIVE_PORT`). `MOTIVE_BIND` can change the address for hosting, and then only the stateless routes are served.
- Request body limit: 20 MB. Image dimensions are capped at 4096×4096 and checked from the header before decoding.
- Decodes only PNG/JPEG/WebP, detected from the bytes; anything else returns `415`.
- No panics on bad input; JSON errors with proper HTTP status codes.
- Deterministic: same input and parameters give byte-identical output.
- No secrets, no outbound network calls.
- Performance (release build, i7-13620H on power-save): the demo poster (1080×1350) renders in **~12 ms**; palette ~6 ms; a 24-frame 540×675 motion GIF in ~0.56 s. See `engine/BENCHMARKS.md`.

### Endpoints

| Method | Path | Purpose | Response |
|---|---|---|---|
| `GET` | `/health` | Liveness | `{"status":"ok","version":"0.1.0"}` |
| `POST` | `/v1/render` | Composite `image` (`fit`, `zoom`, `filter`, `grade`) / `shape` (rect, `opacity`, fade `to_opacity`) / `text` layers into a PNG | `{"image":"<base64 png>","width":…,"height":…}` |
| `POST` | `/v1/svg` | The same layers as an editable SVG (vector rects, outlined text, embedded graded images) | `{"svg":"<svg…>","width":…,"height":…}` |
| `POST` | `/v1/animate` | The same layers over 2–48 frames (slide, scale, fade, push-in) → looping GIF | `{"image":"<base64 gif>","frames":…}` |
| `POST` | `/v1/batch` | `{template, rows}`: `{{key}}` placeholders filled per row → one PNG per row (max 24) | `{"images":[…]}` |
| `POST` | `/v1/palette` | Dominant colour palette (`count` 1–8, default 5) | `{"colors":["#1b1f3a", ...]}` |
| `POST` | `/v1/filter` | Style filter: `neon`, `noir`, `warm`, `posterize` | `{"image":"<base64 png>"}` |
| `POST` | `/v1/variants` | Seeded poster variants, optionally in a brand kit's colours and style | `{"variants":[…]}` |
| `POST` | `/v1/check` | Poster QA: off-canvas, contrast, size, margin, overlap | `{"ok":…,"issues":[…]}` |
| `POST` | `/v1/resize` | One design to several formats | `{"sizes":[…]}` |
| `GET/POST/DELETE` | `/v1/kits`, `/v1/kits/{id}` | Brand kits (7 read-only templates plus your own) | `{"kits":[…]}` |
| `POST` | `/v1/kits/combine`, `/preview`, `/apply` | Palette from one colour, brand-board PNG, recolour a document | see `engine/README.md` |
| `POST` | `/v1/spatial`, `/v1/spatial/place`, `/v1/spatial/frame` | 3D scene understanding, placement and camera framing | see `engine/README.md` |
| `GET/POST/DELETE` | `/v1/previews`, `/v1/plugins`, `/v1/plugins/{id}/send` | Live previews and webhooks (local engine only) | see `engine/README.md` |

**MCP:** `cargo build --release` also builds `engine/target/release/motive-mcp`, an MCP stdio server with 25 tools (poster, kit, check, resize, plugin and Blender tools; full list in `docs/MCP.md`). The repo's `.mcp.json` registers it for Claude Code, or: `claude mcp add motive -- "$PWD/engine/target/release/motive-mcp"`.

Text uses the embedded Bebas Neue font (SIL OFL 1.1). `y` is the top of the text box and `size` is the line height in px.

### Rust quality bar

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

## API contract (slice)

The full engine contract lives in `docs/CONTRACT.md`; the app contract in `web/src/suite/types.ts`; the backend contract is its OpenAPI page at `http://localhost:8000/docs`. Changes need agreement from both affected lanes.

### Contract rules

- Images travel between callers and the engine as base64 PNG/JPEG/WebP in JSON.
- Shared items carry `origin` (`artist` | `ai` | `engine`) and `parentId`; backend assets carry `origin` and `parent_asset_id`.
- AI edits: the app sends its document (images replaced by `@asset:N`), the backend returns the edited document; the app validates it before applying.
- Backward-compatible changes only during the event.
- Error shapes (the UI handles both):

```json
// Rust engine
{"error": {"code": "INVALID_INPUT", "message": "Human-readable message", "details": {}}}
// Python backend
{"detail": "Project not found.", "code": "project_not_found"}
```

### Example: render (engine)

```bash
curl -s -X POST http://127.0.0.1:8787/v1/render \
  -H 'Content-Type: application/json' \
  -d @engine/fixtures/demo_render.json
```

### Backend endpoints (UI-facing)

All routes use the `/api/v1` prefix. List routes take `?limit=20&offset=0` (max 100).

| Method | Path | Purpose | Status |
|---|---|---|---|
| `POST` | `/auth/register`, `/auth/login` | Account and JWT (`{"username","password"}`) | Built |
| `GET` | `/auth/me` | Current user | Built |
| `GET/POST` | `/projects` | List or create projects (brief = `description`) | Built |
| `GET/PATCH/DELETE` | `/projects/{id}` | One project | Built |
| `GET/POST` | `/projects/{id}/assets` | List or upload assets (`origin` artist/engine) | Built |
| `GET` | `/assets/{id}/file` | Asset file | Built |
| `POST` | `/ai/assist` | `{studio, instruction, document}` → Claude's edited document + summary | Built (needs a key) |
| `POST` | `/generate/concept` | Brief → concept card (Claude) | Built (needs a key) |
| `GET` | `/settings/ai` | Whether a server key is set, and the model | Built |
| `POST` | `/generate/image` | Claude draws an SVG concept sketch with the caller's key; without a key it returns the labelled mock | Built |
| `POST` | `/generate/music`, `/generate/video` | Mock generation into a project | Built (mock) |
| `GET` | `/health` (no `/api/v1` prefix) | Liveness for the dev script | Built |
| `POST` | `/projects/{id}/render`, `/palette` | Layer stack → engine → asset with lineage | Built |
| — | `/posts`, `/feed`, likes | Social feed | Built, **not part of the demo** |

AI routes take the key from the `X-Motive-AI-Key` header (the Settings app) or `ANTHROPIC_API_KEY` on the server. Without either, `/ai/assist` and `/generate/concept` answer `503 ai_not_configured` and the UI says so; `/generate/image` falls back to the labelled local mock so the offline demo still runs.

## Quality, testing, and demo guardrails

### Quality gates (hackathon mode)

- Independent human review before merge to `main`.
- CI/checks run on lane PRs and `main` where configured.
- Tests required for core behavior changes (or a recorded manual demo-path run when tests are not practical).
- No claim of "passed" unless actually run.

### Demo guardrails

- Keep `main` demo-able after the first runnable demo.
- Rehearse the 4-minute demo with a timer.
- Record fallback video by 20:00–21:00 on day 1.
- Tag `demo-freeze` before the freeze cutoff.
- If a live step fails, switch to fallback video and continue.

### Review checklist (minimum)

- [ ] Change is scoped to the lane/issue.
- [ ] Contract impact documented.
- [ ] Checks/tests run (or manual run recorded).
- [ ] No secrets or personal data added.
- [ ] Disclosure log updated if dependencies/assets/AI output were added.
- [ ] Demo path still works.

## Security & privacy

- **No secrets** in source, prompts, issues, PRs, logs, or slides.
- **AI keys:** a user's key stays in their browser's localStorage and is sent only to the local backend, per request; the backend never stores or logs it. A server key lives only in `backend/.env`.
- **Images never leave the machine for the AI step:** documents are sent with images replaced by tokens.
- **Least privilege** for tools, tokens, and MCP integrations; the MCP server has no network access.
- **Localhost by default** for local engine services.
- **Input validation** on all externally reachable endpoints, and on every AI-edited document before it is applied.
- **No destructive actions** without explicit human approval.
- **Excluded/private paths** are never read by agents, committed, or submitted.
- **Payments are out of scope** (no payment keys, no card data; the subscription is a demo checkout).
- **Browser storage, not cookies:** the app sets no cookies and has no analytics. The login token lives in `sessionStorage`; language, preferences, projects and your own keys live in `localStorage`. The exact list is in `docs/COOKIES.md`; keep it in step when you add a storage key.

If a secret is suspected to be exposed: stop, rotate/revoke as appropriate, and follow the security policy.

## Disclosure & compliance

This project follows HACKSTAGE 2026 compliance expectations (per team kit / event rules summary):

- Keep `delivery/DISCLOSURE_LOG.md` current as work happens.
- Disclose libraries, open-source components, datasets, third-party assets, AI tools, and AI-generated/assisted parts.
- Use only team members' own AI accounts.
- Do not include pre-event project code/materials in the delivery repository.
- Preserve authorship/timestamps; no history rewrites.
- Label AI-generated content where applicable; no deepfakes.

## Milestones (hackathon timeline)

| Time (12 Dec) | Milestone | Exit condition |
|---|---|---|
| 10:00–10:20 | Kickoff & repo setup | Repo/roles/logs ready |
| 10:20–11:00 | Scope lock | Vertical slice + cut list approved |
| 11:00–13:00 | Skeleton build | First runnable demo on demo machine |
| 13:00–17:00 | Core build | End-to-end slice works on critical path |
| 17:00 | Feature cut | Non-started work dropped |
| 17:00–20:00 | Harden & package | Demo path stable; slides/disclosure drafted |
| 20:00–21:00 | Stabilize + fallback video | Fallback recorded |
| 21:00–21:45 | Freeze + rehearsal | Demo under 4:00; no new features |
| 21:45–22:00 | Tag & close day | `demo-freeze` tagged, pushed |

**13 Dec:** submission 10:00–11:00, demos 11:00–13:00.

## Team roles

| Role | Responsibility |
|---|---|
| Captain | Scope/merge authority, final reserved approvals |
| Deputy Captain | Backup merge/authority when Captain unavailable |
| Frontend lane owner | UI/demo flow |
| Backend lane owner | API/orchestration |
| Middleware/engine lane owner | Rust engine/adapters/integration |
| Presenter / demo driver | Demo script, live run, fallback video |
| Disclosure keeper | Disclosure log and submission text |
| Timekeeper | Hourly sync, cut/freeze calls |

(Names/assignments are tracked in team operations docs.)

## Documentation index

- `docs/FEATURES.md`: where each feature lives (page, route, agent tool)
- `docs/MCP.md`: agent servers, the 25 engine tools, setup and safety
- `docs/RUNBOOK.md`: run, test, demo checklist and troubleshooting
- `deploy/README.md`: Fly.io and Vercel deployment
- `bridges/README.md`: sending previews from Krita, Inkscape and Resolve
- `docs/CONTRACT.md`: engine contract
- `engine/README.md`, `engine/BENCHMARKS.md`: engine usage and measured performance
- `Hackstage backend Freebuff/backend/README.md`: backend setup, demo data, PostgreSQL/S3 switch
- `web/README.md`, `web/docs/adr/0001-frontend-stack.md`: frontend stack and decisions
- `delivery/DISCLOSURE_LOG.md`: disclosure log
- `docs/TERMS.md`, `docs/PRIVACY.md`, `docs/COOKIES.md`: terms of use, privacy policy and cookie policy, linked from the app footer; they describe what the code actually stores (no cookies, no analytics, no email service), so update them when that changes
- Starter kit (external): `README_START_HERE.md`, `docs/HACKATHON_MODE.md`, `docs/BRANCH_MODEL.md`, `docs/DEMO_AND_SUBMISSION.md`, `docs/SECURITY_POLICY.md`, `docs/IP_AND_PROJECT_SEPARATION.md`

## License / third-party notice

Project license: **TBD by team** (add before submission if required).

Third-party components, assets, datasets, and AI tool usage will be recorded in `delivery/DISCLOSURE_LOG.md` and reflected in the final submission disclosure text. No dependency with an unknown or incompatible license will be used.
