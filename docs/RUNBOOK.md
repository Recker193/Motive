# Runbook: run, test, demo

## Run everything

```bash
./scripts/dev.sh        # engine + backend + web, seeds the demo user (Windows: .\scripts\dev.ps1)
```

Then open http://localhost:5173. Manual equivalent, three terminals:

```bash
cd engine && cargo run --release                                   # 127.0.0.1:8787
cd "Hackstage backend Freebuff/backend" && uvicorn app.main:app    # 127.0.0.1:8000 (venv + requirements first)
cd web && npm install --legacy-peer-deps --no-package-lock && npm run dev   # 127.0.0.1:5173
```

`npm ci` and a plain `npm install` fail on a peer-dependency conflict; the flags above are required.

## Before every push

| Area | Command |
|---|---|
| Engine | `cd engine && cargo fmt --check && cargo clippy --all-targets && cargo test` |
| Backend | `cd "Hackstage backend Freebuff/backend" && pytest -q` |
| Web | `cd web && npx tsc -b && npx eslint src && npm run build` |
| Secrets | `git grep -nIE "sk-ant-|AKIA|BEGIN .*PRIVATE KEY"` should print nothing; `.env`, `*.db`, models and `kits.json` stay untracked |

Add `--offline` to cargo commands on a machine without network. After pulling, rebuild the MCP binary (`cd engine && cargo build --release`):
it is not in git and an old one serves an old tool list.

## Demo checklist (about 5 minutes)

1. **2D poster.** `/app/suite` > 2D: edit the sample poster, then **Check & Ship**: Check poster, click a kit (page, text and shapes recolour), Make sizes.
2. **Kits.** `/app/tools` > Kits: pick "Edit a copy" on a template, change a colour and a role, watch the live preview, save it under a new name.
3. **Files and chat.** Sign in as `demo`, drop an image anywhere (quick drop), open Files and Auto-organise. Chat needs `ANTHROPIC_API_KEY` in the backend `.env`.
4. **Archive and subscription.** `/app/archive` shows Pro cards locked; `/app/pricing` > demo checkout to Pro; the archive unlocks.
5. **Live preview** (optional). `python bridges/motive_push.py --app demo some.png`, then `/app/tools` > Live previews.
6. **Agents** (optional). Open the repo in Claude Code and ask it to make poster variants in a kit; see `docs/MCP.md`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Web shows "Engine not reachable" | Engine not running on 8787, or `VITE_ENGINE_BASE_URL` wrong |
| Quick chat says "not configured" | No `ANTHROPIC_API_KEY` in the backend environment (expected without a key) |
| Archive Pro cards stay locked after checkout | Signed out, or the checkout was not Pro; `GET /api/v1/archive` shows `"plan"` |
| `kit_apply` / `preview_push` missing in the agent | Old `motive-mcp` binary: rebuild with `cargo build --release` |
| `preview_push` says engine not reachable | Start the engine server; MCP runs its own copy in-process but previews live in the server |
| Hand correction (Sketch OCR) unavailable | `image-ml/models/sketch_reader.onnx` is git-ignored: train it or copy it from another machine |
| Kit save rejected | A kit needs 3-6 colours: 1-2 main, 2-4 secondary, 0-2 tertiary; the message names the broken rule |
| `Can't connect to the Docker daemon` | Start Docker before building the deploy images (`deploy/README.md`) |
