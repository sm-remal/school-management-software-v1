# Frontend Context — School Management System ERP

**Purpose:** Persistent implementation guide for developers and coding agents working in `frontend/`.

**Project:** School Management System Education Family School ERP  
**Frontend:** Next.js App Router, TypeScript, Tailwind CSS v4, Shadcn UI  
**Backend boundary:** `../backend`, versioned Express API under `/api/v1`

Read this file, `../backend/CONTEXT.md`, `../Markajul_Furkan_README.md`, and `AGENTS.md` before making code changes.

---

## 1. Current Workspace

```text
frontend/
├── src/
│   ├── app/                 # Next.js routes, layouts, metadata, composition only
│   ├── components/ui/       # Shadcn primitives only
│   ├── features/            # Feature-owned code
│   └── lib/                 # Shared non-feature utilities
├── public/
├── components.json           # Shadcn configuration
├── next.config.ts
├── package.json
└── FRONTEND_CONTEXT.md
```

Current route groups:

```text
src/app/
├── (public-group)/
├── (auth-group)/
│   ├── signin/              # /signin
│   ├── signup/              # /signup
│   ├── forgot-password/     # /forgot-password
│   └── reset-password/      # /reset-password
└── (dashboard-group)/
```

Route groups do not appear in URLs.

---

## 2. Technology Decisions

- Next.js App Router + TypeScript
- Tailwind CSS v4
- Shadcn UI, configured through `components.json`
- Radix-based Shadcn components
- Phosphor icon library
- npm with `package-lock.json`
- Import alias: `@/*` maps to `src/*`

Available commands, from `frontend/`:

```text
npm run dev
npm run lint
npm run typecheck
npm run build
npm run start
npm run test
npm run test:watch
npm run test:coverage
```

`typecheck` must run `next typegen` before `tsc --noEmit`, so deleted or renamed routes do not leave stale generated type references.

---

## 3. Feature-Based Architecture

Keep routes thin. Business ownership belongs to `src/features/<feature>`.

```text
features/<feature>/
├── client/                  # Browser-only hooks, interactive forms, query hooks
├── server/                  # Server actions and server-side API adapters
├── components/              # Feature presentation components
├── schemas/                 # Validation schemas safe to share where appropriate
├── types/                   # Feature-owned types
└── index.ts                 # Small, intentional public feature API
```

Rules:

- `src/app` contains routing, layouts, metadata, and route composition only.
- A feature must not import another feature's internal file. Import only its public `index.ts` exports.
- `components/ui` is reserved for generated/maintained Shadcn primitives.
- Put cross-feature UI in `components/shared` only after a real reuse need exists.
- Do not create empty generic folders merely to match a diagram.
- Add a business feature only after its backend module/workflow is approved.

Current feature: `features/auth`.

Future features, when approved: `branches`, `roles-permissions`, `academic-setup`, `students`, `fees`, and others from the requirements baseline.

---

## 4. Server and Client Boundary

Next.js components are Server Components by default.

### Server-side code

- Put server actions, cookie/session helpers, and server-side API adapters in `features/<feature>/server`.
- Server implementation files must begin with `import "server-only"`.
- Keep private environment variables, backend credentials, and server cookies on this side.
- Never re-export server-only modules from a barrel that client code imports.

### Client-side code

- Use `"use client"` only for browser interaction, React hooks, form state, modals, client query state, or browser APIs.
- Put those files in `features/<feature>/client`.
- Client code must never import server-only modules, private environment variables, backend credentials, Prisma, or server cookie helpers.

### Shared code

- Keep pure types, constants, and safe validation utilities free of Node-only and browser-only imports.
- Do not put sensitive values in shared modules.

---

## 5. Security and Multi-Branch Rules

- The frontend is never the authorization source of truth.
- Backend Express middleware enforces authentication, permissions, sessions, and branch scope.
- Frontend role/permission visibility is for usability only; hidden navigation is not security.
- Never treat frontend-selected `branchId`, `userId`, role, permissions, fee data, approval state, or entity ownership as trusted.
- API calls must use the backend's `/api/v1` boundary. Do not hard-code production URLs, credentials, tokens, or secrets.
- Do not expose refresh tokens, private cookies, reset tokens, or personal data in client logs, UI state, query strings, or error messages.
- Branch-owned lists, details, downloads, exports, and mutations must rely on backend-derived branch scope.

---

## 6. Styling and Shadcn Rules

- Global design tokens live in `src/app/globals.css`.
- Use the existing CSS variables through Tailwind semantic classes such as `bg-background`, `bg-card`, `text-muted-foreground`, and `border-border`.
- Do not hard-code repeated brand colors in feature components when a semantic token exists.
- Use Shadcn primitives from `@/components/ui/*`; do not modify generated primitives without a documented reason.
- The current baseline uses system font stacks to keep production builds independent of Google Fonts network access.
- Bengali/local font selection, licensing, local assets, and rendering validation are a dedicated UI-system task. Do not silently add an external font dependency.

---

## 7. Backend Integration Boundary

The backend currently provides an Express API foundation with `/api/v1`, authentication/session lifecycle, permission middleware, branch-access middleware, audit service, and security integration tests.

The frontend uses a public, environment-configured API base URL, a typed API client, normalized API errors, and TanStack Query for server state.

- Keep session/cookie behavior aligned with backend CORS and CSRF decisions.
- Preserve backend status/error envelopes and never duplicate authorization rules in the browser.
- The current login/refresh response includes only identity and password-change status. Do not add role, permission, or branch assumptions to frontend state until an approved backend contract supplies them.

Do not implement login, signup, password reset, dashboard access, or a branch selector as if the backend workflow is already complete. Confirm the API contract first.

---

## 8. Current Scope and Pending Work

Completed frontend foundation:

- Next.js workspace and production build baseline
- TypeScript, Tailwind, ESLint, Shadcn configuration
- Route groups and valid auth-route placeholders
- Feature-based auth foundation and server/client boundary documentation
- UI-system baseline: semantic tokens, shared states, accessibility conventions, and Bengali font handoff plan
- Typed API client, response/error normalization, and TanStack Query foundation
- Sign-in UI, in-memory session lifecycle, and expiry handling for existing auth endpoints
- Protected dashboard shell, authenticated-route UX gate, and permission-aware navigation foundation
- Vitest, React Testing Library, and targeted auth/dashboard behavior tests

Not implemented yet:

- Licensed local Bengali font asset and rendering validation
- Approved signup, forgot-password, and reset-password workflows
- Additional approved dashboard navigation entries tied to real module permissions
- Branch selector
- Feature forms, dashboards, data tables, and all ERP business screens
- Wider feature, accessibility, and end-to-end test coverage

---

## 9. Required Workflow for Every Change

1. Read this file, `AGENTS.md`, backend context, and relevant approved requirements.
2. Inspect the current implementation before changing it.
3. State scope, affected files, server/client implications, API impact, authorization impact, and risks.
4. Implement only the requested small task.
5. Keep Server and Client Component boundaries explicit.
6. Run the relevant checks:

   ```text
   npm run lint
   npm run typecheck
   npm run build
   ```

7. Report actual results only, including any pending client decision or deployment risk.

Never add a dependency, external service, business rule, permission rule, or client-side security bypass without documented need and approval.

---

## 10. Deployment Notes

Deployment target is cPanel Node hosting, subject to provider capability.

- Confirm the cPanel Node.js version supports the installed Next.js release.
- Use `npm run build` then `npm run start` for production.
- Confirm subdomain/reverse-proxy setup, build memory, environment configuration, and persistent Node process support before release.
- Do not assume Docker, Redis, root access, or persistent background workers are available.
