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
fly volumes create hackstage_data --size 1 --region fra --config fly.backend.toml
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

## First-time data (do once, after the first backend deploy)
A new hosted database has no subscription plans, so the Pro checkout fails until they exist. Create them (plans only, no demo user):

```sh
fly ssh console -a <api-app> -C "python seed_plans.py"
```

Do **not** run `seed.py` on a public deployment: it also creates the `demo` user with a published password. Redeploy the backend first if the app was deployed before `seed_plans.py` existed.

## Deploying from GitHub (optional)
Actions > **Deploy to Fly.io** > Run workflow (manual only, never on push). Add the repository secret `FLY_API_TOKEN`
(`fly tokens create deploy`) first. Vercel deploys on every push to `main` once the repo is imported there.

## Checked here
The two services were started with the container's settings (engine on `0.0.0.0:8080`, backend from a clean install of
`requirements.txt` with the Dockerfile's environment): both answer `/health`, the hosted engine returns 404 for
`/v1/previews` and 200 for `/v1/kits`, the backend allows the configured CORS origin, and `fly.*.toml` and `web/vercel.json` parse.
The Docker images themselves were not built (no Docker daemon on that machine).

## What does not run hosted
Local-only features need the engine on your own machine (`cargo run --release`): live previews from other apps, plugin
webhooks, saving kits, and the MCP server. Quick chat needs the backend's `ANTHROPIC_API_KEY`.
