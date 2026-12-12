# Disclosure Log — Hackstage

Keep this file current as work happens (skill `disclosure-logging`). One row per item,
added in the same PR that introduces the item. "Unknown" licence means the item is not
used until resolved. No secrets, credentials or private-path content in this file.

## A. Libraries and open-source components

Rows below were added with the backend lane foundation (`server/`).

| Name | Version | Source (registry/URL) | Licence | How used | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|
| FastAPI | 0.168.0 | PyPI `fastapi` | MIT | Web framework for the API | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| Uvicorn | 0.56.0 | PyPI `uvicorn[standard]` | BSD-3-Clause | ASGI server that runs the app | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| Pydantic | 2.14.4 | PyPI `pydantic` | MIT | Request/response validation at the boundary | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| pydantic-settings | 2.16.4 | PyPI `pydantic-settings` | MIT | Typed settings from environment / `.env` | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| SQLAlchemy | 2.0.59 | PyPI `SQLAlchemy[asyncio]` | MIT | ORM and async engine, parameterized queries | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| Alembic | 1.20.1 | PyPI `alembic` | MIT | Schema migrations, including a downgrade | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| asyncpg | 0.32.0 | PyPI `asyncpg` | Apache-2.0 | PostgreSQL driver for the main database | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| aiosqlite | 0.22.1 | PyPI `aiosqlite` | MIT | SQLite driver for local development and tests | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| pytest | 9.2.0 | PyPI `pytest` | MIT | Test runner | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| HTTPX | 0.29.0 | PyPI `httpx` | BSD-3-Clause | `AsyncClient` used by the API tests | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| Ruff | 0.17.7 | PyPI `ruff` | MIT | Formatter and linter (`ruff format`, `ruff check`) | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| Starlette | 1.10.0 | PyPI `starlette` (dependency of FastAPI) | BSD-3-Clause | ASGI toolkit under FastAPI | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| AnyIO | 4.16.0 | PyPI `anyio` (dependency of Starlette) | MIT | Its pytest plugin runs the async tests | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |
| greenlet | 3.5.6 | PyPI `greenlet` (dependency of SQLAlchemy asyncio) | MIT | Required by SQLAlchemy's async bridge | lane-backend foundation | Freebuff (for Math078) | 2026-12-12 |

## B. Datasets

| Name | Source | Licence / terms | What part is used | Personal data? (yes/no) | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|
| — | — | — | No dataset used in this task | — | — | — | — |

## C. Third-party assets (images, audio, video, fonts, icons, models)

| Asset | Source | Licence | Attribution required? | Where used | Added in PR | Added by | Date/time |
|---|---|---|---|---|---|---|---|
| — | — | — | — | No third-party assets in this task | — | — | — |

## D. AI tools used

| Tool | Version/model (if shown) | Account owner (team member) | Used for | Terms checked? (yes/no) |
|---|---|---|---|---|
| Freebuff (backend agent) | version shown by client: not recorded | Math078 | Writing the `server/` foundation: app factory, modules, migration, tests, README | not checked by the agent |

## E. AI-generated and AI-assisted parts

| Part (file, module, asset, text) | Generated / Assisted | Tool | Human reviewer | Labelled in product/slides/video? | PR | Date/time |
|---|---|---|---|---|---|---|
| `server/` Python code, migration, tests, README and this log's rows | Generated | Freebuff | pending (lane owner to review) | no user-facing output in this task | lane-backend foundation | 2026-12-12 |

## F. Pre-event material (ideas, sketches, research, process documents)

| Item | Type | Created before event? | In delivery repository? (yes/no) | Notes |
|---|---|---|---|---|
| — | — | — | — | None added by this task |

## G. Disclosure text (draft for submission)

> Hackstage was built during HACKSTAGE 2026 by the team. It uses the following libraries and
> open-source components: FastAPI, Uvicorn, Pydantic, pydantic-settings, SQLAlchemy, Alembic,
> asyncpg, aiosqlite, pytest, HTTPX, Ruff, Starlette, AnyIO, greenlet (licences in section A).
> Datasets: none. Third-party assets: none. AI tools: Freebuff. AI-generated parts: the `server/`
> backend foundation. AI-assisted parts: to be completed. Pre-event ideas and research: to be
> completed.
