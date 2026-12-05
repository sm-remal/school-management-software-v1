# Permission Middleware

## Purpose

Task 2.6 adds `authorize` in `backend/src/middlewares/authorize.ts`. It enforces the approved, code-based permission catalogue after `authenticate` has established the user identity.

Use it on a protected route in this order:

```ts
router.get("/users", authenticate, authorize("users.read"), controller);
```

`authorize` requires every permission passed to it. A missing identity receives `401 AUTHENTICATION_REQUIRED`; an authenticated identity that lacks any required permission receives `403 PERMISSION_DENIED`. Permission declarations that are empty or absent from the catalogue are rejected during application setup.

## Data access and scope boundary

The middleware reads role grants through Prisma: `UserRole -> RolePermission -> Permission`. It does not treat a role name, `isSystem`, frontend state, or a JWT claim as authorization.

It intentionally does not decide whether a branch-scoped role may access a specific branch-owned record. That is the responsibility of the branch-scope layer in Task 2.7, which must run after this middleware and before validation/controller/service access. Until that layer exists, do not bind this middleware to branch-owned resource routes.

The final role-to-permission matrix remains pending client approval. This middleware applies only permissions explicitly stored in the database and present in the approved catalogue; there is no implicit administrator bypass.
