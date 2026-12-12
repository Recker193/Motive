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

## Project structure

- `src/main.tsx` — app entry
- `src/App.tsx` — root component (currently a minimal Motive shell)
- `src/index.css` — Tailwind CSS entry
- `vite.config.ts` — Vite config (React, Tailwind, `@` alias, ports)
- `tsconfig*.json` — TypeScript configs

## Deferred dependencies

Intentionally not installed yet: routing (e.g., TanStack Router), server state (e.g., TanStack Query), state management (e.g., Zustand), form libraries, animation libraries, rich-text editors, media/timeline libraries, icon libraries, test runners (Vitest/Playwright). Add when the corresponding features are implemented.
