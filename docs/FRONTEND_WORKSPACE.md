# Frontend Workspace

## Scope

Phase 3, Task 3.1 adds `frontend/`, an independent Next.js App Router workspace for the School Management System ERP. It uses TypeScript, Tailwind CSS v4, ESLint, npm, and a `src/` directory.

This task deliberately does not add a dashboard, authentication UI, role-aware navigation, API client, data-fetching library, component library, or business module screen. Those are separate roadmap tasks.

## Commands

Run these commands from `frontend`:

```text
npm run dev
npm run lint
npm run build
npm run start
```

The production process is `npm run build` followed by `npm run start`. The cPanel provider must support the Node.js version required by the selected Next.js release and allow a persistent Node application process. Confirm the provider's Node version, application root, startup command, reverse-proxy/subdomain setup, and build-time memory limit before deployment.

## Backend boundary

The frontend is intentionally independent from `backend/`. The later API client task will target the backend's versioned `/api/v1` boundary through environment configuration; no API URL, credential, or secret is hard-coded in this workspace.

## Font boundary

The baseline avoids build-time Google font downloads so local and cPanel builds are reproducible without an external font fetch. Bengali font selection, licensing, local font assets, and rendering tests are deferred to Phase 3, Task 3.2.
