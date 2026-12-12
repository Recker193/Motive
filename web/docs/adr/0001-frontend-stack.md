# ADR 0001: Frontend stack foundation

## Status

Accepted

## Context

Motive requires a React + TypeScript frontend on Bun, with Tailwind CSS configured, and a clean base for future features (routing, server state, forms, animation, rich text, media/timeline, icons, testing). Better-T-Stack was evaluated but would add a monorepo/turborepo structure and unnecessary backend pieces, so a minimal Vite + React + TypeScript SPA foundation was chosen.

## Decision

- Use Vite as the build/dev server (verified version 8.4.2).
- Use React 19 with the automatic JSX runtime.
- Use TypeScript 5.9 (required by typescript-eslint compatibility).
- Use Tailwind CSS 4 via the `@tailwindcss/vite` plugin.
- Use ESLint 10 with flat config (`@eslint/js`, `typescript-eslint`, `eslint-plugin-react`, `eslint-plugin-react-hooks`).
- Keep the project as a single-package Vite SPA; no monorepo, no backend.
- Defer routing, server state, state management, forms, animation, rich text, media/timeline, icons, and test runners.

## Consequences

- The repo is ready for application-shell work.
- Feature-specific libraries must be added when their features are implemented.
