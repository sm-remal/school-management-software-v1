# Frontend Architecture

## Route layer

`src/app` is only for Next.js routing, layouts, metadata, route groups, and route composition. It must not contain business API calls, persistent client state, or feature business logic.

```text
app/
├── (public-group)/
├── (auth-group)/
├── (dashboard-group)/
├── layout.tsx
└── page.tsx
```

Route groups do not change the public URL. Auth routes currently resolve as `/signin`, `/signup`, `/forgot-password`, and `/reset-password`.

## Feature layer

Business code lives in `src/features/<feature>`. A feature owns its components, client code, server code, schemas, types, and deliberately small public exports. The first feature is `features/auth`.

```text
features/auth/
├── client/
├── server/
├── components/
├── schemas/
├── types/
└── index.ts
```

Future features should be added only when their backend module/workflow is approved: `branches`, `roles-permissions`, `academic-setup`, `students`, and so on.

## Server and client boundary

- A component is a Server Component by default. Use `"use client"` only for browser interaction, hooks, form state, or client-side query state.
- Files in `features/<feature>/server` must use `import "server-only"` when server implementation is added.
- Client files must never import server-only code, private environment variables, cookies, or credentials.
- Server modules must not be re-exported through a barrel imported by client code.
- Browser-side permission visibility is UX only. The Express API remains the authorization and branch-scope enforcement point.

## Shared code

`src/components/ui` is reserved for Shadcn primitives. `src/components/shared` is for cross-feature application components when needed. `src/lib` holds non-feature utilities; split it into `lib/client`, `lib/server`, and `lib/shared` only when real code needs each boundary—do not create empty generic folders.

## Current boundary

This section first described the early foundation, which had placeholder pages only. Since then, sign-in, sessions, the protected dashboard shell and navigation, and every module page have been built; see [HANDOVER_CHECKLIST.md](HANDOVER_CHECKLIST.md) for the state on 2026-12-01. Sign-up, forgot-password and reset-password are still placeholders ([AUTHENTICATION_UI.md](AUTHENTICATION_UI.md)).
