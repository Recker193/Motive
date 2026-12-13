# Feature guide

Where each feature lives: in the web app, behind which route, and as which agent (MCP) tool. Routes marked *engine* are on the
Rust engine (`/engine/...` from the web app); *backend* routes are on the FastAPI server under `/api/v1`.

## Web app map

| Page | Path | What is there |
|---|---|---|
| Sign up, log in | `/signup`, `/login` | Create an account or sign in; both land in `/app`. Buttons on the landing page |
| Creative suite | `/app/suite` | The 2D, 3D, Video, Music, Promo, Publish and Settings apps. 2D has three tabs: **Design**, **Colour & Motion**, **Check & Ship** |
| Kits, files & chat | `/app/tools` | Brand-kit editor with live preview, file organiser, tasks, live previews, integrations; quick drop, reminders and the chat dock on every tab |
| Tools archive | `/app/archive` | Searchable list of open-source and paid creative tools; Pro entries unlock with a subscription |
| Pricing | `/app/pricing` | Plans and the demo checkout (no real payment) |
| Projects, Production, Media, Scripts, Timeline | `/app/...` | Project workspace pages |
| Terms, Privacy, Cookies | `docs/TERMS.md`, `docs/PRIVACY.md`, `docs/COOKIES.md` | Linked from the footer |

## Poster tools (engine)

| Feature | Route | MCP tool | In the UI |
|---|---|---|---|
| Layered render, SVG, GIF, batch, palette, filters | `POST /v1/render`, `/v1/svg`, `/v1/animate`, `/v1/batch`, `/v1/palette`, `/v1/filter` | `render_poster`, `export_svg`, `animate_poster`, `batch_render`, `extract_palette` | 2D Design, Colour & Motion, Promo |
| Seeded variants (6 layouts, kit-aware) | `POST /v1/variants` | `poster_variants` | Refine step |
| Poster check (off-canvas, contrast, size, margin, overlap) | `POST /v1/check` | `check_poster` | 2D > Check & Ship |
| Size pack (square, story, landscape, A4) | `POST /v1/resize` | `resize_poster` | 2D > Check & Ship |
| Boolean path operations | `POST /v1/boolean` | none | 2D Design |
| Animation templates (slide-up, slide-left, pop, zoom-in) | `template` field of `/v1/animate` | `animate_poster` | API and MCP only (the Colour & Motion tab sets motion per layer) |

## Brand kits (engine)

A kit has **3-6 colours with roles** (1-2 main, 2-4 secondary, 0-2 tertiary), plus `accent`, `subaccent`, `background`, `ink`, up to 5 `mood`
words and an optional `style` (allowed layouts, grade ranges). Seven read-only templates ship; your own are saved in `kits.json`.

| Feature | Route | MCP tool |
|---|---|---|
| List, save, delete | `GET/POST /v1/kits`, `DELETE /v1/kits/{id}` | `kit_list`, `kit_save`, `kit_delete` |
| Palette from one colour (5 schemes) | `POST /v1/kits/combine` | `palette_combine` |
| Brand-board preview (saved kit or unsaved draft) | `POST /v1/kits/preview` | `kit_preview` |
| Recolour a document from a kit | `POST /v1/kits/apply` | `kit_apply` |
| Variants in a kit's colours and style | `kit` field of `/v1/variants` | `poster_variants` |

## Integrations and previews

| Feature | Route | Notes |
|---|---|---|
| Plugin registry and outbound webhooks | `GET /v1/plugins`, `POST /v1/plugins/{id}/send` | Operator lists plugins in `plugins.json`; requests carry an id, never a URL (no SSRF) |
| Live previews from other apps | `POST/GET/DELETE /v1/previews`, `GET /v1/previews/{id}/image` | Bridges in `bridges/` (Krita, Inkscape, DaVinci Resolve, any app via `motive_push.py`) |
| Blender live link | Motive Bridge add-on (`blender/`) | `blender_*` MCP tools |
| 3D spatial understanding | `POST /v1/spatial`, `/v1/spatial/place`, `/v1/spatial/frame` | `blender_spatial`, `blender_place`, `blender_frame` |

Plugin webhooks, kit writes and previews are local-only: a hosted engine serves the stateless routes only (`MOTIVE_BIND`).

## Backend features (`/api/v1`)

| Feature | Routes | Notes |
|---|---|---|
| Accounts, projects, assets | `/auth/*`, `/projects`, `/projects/{id}/assets`, `DELETE /users/me` | JWT login, SQLite; Settings > Delete account removes everything of the user |
| File organiser | `/projects/{id}/folders`, `/projects/{id}/files`, `/assets/{id}/organise`, `/projects/{id}/organise` | Tags, folders, search, auto-organise |
| Tasks and reminders | `/projects/{id}/tasks`, `/tasks/reminders`, `/tasks/{id}/dismiss` | Reminders are polled by the UI |
| Quick chat and assignment maker | `POST /chat`, `POST /projects/{id}/assignments` | Needs `ANTHROPIC_API_KEY`; without it they answer 503 `chat_not_configured` |
| Subscription | `/plans`, `/subscription`, `/subscription/checkout`, `/subscription/cancel` | Demo checkout, no payment |
| Tools archive | `GET /archive?q=&pricing=&category=` | Pro entries come back with their notes removed unless the caller has an active Pro plan |
| Concept and AI assist | `/generate/concept`, `/ai/assist` | Uses the user's key when sent per request |

## Tools archive data

`Hackstage backend Freebuff/backend/app/data/archive.json`. Each tool has `pricing` (open-source, freemium, paid), `tier` (free or pro),
`licence`, `url`, `summary`, `use`, `setup`, `verified` and optionally `bridge`. `verified` means the licence was matched against the
project's GitHub licence field or a search result on the file's `checked_on` date, not read from the licence file; confirm before relying on
one. Everything in the archive is installed and run by the user, never bundled by Motive.
