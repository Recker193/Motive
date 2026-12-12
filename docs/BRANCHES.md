# Branches and who made them

Lanes follow the team split: **frontend** branches are `frontend/00x`; every other branch belongs to the **backend / engine / integration** side. The "git identity" column is what `git log` records. It is not proof of who typed the code: several identities committed work that an AI coding assistant helped write, and every such part is listed in `delivery/DISCLOSURE_LOG.md`.

All times are 12 Dec 2026.

## Frontend lane

| Branch | Git identity | Last commit | What it holds |
|---|---|---|---|
| `frontend/001-stack-foundation` | Recker193 | 11:53 | React + Vite + Tailwind foundation, yellow/tangerine/wood-brown theme. Fully contained in every later frontend branch. |
| `frontend/002-demo-flow` | Recker193 | 13:59 | App shell, routing, dashboard, projects, settings, media, scripts, timeline pages. Merged `main` in. |
| `frontend/003-visual-motion` | Recker193 | 16:13 | Landing page, 5-layer parallax, three 3D scenes, workspace orientation. Source for the landing page. |

Order: 001, then 002, then 003, each containing the one before it.

## Backend / engine / integration lane

| Branch | Git identity | Last commit | What it holds | Status |
|---|---|---|---|---|
| `backend-matei` | Math078 (Matei) | 06:39 (clock as recorded) | A separate `hackstage/` folder: a second FastAPI server with Alembic migrations, a small frontend, a PyTorch notebook (OCR/AI pipeline idea) and a Blender-MCP agent skill. 59 files. | **Not merged, by decision.** Not on the demo path. |
| `feat/rust-local-app` | PRSro | 16:34 | Rust engine (render, SVG, GIF, batch, palette, MCP tools including Blender), FastAPI backend, first web app. | Merged into `main`; contained in the branches below. |
| `feat/studios` | PRSro | 14:20 | First 2D / video studios, colour and typography libraries. | Contained in `feat/suite`. |
| `feat/suite` | PRSro | 15:09 | Suite shell with shelf, rotation, multi-select, ellipses on the 2D canvas. | Contained in `feat/engine-bridge`. |
| `feat/engine-bridge` | PRSro | 16:32 | Blender bridge workspace, Collaboration tab, video transitions (dip and wipe), Arrange panel (align, distribute, duplicate, rotate). Also carries the Gemini agent's video, sound and 3D work. | Contained in `feat/video-resolve`. |
| `feat/3d-studio` | PRSro | 16:24 | An earlier Clipchamp-style video studio and an older landing page. | **Superseded.** Conflicts with the current video editor and landing page. Do not merge. |
| `feat/combined` | PRSro (17 commits), Recker193 (5) | 18:47 | The frontend router app combined with the suite: engine gradients and textures, hero and prism 3D scenes, theme-live fix, sticky 2D preview, muted palettes. | Local only; fully contained in `feat/video-resolve`. |
| `feat/video-resolve` | PRSro (29 commits), Recker193 (5) | 19:09 | Everything above, plus the Resolve-style video workspace, direct timeline editing and undo/redo, Inkscape-style snapping and align, and `docs/PITCH.md`. | **The branch to merge.** Pushed; open a PR into `main`. |
| `main` | PRSro, Recker193, Math078 | 16:34 (origin) | The protected branch. Origin is behind `feat/video-resolve`. A local `main` also exists with two extra merge commits on the older suite-only line; do not push it. | Moves only by a reviewed PR. |

Order of containment (each holds the one before it):
`feat/studios` → `feat/suite` → `feat/engine-bridge` → `feat/combined` → `feat/video-resolve`, with `frontend/003-visual-motion` merged into `feat/combined`.

## Who did what, by area

| Area | Git identity | Notes |
|---|---|---|
| App shell, landing page, themes, parallax | Recker193 | Frontend lane (Captain). |
| Rust engine, MCP, Blender bridge, gradients and textures | PRSro | Engine and integration lane. |
| Backend API (auth, AI route, assets, projects) | PRSro, Math078 | Math078's separate `hackstage/` server is unmerged. |
| 2D editor: snapping, align, palettes, sticky preview | PRSro | Another agent (Freebuff) also edits the 2D studio in an unpushed local checkout, so expect a conflict in `Studios.tsx`. |
| Video editor, sound, 3D | PRSro | The Gemini agent worked on video, sound and 3D under the same identity. |
| Hero, prism and sequencer 3D scenes, landing polish | PRSro | Uses only `three` and its bundled `examples/jsm` add-ons. |

## Not in any branch

Uncommitted work in other local checkouts is not on any branch and will not reach the PR: the login pages and `AUTH.md` (`Motive-promo`), and smaller edits in `Motive-suite` and `Motive-palette`. Their authors have to commit and push them.
