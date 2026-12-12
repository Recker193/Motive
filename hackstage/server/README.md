# Hackstage API (backend lane foundation)

Python 3.12 API for Hackstage: projects and media asset metadata. The OpenAPI
schema at `/docs` is the contract the frontend lane codes against.

Every route lives under `/api/v1`. There is no auth, no file upload and no AI
generation yet: those are separate tasks.

## Endpoints

| Method | Path | Body / query | Result |
|---|---|---|---|
| GET | `/api/v1/health` | – | `{"status": "ok"}` |
| GET | `/api/v1/health/ready` | – | `{"status": "ready"}`, or 503 if the database is down |
| POST | `/api/v1/projects` | `{"title", "description"?}` | 201, project |
| GET | `/api/v1/projects` | `?limit=20&offset=0` | `{items, total, limit, offset}` |
| GET | `/api/v1/projects/{id}` | – | project, or 404 |
| PATCH | `/api/v1/projects/{id}` | any of `title`, `description` | project, or 404 |
| DELETE | `/api/v1/projects/{id}` | – | 204, or 404 |
| POST | `/api/v1/projects/{id}/assets` | `{"kind", "filename", "mime_type", "size_bytes"}` | 201, asset |
| GET | `/api/v1/projects/{id}/assets` | `?limit=20&offset=0` | `{items, total, limit, offset}` |

Project fields: `id` (UUID), `title` (1–120 characters), `description` (optional,
max 2000), `created_at`, `updated_at`.
Asset fields: `id`, `project_id`, `kind` (`image` | `audio` | `video`),
`filename`, `mime_type`, `size_bytes` (> 0), `created_at`.

Errors always have the same shape:

```json
{"error": {"code": "PROJECT_NOT_FOUND", "message": "Project not found", "details": {"project_id": "..."}}}
```

Status codes: 422 validation, 404 not found, 503 database unavailable or too slow.
Codes are stable; do not rename them without an Issue.

## Setup on Windows (PowerShell)

```powershell
cd server
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

## Setup on Linux (Arch)

```bash
cd server
python3.12 -m venv .venv
./.venv/bin/python -m pip install -r requirements-dev.txt
cp .env.example .env
```

Both systems use plain `python` commands; no shell script is required.

## Environment variables (`.env`)

| Name | Default in code | Meaning |
|---|---|---|
| `APP_ENV` | `local` | Environment label, for logs |
| `LOG_LEVEL` | `INFO` | Log level |
| `DATABASE_URL` | `sqlite+aiosqlite:///./hackstage.dev.db` | SQLAlchemy async URL. Production: `postgresql+asyncpg://user:pass@host:5432/db` |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma separated allowed origins |
| `DB_TIMEOUT_SECONDS` | `5` | Deadline for one database call |
| `DB_ECHO` | `false` | Print SQL to the log |

`.env` is git-ignored. Only `.env.example` with dummy values is committed.
For a local run without a database server, keep the SQLite `DATABASE_URL`.

## Run

```powershell
cd server
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Open `http://127.0.0.1:8000/docs`.

With PostgreSQL, create the database first, then run the migration:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
```

To go back to an empty schema:

```powershell
.\.venv\Scripts\python.exe -m alembic downgrade base
```

Run migrations only against a local or disposable database. The
`hackstage.dev.db` SQLite file that Alembic creates is git-ignored.

## Test

```powershell
cd server
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
```

Tests build their own temporary SQLite database, so they never touch a real one.

## Layout and rules

```
server/app/
  main.py              app factory, routers, CORS, lifespan (opens and closes the engine)
  core/config.py       Settings from env / .env
  core/logging.py      JSON logs with a request id
  core/errors.py       AppError + handlers, one error shape
  db/base.py           declarative base
  db/session.py        async engine, session factory, get_session dependency
  modules/health/      router
  modules/projects/    router (transport) -> service (rules) -> store (SQL)
server/migrations/     Alembic env and versions
server/tests/          pytest + httpx AsyncClient
```

- A module never imports another module's internals; shared code lives in `core/` or `db/`.
- Routers validate, decode and encode only. They never run SQL.
- All queries are parameterized SQLAlchemy expressions.
- Each database call has an explicit deadline; a slow database returns 503.
- The contract is the OpenAPI schema. Field renames need an Issue.

## Notes for this task

- The kit baseline names Go; this project's backend is Python, by Captain decision.
  The Go-specific rules are applied in Python form: explicit timeouts instead of
  `context.Context`, `ruff format` + `ruff check` instead of `gofmt` + `go vet`,
  no background workers in this task, and no race detector (not applicable).
- The repository also holds an older `backend/` service from the pre-event scaffold.
  This folder (`server/`) is the lane-backend service and does not import it.
