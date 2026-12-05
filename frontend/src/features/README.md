# Feature Ownership

Each business feature owns its UI, server adapters, client hooks, validation schemas, types, and public exports.

```text
features/<feature>/
├── client/       # browser-only code; use "use client" only when necessary
├── server/       # server actions/adapters; import "server-only"
├── components/   # feature presentation components
├── schemas/      # safe shared validation schemas
├── types/        # feature-owned types
└── index.ts      # intentionally small public feature API
```

Do not import another feature's internal files. Import only its public `index.ts` exports. Shared Shadcn primitives belong in `src/components/ui`; application-wide reusable components belong in `src/components/shared` when they are needed.
