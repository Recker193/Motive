# Motive

**Motive** is a hackathon-built product prototype created during **HACKSTAGE 2026** (12–13 Dec 2026, Bucharest).  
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

Motive is designed to turn a user's intent into a clear, actionable result through a fast local-first workflow.

The hackathon goal is not a broad platform; it is **one polished, end-to-end path** that:
- accepts a user action,
- processes it through a real backend/engine boundary,
- returns a visible, meaningful result,
- and can be demoed reliably on the demo machine.

The product direction favors:
- **speed to value** (first runnable demo early),
- **clear boundaries** between UI, backend, and engine,
- **measured pragmatism** (smallest working slice, real where it matters),
- **transparent disclosure** of AI-assisted and third-party components.

## End-of-hackathon outcome

By the end of HACKSTAGE 2026, the project will deliver:

1. **A runnable demo** of the Motive vertical slice on the demo machine.
2. **A web/desktop UI** that guides the user through the core flow and shows the result.
3. **A Go backend API** that orchestrates the request/response flow for the slice.
4. **A Rust local engine/service** running on a local port (`127.0.0.1`) for the performance-sensitive/core local processing step used by the slice.
5. **A stable contract** between UI ↔ backend ↔ Rust engine (documented, versioned in-repo).
6. **A fallback demo path** (recorded video + reproducible local run) in case of live-demo failure.
7. **Complete event disclosure** (libraries, assets, AI tools, AI-generated/assisted parts).
8. **Submission-ready materials**: repository, run instructions, presentation, demo video, and disclosure text.

### Definition of done (hackathon)

- [ ] The 5-step demo story runs end to end on a clean demo setup.
- [ ] `main` contains the demoable slice (merged via reviewed PRs).
- [ ] Core checks pass for the demo path (tests/smoke checks as applicable).
- [ ] Rust local service health endpoint responds locally.
- [ ] No secrets, no excluded/pre-event material, no undisclosed dependencies.
- [ ] Fallback video recorded and accessible on two devices.
- [ ] Disclosure log and submission checklist completed.

## Demo story (vertical slice)

The exact product wording is finalized at kickoff, but the slice follows this structure:

| Step | User action | System behavior | Visible result |
|---|---|---|---|
| 1 | User opens Motive | UI loads the workspace/demo state | Ready screen with clear CTA |
| 2 | User provides an input/request | Frontend validates input and calls backend | Input accepted / progress shown |
| 3 | Backend orchestrates processing | Backend calls Rust local engine (or local module) for the core operation | Processing completes deterministically |
| 4 | Result is returned | Backend normalizes response; frontend renders it | User sees the result/output |
| 5 | User takes the next action (save/copy/export/continue) | State is preserved for the demo flow | Demo completes with a tangible outcome |

**13:00 target (day 1):** first runnable skeleton of steps 1–4 (mocked/hard-coded where needed, clearly labeled).  
**End-of-day target:** real behavior on the critical path, stable demo, recorded fallback.

## Product capabilities

### Core (must ship in the slice)

- **Guided single-path workflow** — one clear flow, no dead-end navigation during demo.
- **Input validation & friendly errors** — bad input produces actionable messages, not crashes.
- **Backend orchestration API** — a small, documented API for the demo flow.
- **Local Rust engine integration** — local-port service used for the slice’s core processing step.
- **Deterministic demo mode** — predictable behavior for live demo (with labeled mocks only where necessary).
- **Health/status visibility** — simple health checks for local services to aid setup and recovery.
- **Cross-platform dev sanity** — runnable on the demo OS, with Windows/Linux-aware development practices.

### Supporting (should ship if time allows)

- Basic persistence of the demo artifact/result (local or DB-backed, depending on slice choice).
- Lightweight logging for debugging the demo path.
- Simple configuration via environment variables (no secrets in code).
- Polished empty/loading/error states in the UI.

### Explicitly out of scope (hackathon)

- Payments / billing.
- Broad multi-feature platform scope beyond the chosen slice.
- Premature microservices or infrastructure.
- Unvetted dependencies, datasets, or assets.
- Any pre-event code/material reuse that violates event rules.

## System architecture

Motive uses a **lane-based modular architecture** optimized for parallel hackathon work.

```text
+---------------------------+        HTTP/JSON        +---------------------------+
|        Web / Desktop UI   |  <------------------->  |        Go Backend         |
|   (React + TypeScript)    |                         |  (API / orchestration)    |
|  - demo flow              |                         |  - validation             |
|  - state & rendering      |                         |  - orchestration          |
+-------------+-------------+                         |  - job/state coordination |
              |                                       +-------------+-------------+
              |                                                     |
              | local app contract (HTTP/JSON, localhost)           | internal call
              v                                                     v
+---------------------------+                         +---------------------------+
|   Rust Local Engine       |                         |  Optional local services  |
| 127.0.0.1:8787 (default)  |                         |  (only if needed by slice)|
|  - health                 |                         |  PostgreSQL / Redis / S3  |
|  - core processing        |                         |  (candidate baseline)     |
|  - safe errors            |                         +---------------------------+
+---------------------------+
```

### Design principles

- **One slice, end to end:** every layer exists to serve the demo path.
- **Contract-first boundaries:** UI/backend/engine agree on request/response shapes before deep implementation.
- **Local-first reliability:** demo-critical processing can run locally.
- **Measure before optimizing:** Rust is used for measured/justified hot spots, not blanket rewrites.
- **Fallback-ready:** if a dependency fails, the demo path degrades safely and transparently.

## Tech stack

**Candidate baseline (per starter kit / ADR-0052 direction; use the smallest subset that runs the slice):**

| Layer | Technology | Role in Motive | Status |
|---|---|---|---|
| Web UI | React + TypeScript | Demo/workspace UI, input flow, result rendering | Planned / slice |
| Tooling | Bun (candidate) + Node.js fallback | Scripts, dev server, tests | Candidate |
| Backend | Go (modular monolith) | API, orchestration, validation, service coordination | Planned / slice |
| Engine | Rust | Local engine/service for core processing | In progress (lane) |
| Graphics/compute (optional) | WebGPU + WGSL | Only if the slice needs GPU work | Optional |
| Desktop shell (optional) | Tauri 2 | Desktop packaging if needed for demo | Optional |
| Database | PostgreSQL | Durable state (only if slice needs it) | Optional |
| Cache/queue | Redis | Coordination/cache (only if slice needs it) | Optional |
| Object storage | S3-compatible | Assets/files (only if slice needs it) | Optional |

> Pinned versions must be recorded before/at kickoff in the team docs. CI uses pinned versions (no `latest`).

## Repository layout

```text
.
├── README.md                         # This file (project overview / end-state plan)
├── RUST_AGENT_PROMPT.md              # Task brief for the Rust local-app lane
├── Developer_Starter_Kit_v7_1/       # Team process kit (docs, skills, templates, scripts)
├── delivery/                         # Delivery-repo scaffold / compliance artifacts
│   ├── README.md
│   └── DISCLOSURE_LOG.md
├── Motive/                           # Cloned upstream Motive repo (separate git repo)
└── (planned during implementation)
    ├── web/                          # Frontend (React/TS)
    ├── server/                       # Go backend API
    ├── engine/ or rust/              # Rust engine / local service
    ├── docs/                         # Project-specific docs/contracts/decisions
    └── .github/                      # CI/workflows/templates (when bootstrapped)
```

**Note:** the starter kit is included for process/reference; the actual product code is implemented in the agreed project structure and tracked with disclosure and review rules.

## Lane ownership & branch model

Motive follows the 3-lane model (see `Developer_Starter_Kit_v7_1/docs/BRANCH_MODEL.md`):

| Branch | Owner lane | Responsibility |
|---|---|---|
| `main` | Captain (integration) | Protected, demo-able integration branch |
| `lane-frontend` | Frontend lane | UI/workspace/demo flow |
| `lane-backend` | Backend lane | Go API, persistence/orchestration |
| `lane-middleware` | Middleware & engine lane | Rust engine, adapters, CI/desktop/integration glue |

### Working rules

- One owner per lane; no direct pushes to another lane's ownership without coordination.
- Lane → `main` only via PR with independent human review.
- No self-merge. No force-push. No history rewrite.
- Sync `main` into lane branches at hourly syncs.
- At most 2–3 agents active at a time; each agent has a human owner.
- Features/bugfixes go to the lane that owns the code.

## Local development

> The commands below reflect the intended end-of-hackathon developer experience. As components land, this section should be updated to match the actual implementation.

### Prerequisites

- Git
- Go (pinned version per team decision)
- Rust toolchain (`rustup`, pinned)
- Node.js (fallback) and/or Bun (candidate, if adopted)
- Platform: Linux (Arch) and/or Windows (team setup)

### Quick start (target)

```bash
# 1) Clone
git clone https://github.com/PRSro/Motive.git
cd Motive

# 2) Start Rust local engine (terminal 1)
cd rust
cargo run --release
# Health check: curl http://127.0.0.1:8787/health

# 3) Start backend API (terminal 2)
cd server
go run ./...
# Health check: curl http://127.0.0.1:8080/health

# 4) Start frontend (terminal 3)
cd web
# bun install && bun dev   (or npm/pnpm/node fallback, per team decision)
```

### Environment variables (planned)

| Variable | Default | Component | Purpose |
|---|---:|---|---|
| `MOTIVE_PORT` | `8787` | Rust engine | Local engine listen port |
| `MOTIVE_BIND` | `127.0.0.1` | Rust engine | Bind address (must remain localhost) |
| `MOTIVE_API_PORT` | `8080` | Go backend | Backend API port |
| `MOTIVE_ENGINE_URL` | `http://127.0.0.1:8787` | Go backend | Rust engine base URL |
| `MOTIVE_LOG_LEVEL` | `info` | all | Logging verbosity |

No secrets are required for the basic local demo path. Any future secret must be provided via environment/secret store and never committed.

## Rust local engine service

The Rust component is a local-only service used by Motive's demo slice.

### Planned behavior

- Binds to `127.0.0.1` only (never `0.0.0.0`).
- Default port: `8787` (configurable via `MOTIVE_PORT`).
- Exposes a health endpoint and the minimal slice endpoint(s) defined in the contract.
- Validates input (size/type) and returns JSON errors with proper HTTP status codes.
- No panics on bad input; graceful error handling.
- No secrets in code or logs.

### Planned endpoints

| Method | Path | Purpose | Example response |
|---|---|---|---|
| `GET` | `/health` | Liveness/readiness check | `{"status":"ok"}` |
| `POST` | `/v1/process` | Core slice processing (contract-defined) | `{"result": "...", "meta": {...}}` |

> The exact `/v1/*` contract is finalized in `rust/CONTRACT.md` (or equivalent) before implementation expands beyond stubs.

### Rust quality bar

```bash
cargo fmt --check
cargo clippy -- -D warnings
cargo test
```

## API contract (slice)

A minimal contract is maintained in-repo before cross-lane integration.

### Contract rules

- Contract changes require lane agreement and a documented note/ADR when architectural.
- Backward-compatible changes preferred during the hackathon.
- Error shape is consistent:

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "Human-readable message",
    "details": {}
  }
}
```

### Example: health

Request:

```bash
curl -s http://127.0.0.1:8787/health
```

Response:

```json
{"status":"ok"}
```

### Example: process (illustrative)

Request:

```bash
curl -s -X POST http://127.0.0.1:8787/v1/process \
  -H 'Content-Type: application/json' \
  -d '{"input":"example"}'
```

Response (illustrative):

```json
{
  "result": "processed example",
  "meta": {
    "engine": "rust-local",
    "version": "v1"
  }
}
```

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

Key references in this workspace:

- `Developer_Starter_Kit_v7_1/README_START_HERE.md` — starter kit entry point
- `Developer_Starter_Kit_v7_1/Start.md` — canonical reading order
- `Developer_Starter_Kit_v7_1/docs/HACKATHON_MODE.md` — hackathon operating rules
- `Developer_Starter_Kit_v7_1/docs/BRANCH_MODEL.md` — lane/branch model
- `Developer_Starter_Kit_v7_1/docs/TECH_STACK_AND_RUNTIME.md` — stack baseline
- `Developer_Starter_Kit_v7_1/docs/DEMO_AND_SUBMISSION.md` — demo/submission checklist
- `Developer_Starter_Kit_v7_1/docs/SECURITY_POLICY.md` — security rules
- `Developer_Starter_Kit_v7_1/docs/IP_AND_PROJECT_SEPARATION.md` — IP/separation rules
- `delivery/DISCLOSURE_LOG.md` — disclosure log scaffold
- `RUST_AGENT_PROMPT.md` — Rust local-app task brief

## License / third-party notice

Project license: **TBD by team** (add before submission if required).

Third-party components, assets, datasets, and AI tool usage will be recorded in `delivery/DISCLOSURE_LOG.md` and reflected in the final submission disclosure text. No dependency with an unknown or incompatible license will be used.
