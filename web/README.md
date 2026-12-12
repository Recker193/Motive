# Motive

Integrated content-production platform frontend.

## Stack

- React 19 (automatic JSX runtime)
- TypeScript 5.9
- Vite 8 (dev server and production build)
- Tailwind CSS 4 (via `@tailwindcss/vite`)
- Bun (package manager / runtime)
- ESLint 10 with flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-react`, `eslint-plugin-react-hooks`)

This project lives in `web/` of the Motive repository; run every command below from `web/`.

## Commands

- `bun install` — install dependencies (updates `bun.lock`)
- Without Bun: `npm install --no-package-lock --legacy-peer-deps` (npm needs the flag because
  `eslint-plugin-react` 7.37.5 still declares an ESLint ≤ 9 peer; the `--no-package-lock` keeps
  `bun.lock` the only lockfile). Then use `npm run …` for the same scripts.
- `bun run dev` — start the Vite dev server (http://localhost:5173)
- `bun run build` — type-check (`tsc -b`) and production build
- `bun run lint` — run ESLint
- `bun run preview` — preview the production build (http://localhost:4173)

## Environment

Copy `.env.example` to `.env` and adjust as needed. `.env` is git-ignored.

| Variable | Default | Meaning |
| --- | --- | --- |
| `VITE_APP_NAME` | `Motive` | Shown in the document title |
| `VITE_API_BASE_URL` | `/api/v1` | Backend base URL; the dev server proxies `/api` to `127.0.0.1:8000` |
| `VITE_ENGINE_BASE_URL` | `/engine` | Rust engine base URL; the dev server proxies `/engine` to `127.0.0.1:8787` and strips the prefix |

## Running the demo

The demo needs three processes:

1. Rust engine — `cargo run --release` in the engine crate (port 8787). Health: `curl http://127.0.0.1:8787/health`.
2. Backend — `uvicorn app.main:app --port 8000` after seeding the demo user (`python seed.py`, `demo` / `demo1234`).
3. This app — `bun run dev` (or `npm run dev`), then open http://localhost:5173.

If a service is down the UI shows an error banner with a **Check services** button that probes
both URLs and names the one that is missing.

## Brand

Motive's identity is amber (`#FFAD00`) and ember (`#FF7A45`) on an ink-brown ground
(`#2A1B12` / `#3E2A1C`), with cream type (`#FFF7E6`). The tokens are declared once in
`src/index.css` under `@theme` and reused by `src/components/ui.tsx`; the mark, wordmark and
footer live in `src/components/Brand.tsx`, and `public/favicon.svg` is the same mark.

## Demo flow (five steps)

1. **Idea** — one sentence creates a backend project and seeds a deterministic concept.
2. **Concept** — labelled **AI concept (mock)**; every field is editable and becomes the prompt.
3. **References** — generated through `POST /api/v1/generate/image`, or uploaded as PNG/JPEG;
   thumbnails are labelled AI mock / uploaded.
4. **Artwork** — palette from the selected reference (`POST /engine/v1/palette`), then a
   1080×1350 render (`POST /engine/v1/render`) with the reference image layer, an accent rule in
   palette colour 2 and the concept title as a text layer.
5. **Refine & export** — edit title, filter and accent, re-render, step back through the version
   list, then export the PNG plus `motive-lineage.json` (lineage is also shown on screen).

The frontend talks to the engine directly until the backend exposes `/render`; those two calls
are marked `shortcut:` in `src/lib/api.ts`.

## AI assistance

This demo flow was written with OpenCode as an AI-assisted pair: the concept generator is a local
mock (no model is called), and all third-party packages are the ones already listed in the stack.

## Project structure

- `src/main.tsx` — app entry
- `src/App.tsx` — the five-step demo flow and app chrome
- `src/components/ui.tsx` — buttons, panels, badges, text fields, stepper, error banner
- `src/components/Brand.tsx` — mark, wordmark, footer
- `src/lib/api.ts` — typed fetch wrapper for the backend and the engine
- `src/lib/mockConcept.ts` — deterministic concept stand-in
- `src/lib/raster.ts` — canvas rasterising (SVG/upload → PNG data URL)
- `src/lib/lineage.ts` — versions, lineage file, downloads
- `src/index.css` — Tailwind entry and brand tokens
- `public/favicon.svg` — Motive mark
- `vite.config.ts` — Vite config (React, Tailwind, `@` alias, ports, dev proxy)
- `tsconfig*.json` — TypeScript configs

## Deferred dependencies

Intentionally not installed yet: routing (e.g., TanStack Router), server state (e.g., TanStack Query), state management (e.g., Zustand), form libraries, animation libraries, rich-text editors, media/timeline libraries, icon libraries, test runners (Vitest/Playwright). Add when the corresponding features are implemented.
