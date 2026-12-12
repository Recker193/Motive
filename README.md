# Motive

**Motive** is an AI-native creative workspace that carries one idea through a complete artistic workflow. It is a prototype created during **HACKSTAGE 2026** (12–13 Dec 2026, Bucharest).  
This repository is the team workspace for delivering a working, demo-able vertical slice by the end of the event.

> Status: in active hackathon development. This README describes the intended end-of-hackathon state and the plan to get there.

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

Motive is an AI-native creative workspace where one idea travels through a complete artistic workflow (concept, references, artwork, refinement, export) without leaving the app or losing its context.

Creative work today is spread across disconnected tools: a notes app for the idea, an AI site for references, an image editor for the artwork and a file browser to keep track of versions. Every hand-off loses context. Motive keeps every stage in **one project**, where each asset knows where it came from.

The hackathon goal is not the full creative platform. It is **one complete artistic workflow, end to end**, that:
- starts from a written idea,
- turns it into a concept and visual references with AI assistance,
- produces an editable artwork rendered by a real local Rust engine,
- lets the artist refine it while the original idea stays attached,
- and exports a finished piece that has its full lineage (idea → concept → references → versions → export).

The product direction favors:
- **one connected workflow** over many disconnected tools,
- **the artist stays in control**: AI proposes and the artist decides; every AI result is editable, undoable and labelled,
- **local-first performance**: image work runs in a local Rust engine, not a remote service,
- **clear boundaries** between UI, backend and engine,
- **transparent disclosure** of AI-assisted and third-party components.

## End-of-hackathon outcome

By the end of HACKSTAGE 2026, the project will deliver:

1. **A runnable demo** of the Motive vertical slice on the demo machine.
2. **A web/desktop UI** that takes the artist from a written brief to a finished, exported artwork, with its lineage visible.
3. **A Python FastAPI backend** (small scale) that stores projects and assets, and wraps AI generation behind one provider map. A Go modular monolith is the bigger-scale path after the event.
4. **A Rust creative engine** on `127.0.0.1:8787` that does the real image work: palette extraction, style filters, layer compositing and PNG rendering.
5. **A stable contract** between UI ↔ backend ↔ Rust engine (documented, versioned in-repo).
6. **A fallback demo path** (recorded video + reproducible local run) in case of live-demo failure.
7. **Complete event disclosure** (libraries, assets, AI tools, AI-generated/assisted parts).
8. **Submission-ready materials**: repository, run instructions, presentation, demo video, and disclosure text.

### Definition of done (hackathon)

- [ ] The 5-step demo story runs end to end on a clean demo setup.
- [ ] `main` contains the demoable slice (merged via reviewed PRs).
- [ ] Core checks pass for the demo path (tests/smoke checks as applicable).
- [ ] Rust engine health endpoint responds, and `/v1/render` produces the demo poster.
- [ ] The exported artwork carries a lineage file back to the original brief.
- [ ] Every AI-generated element is labelled in the UI and the disclosure log.
- [ ] No secrets, no excluded/pre-event material, no undisclosed dependencies.
- [ ] Fallback video recorded and accessible on two devices.
- [ ] Disclosure log and submission checklist completed.

## Demo story (vertical slice)

**Story: "From one sentence to a finished poster."** The jury sees one artist idea become a finished, exportable artwork in under four minutes, and sees that every stage remembers the ones before it.

| Step | Artist action | System behavior | Visible result |
|---|---|---|---|
| 1. Idea | Creates a project and types a brief, e.g. *"poster for a late-night jazz concert in Bucharest, neon, rainy streets"* | UI creates the project; backend stores the brief as the project's root node | Project workspace with the brief pinned as the source of everything that follows |
| 2. Concept | Clicks **Develop concept** | Backend asks the AI provider adapter for a concept card (title, mood words, composition note, colour direction); deterministic demo mode serves a cached response | Editable concept card linked to the brief |
| 3. References | Generates one or two references from the concept, or drops in their own image | AI image generation through the adapter (cached in demo mode) or upload; each image becomes an asset with lineage | Reference images in the asset library, each showing "from: concept" and an AI label |
| 4. Artwork | Clicks **Compose poster** | Backend sends the layers (reference, palette, title text, layout) to the Rust engine: palette extraction, style filter, layer compositing, PNG render | Rendered poster on the 2D canvas, built from the reference's real palette |
| 5. Refine and export | Moves or edits the title, swaps the palette or filter, compares versions, exports | Each change is a new version (undo/redo); the engine re-renders; export writes the PNG and a lineage file | Final PNG plus a lineage view: brief → concept → references → versions → export |

**Step 6, Motion (the next studio on the same lineage):** "Animate" turns the final poster into a looping motion poster (the photo pushes in, the title slides in, the accent grows) through the Rust engine's `/v1/animate`. It uses the same layers and is stored as a child of the poster version, which shows the platform growing beyond 2D without losing context.

**What the jury should remember:** the idea never got lost. The final poster can be traced back to the sentence that started it, and every AI step was visible, editable and labelled.

**13:00 target (day 1):** steps 1–4 runnable with the engine stubbed (`/v1/render` returns a fixed PNG) and AI responses hard-coded, clearly labelled as mocks.
**End-of-day target:** real Rust rendering and palette extraction, a real AI provider behind a demo-mode cache, versioning and export working, fallback video recorded.

## Product capabilities

### Core (must ship in the slice)

- **Project as creative lineage:** a project is a small graph (brief → concept → assets → versions → export). Each node stores its parent, so context is never lost.
- **AI concept development:** brief → structured concept card, through one provider adapter (replaceable provider, demo-mode cache).
- **Reference generation or upload:** AI-generated or artist-supplied images become assets with lineage and an AI label.
- **Rust creative engine:** palette extraction, filters, layer compositing and PNG rendering on `127.0.0.1`.
- **Minimal 2D canvas:** layers (image, text, shape), move/scale, edit text, swap palette or filter.
- **Versions, undo and redo:** every edit or AI action creates a version; nothing is destroyed silently.
- **Export with lineage:** a final PNG plus a JSON lineage record (inputs, AI steps, versions).
- **Deterministic demo mode:** cached AI responses and fixed seeds, so the live demo is repeatable offline.
- **Health and status visibility:** health checks for the backend and engine.

### Supporting (should ship if time allows)

- Lineage view as a visual graph instead of a list.
- Side-by-side version comparison.
- Second export target (e.g. social-media crop sizes from the same artwork).
- Polished empty, loading and error states.
- Tauri desktop packaging for the demo machine.

### Explicitly out of scope (hackathon)

- 3D, animation, video, audio, interactive and narrative studios (long-term vision only, shown on one roadmap slide).
- Authentication, user accounts, teams and collaboration.
- Payments, subscriptions and marketplace.
- Plugin/extension system.
- Multiple AI providers live at once (the adapter exists; one provider is wired).
- PostgreSQL, Redis and S3 (the slice stores projects as local files or SQLite).
- Unvetted dependencies, datasets, models or assets.
- Any pre-event code or material.

## System architecture

Motive uses a **lane-based modular architecture**: three components, one contract, one local machine.

```text
+-------------------------------+   HTTP/JSON via Vite proxy   +--------------------------------+
|   Web UI  (web/)              | ---------------------------> |  Backend  (Python FastAPI)     |
|   React 19 + TS + Tailwind 4  |   /api/v1/...  -> :8000      |  127.0.0.1:8000                |
|   - 5-step demo flow          |                              |  - auth, projects, assets      |
|   - concept card, references  |                              |  - generation (provider map,   |
|   - poster preview + edits    |                              |    mock provider today)        |
|   - lineage view, export      |                              |  - SQLite + local storage      |
+---------------+---------------+                              +---------------+----------------+
                |  /engine/v1/... -> :8787                                     | (planned) /render,
                |  (the UI still calls /engine/v1 directly for                     |  /concept planned
                |   render, palette and animate)                               v
                |                                              +--------------------------------+
                +--------------------------------------------> |  Rust Creative Engine (engine/)|
                                                               |  127.0.0.1:8787                |
                                                               |  /v1/palette /v1/filter        |
                                                               |  /v1/render (image/shape/text) |
                                                               |  stateless, deterministic      |
                                                               +--------------------------------+
```

### Why each piece exists

| Component | Owns | Does not own |
|---|---|---|
| UI | Interaction, editing, showing lineage | Storage, AI keys, pixel processing |
| Backend | Accounts, projects, assets, AI provider adapter, orchestration | Pixel processing |
| Rust engine | CPU-heavy image work: palette, filters, compositing, text, PNG encode | State, storage, network beyond localhost |

### Scale path: Python now, Go when it grows

| Stage | Backend | Data | Files |
|---|---|---|---|
| **Hackathon / small scale** (now) | **Python FastAPI** (`Hackstage backend Freebuff/backend/`): fastest to build, tested, provider map for AI | SQLite | Local `storage/` |
| **Bigger scale** (post-event) | **Go modular monolith** (`arhitect design/`: projects, job queue with workers and timeouts, HTTP API on `:8080`): concurrency, a single binary, predictable memory under load | PostgreSQL (the models already use standard SQLAlchemy types) | S3-compatible (the `StorageService` interface is ready for it) |

The UI and engine contracts stay the same across the switch: the UI talks to `/api/v1`, and every backend talks to the engine over HTTP. Rust stays the engine at every scale.

### Design principles

- **One workflow, end to end:** every layer exists to move one idea to one finished artwork.
- **Lineage is the core data model:** every node has a parent, an origin (`artist`, `ai`, `engine`) and a version. The product's differentiation lives here.
- **Contract-first boundaries:** shapes are agreed in `docs/CONTRACT.md` before deep implementation.
- **The engine is stateless:** inputs in, PNG/JSON out. It is easy to test, cannot corrupt projects and can be restarted at any time.
- **AI behind one adapter:** the provider is swappable, keys stay on the backend, and the mock or cached provider keeps the demo offline-safe.
- **Measure before optimizing:** Rust does the pixel work because it is measurably hot (see `engine/BENCHMARKS.md`).
- **Fallback-ready:** if AI is down, the mock provider answers; if the engine is down, the UI says so and keeps the last render.

## Tech stack

| Layer | Technology | Role in Motive | Status |
|---|---|---|---|
| Web UI | React 19 + TypeScript 5.9 + Vite 8 + Tailwind CSS 4 | 5-step demo flow, poster preview, lineage view | In progress (`web/`) |
| Tooling | Bun (package manager) with Node/npm fallback | Dev server, build, lint | In use |
| Backend (small scale) | Python 3.11+, FastAPI, SQLAlchemy, Pydantic v2 | Auth, projects, assets, generation | Built + tested |
| Backend (bigger scale) | Go (stdlib `net/http`, `log/slog`), modular monolith | Projects, job queue and workers | Skeleton (post-event) |
| Engine | Rust: axum 0.8, tokio, image 0.25, ab_glyph + Bebas Neue (OFL) | Palette, filters, compositing, text, PNG encode | Built + tested |
| Storage | SQLite + local files → PostgreSQL + S3 at scale | Projects, assets | SQLite in use |
| AI | Provider map in `app/services/generation.py` (mock today) | Concept text + reference images | Mock; real provider next |
| Desktop shell | Tauri 2 | Desktop packaging | Optional |
| GPU | WebGPU + WGSL | Live filter preview | Not in slice |

> Exact dependency versions live in `engine/Cargo.lock`, `web/bun.lock` and `requirements.txt`. Every library, font and AI tool goes in `delivery/DISCLOSURE_LOG.md`.

**UI theme:** rustic tangerine `#E07A1F`, wood brown `#6B4226` and velvet red `#7A1F2B` on dark wood `#2B1A12`, with cream `#F3E6D3` text. Never put tangerine text on wood brown (contrast 2.9).

## Repository layout

```text
.
├── README.md                          # This file
├── docs/
│   └── CONTRACT.md                    # UI ↔ backend ↔ engine contract
├── web/                               # Frontend lane (React/TS, Vite, Tailwind)
├── Hackstage backend Freebuff/
│   └── backend/                       # Backend lane, small scale (Python FastAPI)
├── arhitect design/                   # Backend lane, bigger scale (Go skeleton, post-event)
├── engine/                            # Engine lane (Rust creative engine)
│   ├── src/  tests/  examples/bench.rs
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
bun install          # or: npm install
bun run dev          # or: npm run dev   → http://localhost:5173
```

The Vite dev server proxies `/api` → `127.0.0.1:8000` and `/engine` → `127.0.0.1:8787`, so the browser needs no CORS setup.

### Environment variables

| Variable | Default | Component | Purpose |
|---|---|---|---|
| `MOTIVE_PORT` | `8787` | Rust engine | Engine listen port (always bound to `127.0.0.1`) |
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

- Binds to `127.0.0.1` only (never `0.0.0.0`); port `8787` (`MOTIVE_PORT`).
- Request body limit: 20 MB. Image dimensions are capped at 4096×4096 and checked from the header before decoding.
- Decodes only PNG/JPEG/WebP, detected from the bytes; anything else returns `415`.
- No panics on bad input; JSON errors with proper HTTP status codes.
- Deterministic: same input and parameters give byte-identical output.
- No secrets, no outbound network calls.
- Performance (release build, i7-13620H on power-save): the full demo poster (neon image + rect + title, 1080×1350) renders in **~12 ms**; palette ~6 ms. See `engine/BENCHMARKS.md`.

### Endpoints

| Method | Path | Purpose | Response |
|---|---|---|---|
| `GET` | `/health` | Liveness | `{"status":"ok","version":"0.1.0"}` |
| `POST` | `/v1/palette` | Dominant colour palette (`count` 1–8, default 5) | `{"colors":["#1b1f3a", ...]}` |
| `POST` | `/v1/filter` | Style filter: `neon`, `noir`, `warm`, `posterize` | `{"image":"<base64 png>"}` |
| `POST` | `/v1/animate` | Motion stage: the same layers over 2–48 frames (slide, scale, fade, push-in) → looping GIF | `{"image":"<base64 gif>","frames":…}` |
| `POST` | `/v1/render` | Composite `image` (optional `fit: cover`, `zoom`) / `shape` (rect, optional `opacity` / vertical fade `to_opacity`) / `text` layers into a PNG | `{"image":"<base64 png>","width":…,"height":…}` |

Text uses the embedded Bebas Neue font (SIL OFL 1.1). `y` is the top of the text box and `size` is the line height in px.

### Rust quality bar

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

## API contract (slice)

The full engine contract lives in `docs/CONTRACT.md`; the backend contract is its OpenAPI page at `http://localhost:8000/docs`. Changes need agreement from both affected lanes.

### Contract rules

- Images travel between callers and the engine as base64 PNG/JPEG/WebP in JSON.
- Lineage target (in progress): every stored node carries `id`, `parent_id`, `origin` (`artist` | `ai` | `engine`), `created_at` and `version`. AI-produced nodes also carry provider, model and whether they were cached, for labelling and disclosure.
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

```json
{
  "width": 1080,
  "height": 1350,
  "background": "#0b0d1a",
  "layers": [
    {"type": "image", "image": "<base64 png>", "x": 0, "y": 0, "w": 1080, "h": 1350, "filter": "neon"},
    {"type": "shape", "shape": "rect", "x": 60, "y": 1100, "w": 960, "h": 4, "color": "#ff3cac"},
    {"type": "text", "text": "MIDNIGHT JAZZ", "x": 60, "y": 980, "size": 120, "color": "#f5f5f5"}
  ]
}
```

Response: `{"image": "<base64 png>", "width": 1080, "height": 1350}`

### Backend endpoints (UI-facing)

All routes use the `/api/v1` prefix. List routes take `?limit=20&offset=0` (max 100).

| Method | Path | Purpose | Status |
|---|---|---|---|
| `POST` | `/auth/register`, `/auth/login` | Account and JWT (`{"username","password"}`) | Built |
| `GET` | `/auth/me` | Current user | Built |
| `GET/POST` | `/projects` | List or create projects (brief = `description`) | Built |
| `GET/PATCH/DELETE` | `/projects/{id}` | One project | Built |
| `GET/POST` | `/projects/{id}/assets` | List or upload references | Built |
| `GET` | `/assets/{id}/file` | Asset file | Built |
| `POST` | `/generate/image` (`/music`, `/video`) | Mock generation into a project | Built |
| `POST` | `/projects/{id}/concept` | Brief → concept card (real LLM, cached) | **Planned** |
| `POST` | `/projects/{id}/render` | Layer stack → engine → new asset with lineage | Built |
| `POST` | `/projects/{id}/palette` | Palette extraction from one project image | Built |
| — | `/posts`, `/feed`, likes | Social feed | Built, **not part of the demo** |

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
- **Least privilege** for tools, tokens, and MCP integrations.
- **Localhost by default** for local engine services.
- **Input validation** on all externally reachable endpoints.
- **No destructive actions** without explicit human approval.
- **Excluded/private paths** are never read by agents, committed, or submitted.
- **Payments are out of scope** (no payment keys, no card data).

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

- `docs/CONTRACT.md`: engine contract
- `engine/README.md`, `engine/BENCHMARKS.md`: engine usage and measured performance
- `Hackstage backend Freebuff/backend/README.md`: backend setup, demo data, PostgreSQL/S3 switch
- `web/README.md`, `web/docs/adr/0001-frontend-stack.md`: frontend stack and decisions
- `delivery/DISCLOSURE_LOG.md`: disclosure log
- Starter kit (external): `README_START_HERE.md`, `docs/HACKATHON_MODE.md`, `docs/BRANCH_MODEL.md`, `docs/DEMO_AND_SUBMISSION.md`, `docs/SECURITY_POLICY.md`, `docs/IP_AND_PROJECT_SEPARATION.md`

## License / third-party notice

Project license: **TBD by team** (add before submission if required).

Third-party components, assets, datasets, and AI tool usage will be recorded in `delivery/DISCLOSURE_LOG.md` and reflected in the final submission disclosure text. No dependency with an unknown or incompatible license will be used.
