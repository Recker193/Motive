# ADR 0002: App shell and routing implementation

## Status

Accepted

## Context

ADR 0001 deferred routing, server state, state management, forms, animation, rich text, media/timeline, icons, and test runners until their corresponding features were implemented. The application now requires a navigation shell, routing, core features (dashboard, projects, settings), and a complete demo flow. Better-T-Stack was previously evaluated but rejected due to monorepo/turborepo overhead; the project remains a single-package Vite SPA.

## Decision

- Use `react-router-dom` v7 for client-side routing ( BrowserRouter, Routes, Route, Outlet, useLocation, useNavigate, Link, lazy loading).
- Implement a complete app shell with responsive sidebar (desktop) and mobile drawer (native <dialog> via useDialogElement).
- Build core features: Dashboard, Projects (with grid/list toggle, search, filter), Create Project, and Settings pages.
- Use React Context for state management (PreferencesProvider, ToastProvider, ProjectProvider) with localStorage persistence.
- Build a reusable UI component library (Button, Dialog, Input, Select, Field, Card, Dropdown, NavItem, Badge, EmptyState, Spinner, LoadingState, Skeleton, PageLoading, Tooltip, SegmentedControl, Switch) using Tailwind CSS 4 tokens.
- Continue to defer server state (TanStack Query), advanced form libraries, animation libraries, rich-text editors, media/timeline libraries, and test runners until needed.
- Defer account sync and backend integration; the app runs entirely client-side with localStorage for now.

## Consequences

- The app has a fully functional navigation shell and routing system.
- Core demo flow is complete: users can create, view, edit status, and delete projects.
- Preferences (theme, accent, motion, display name, default view) persist across sessions with no light-mode flash.
- The UI component library provides a consistent design system using Tailwind CSS 4 tokens.
- The codebase is ready for future feature additions (editor, AI assistant, account sync).
- Supersedes the routing deferral in ADR 0001.
