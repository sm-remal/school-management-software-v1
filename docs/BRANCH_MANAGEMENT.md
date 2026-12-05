# Branch Management

## Phase 4, Task 4.1 scope

This module manages the branch lifecycle for the existing School Management System organization. It uses the current Prisma `Organization` and `Branch` models; no schema migration is required.

## API

| Endpoint | Permission and scope | Purpose |
|---|---|---|
| `GET /api/v1/branches` | `branches.read`; global or assigned scope | List branches in the authenticated user's scope. |
| `GET /api/v1/branches/:branchId` | `branches.read`; target branch scope | Retrieve one authorized branch. |
| `POST /api/v1/branches` | global `branches.create` | Create a non-head-office branch. |
| `PATCH /api/v1/branches/:branchId` | global `branches.update` | Update name and contact details. |
| `POST /api/v1/branches/:branchId/activate` | global `branches.update` | Activate a branch. |
| `POST /api/v1/branches/:branchId/deactivate` | global `branches.deactivate` | Deactivate a branch. |

All mutation requests require the existing authenticated session and CSRF header. The backend, not the frontend, determines global versus assigned branch scope.

## Intentional boundaries

- Branch code, organization ownership, and Head Office designation are immutable through this module. Changing them requires an approved governance workflow.
- A create operation proceeds only when exactly one organization exists. The current schema has no approved multi-organization selection model, so the API refuses to guess one.
- Create, update, activate, and deactivate operations create audit events with actor, request metadata, and safe before/after values.
- Final official branch codes, contacts, and administrators remain a client-confirmation item. This module does not overwrite bootstrap data or invent branch records.

## Frontend

`/branches` is an authenticated, permission-aware screen. A user can view only backend-authorized branch results. Organization-wide controls use the backend-derived `globalPermissionCodes` only as UX gating; every API action is independently protected by Express authentication, permission, global-scope, validation, and audit logic.
