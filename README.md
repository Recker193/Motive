# Motive

Integrated content-production platform frontend.

## Stack

- React 19 (automatic JSX runtime)
- TypeScript 5.9
- Vite 8 (dev server and production build)
- Tailwind CSS 4 (via `@tailwindcss/vite`)
- Bun (package manager / runtime)
- ESLint 10 with flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-react`, `eslint-plugin-react-hooks`)

## Commands

- `bun install` — install dependencies (updates `bun.lock`)
- `bun run dev` — start the Vite dev server (http://localhost:5173)
- `bun run build` — type-check (`tsc -b`) and production build
- `bun run lint` — run ESLint
- `bun run preview` — preview the production build (http://localhost:4173)

## Environment

Copy `.env.example` to `.env` and adjust as needed. `.env` is git-ignored.

## Project structure

- `src/main.tsx` — app entry
- `src/App.tsx` — root component with providers and routing
- `src/index.css` — Tailwind CSS entry with design tokens
- `src/components/ui/` — reusable UI primitives (Button, Dialog, Input, etc.)
- `src/lib/` — utility functions and hooks (cn, format, usePageTitle, useDialogElement)
- `src/providers/` — React context providers (Preferences, Toast, Projects)
- `src/app/` — app furniture (BrandMark, PageHeader, Sidebar, AppShell, ErrorBoundary, etc.)
- `src/features/dashboard/` — dashboard page
- `src/features/projects/` — projects feature (types, templates, pages, components)
- `src/features/settings/` — settings page
- `vite.config.ts` — Vite config (React, Tailwind, `@` alias, ports)
- `tsconfig*.json` — TypeScript configs
