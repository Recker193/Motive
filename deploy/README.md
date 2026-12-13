# Deploying: Vercel (web) + Fly.io (backend, engine)

Three pieces, none of them tested end to end yet (the Docker builds were not run on the machine that wrote them).

| Piece | Where | Files |
|---|---|---|
| Web app (Vite) | Vercel, project root `web/` | `web/vercel.json` |
| Backend (FastAPI, SQLite + uploads) | Fly.io app, one machine + volume | `fly.backend.toml`, `deploy/backend.Dockerfile` |
| Engine (Rust renderer) | Fly.io app | `fly.engine.toml`, `deploy/engine.Dockerfile` |

Run every `fly` command from the repository root.

## 1. Engine
```sh
fly launch --no-deploy --copy-config --config fly.engine.toml --name <engine-app>
fly deploy --config fly.engine.toml
```
Outside loopback the engine serves only its stateless routes (no kit writes, live previews or plugin webhooks, which have
no login). It is still unauthenticated: it renders anything sent to it. Keep the machine small and add rate limiting before real traffic.

## 2. Backend
```sh
fly launch --no-deploy --copy-config --config fly.backend.toml --name <api-app>
fly volumes create hackstage_data --size 1 --region ams --config fly.backend.toml
fly secrets set --config fly.backend.toml \
  JWT_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  CORS_ORIGINS=https://<your-vercel-domain> ENGINE_URL=https://<engine-app>.fly.dev
fly deploy --config fly.backend.toml
```
Optional quick chat: `fly secrets set ANTHROPIC_API_KEY=... --config fly.backend.toml`. Keep it to one machine: SQLite and uploads
live on the volume. For more machines move to Postgres (`DATABASE_URL`) and object storage first.

## 3. Web
Import the repo in Vercel with **Root Directory** `web`. Edit the two hostnames in `web/vercel.json` to your Fly app names
(`<api-app>.fly.dev`, `<engine-app>.fly.dev`). The web app calls `/api` and `/engine` on its own origin and Vercel rewrites them,
so no browser CORS setup is needed.

## What does not run hosted
Local-only features need the engine on your own machine (`cargo run --release`): live previews from other apps, plugin
webhooks, saving kits, and the MCP server. Quick chat needs the backend's `ANTHROPIC_API_KEY`.
