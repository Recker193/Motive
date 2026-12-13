# Hackstage backend

FastAPI + SQLite foundation for an artist app. It supports accounts, projects,
uploads, mock image/music/video generation, a public feed and likes.

## Requirements

- Windows 10 or 11
- Python 3.11 or newer
- No database server is needed; SQLite is used by default.

## Install on Windows

Open PowerShell in the project folder and run these commands.

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

This project needs Python 3.11 or newer. The example uses 3.12. If `py` does
not list 3.12, use another installed 3.11+ version, for example
`py -3.11 -m venv .venv`. You can also use `python -m venv .venv` when `python`
is the standard python.org installation.

For Command Prompt (cmd.exe), replace `Copy-Item .env.example .env` with:

```bat
copy .env.example .env
```

Make a secret key with the command below. In `.env`, remove the `#` in front of
`JWT_SECRET_KEY=` and paste the key after it. Never commit `.env`.

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
```

## Create demo data

```powershell
.\.venv\Scripts\python.exe seed.py
```

The seed script is safe to run more than once. It creates:

- demo user: `demo`
- password: `demo1234`
- two projects
- one mock image, one mock music file and one mock video file
- two public posts and one like

The tables are created with `Base.metadata.create_all()`, which never changes an
existing table. After a model change (for example the asset `origin` and
`parent_asset_id` columns), **delete `backend/hackstage.db` and rerun
`seed.py`**; the database and storage files are demo data only.

## Run the API

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Open <http://localhost:8000/docs>.

The database file is `backend/hackstage.db`. Uploaded and generated files are
in `backend/storage/`.

If the PowerShell window blocks the virtual environment, use the full python
path shown above (`.\.venv\Scripts\python.exe`), or activate it with:

```powershell
.\.venv\Scripts\Activate.ps1
```

## Render engine

The project render and palette routes call the local Rust engine over HTTP. The
engine is a separate process; start it first from `engine/` with
`cargo run --release`. Point the backend at another address with `ENGINE_URL` in
`.env` (default `http://127.0.0.1:8787`).

| Method | Path | Body | Result |
|---|---|---|---|
| `POST` | `/api/v1/projects/{id}/render` | The engine's render request. An image layer may use `"asset_id": N` instead of base64. | Stores the returned PNG as an asset with `origin` `engine` and the reference asset as `parent_asset_id`. |
| `POST` | `/api/v1/projects/{id}/palette` | `{"asset_id": N, "count": 5}` | `{"colors": ["#...", ...]}` from the engine. |

Uploads accept an optional form field `origin`. It defaults to `artist`; the
web UI sends `origin=engine` for the motion GIF that comes back from the engine.
`ai` is refused because only the generation endpoints may create AI assets.
Uploads also accept `parent_asset_id`: the parent must belong to the same
project and the same owner, otherwise the API answers `404 asset_not_found`.

`.svg` is **not** a normal upload type. Engine vector output is saved through
`POST /api/v1/projects/{id}/assets/text` (JSON `{"filename", "content",
"parent_asset_id"}`), which stores the source as a `text` asset with
`text/plain`. The Design studio uses this and says the SVG was stored as text.

Only the project owner can use them, and an `asset_id` must belong to that same
project. An SVG reference returns `422 asset_not_raster` because the engine only
decodes PNG, JPEG and WebP (the mock image generator returns SVG, so rasterise or
upload a raster file first). If the engine is not running the API answers
`503 engine_unavailable`; engine validation errors keep the engine's message and
code.

## Try it in /docs

1. Call `POST /api/v1/auth/login` with:

   ```json
   {"username": "demo", "password": "demo1234"}
   ```

2. Copy `access_token` from the response.
3. Click **Authorize** at the top of /docs, paste the token, and click
   **Authorize**. Do not add the word `Bearer`.
4. Call `GET /api/v1/auth/me` to check the token.
5. Call `POST /api/v1/projects`. Use `"type": "image"`, `"music"`, `"video"` or
   `"mixed"`.
6. Call `POST /api/v1/projects/{project_id}/assets` and choose an image, audio
   or video file.
7. Call `POST /api/v1/generate/image` with:

   ```json
   {
     "project_id": 3,
     "prompt": "A rainy neon street",
     "options": {}
   }
   ```

   Use `/generate/music` or `/generate/video` for the other kinds.
8. Call `POST /api/v1/posts` with `asset_id`, a `caption`, and
   `"visibility": "public"`.
9. Call `GET /api/v1/feed` to read public posts. A logged-in token is optional;
   it adds `liked_by_me`.
10. Call `POST /api/v1/projects/{project_id}/palette` with
    `{"asset_id": 1, "count": 5}` (engine must be running).
11. Call `POST /api/v1/projects/{project_id}/render` with a render body; the UI
    sends one in the same shape. Use `asset_id` for the reference image.
12. Call `POST /api/v1/posts/{post_id}/like` and
    `DELETE /api/v1/posts/{post_id}/like`.

### Mock generation

The mock provider runs locally and makes no paid API calls:

- images: an SVG placeholder with the prompt
- music: a short WAV tone, 3 seconds by default. Set
  `"options": {"duration": 5}` for another length (1 to 10).
- video: a text placeholder with an `.mp4` name. It is not playable video.

To use a real AI service later, add a class that implements
`GenerationProvider.generate()` in `app/services/generation.py`, then add it to
the provider map. The routers do not change.

## Organiser, chat, subscription and archive routes

All under `/api/v1`. Sign-in is required except where noted.

| Area | Routes |
|---|---|
| Folders, tags, search | `/projects/{id}/folders`, `/folders/{id}`, `/projects/{id}/files?q=&kind=&tag=&folder=`, `/assets/{id}/organise`, `/assets/{id}/classify`, `/projects/{id}/organise` |
| Tasks | `/projects/{id}/tasks`, `/tasks/{id}`, `/tasks/reminders`, `/tasks/{id}/dismiss`, `/projects/{id}/assignments` |
| Quick chat | `POST /chat` (Claude tool loop; `ANTHROPIC_API_KEY` in `.env`, otherwise 503 `chat_not_configured`; model from `CHAT_MODEL`) |
| Subscription | `GET /plans` (public), `/subscription`, `POST /subscription/checkout` (demo, no payment), `POST /subscription/cancel` |
| Account | `DELETE /users/me` with `{"password"}`: deletes the user, projects, files on disk, tasks, folders and subscription (204; 403 on a wrong password) |
| Tools archive | `GET /archive` (public; Pro entries are returned without their notes unless the caller has an active Pro plan) |

The organiser and subscription data live in their own tables (`Base.metadata.create_all` creates them; there are no migrations).
Chat tests use a fake Claude client, so `pytest` needs no key and makes no network calls.

## Run the tests

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

The tests use a temporary SQLite database and temporary storage folder. They do
not touch your development database.

## API rules

All routes use the `/api/v1` prefix.

Every error has this shape:

```json
{"detail": "Project not found.", "code": "project_not_found"}
```

List routes use `?limit=20&offset=0`. The maximum limit is 100.

Users can read and change only their own projects. An asset file is available to
its owner. Other visitors can read it only when it is in a public post.

CORS allows `http://localhost:5173` by default. Add more origins in `.env` as a
comma-separated list.

## Project layout

```text
backend/
  app/
    main.py             app factory, CORS, routers, startup
    config.py           settings from .env
    database.py         engine, session, Base, get_db
    models/             User, Project, Asset, Post, Like
    schemas/            Pydantic v2 request/response models
    routers/            auth, users, projects, assets, generate, posts
    services/           storage, generation, auth, project access
    core/               security and error handlers
  storage/              local uploads and generated files
  tests/                pytest tests
  seed.py               demo data
  requirements.txt
  .env.example
  README.md
```

## Switch to PostgreSQL

1. Install a driver: `pip install "psycopg[binary]"`.
2. Set `DATABASE_URL` in `.env`, for example:
   `postgresql+psycopg://hackstage:password@localhost:5432/hackstage`.
3. Start the app. Tables are created on startup.

The models use standard SQLAlchemy types and no SQLite-only database features.

## Switch to S3 later

`app/services/storage.py` defines the `StorageService` interface. Add an
`S3StorageService` with the same methods (`save`, `resolve`, `delete`,
`ensure_root`), then return it from `get_storage_service()`. The file endpoint
uses `FileResponse` today; an S3 version would stream the object instead.
