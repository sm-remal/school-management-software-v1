# Designations

## Phase 4, Task 4.5 foundation scope

Designations are branch-owned staff master data (for example Head Teacher, Assistant Teacher, Accountant). This slice establishes designation create, list, update, activate, and deactivate behavior before employee records are added. It follows the same pattern as [Departments](DEPARTMENTS.md).

## API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/designations/branches/:branchId` | `employees.read` | List designations for an authorized branch. Optional `?status=ACTIVE\|INACTIVE\|ARCHIVED`. |
| `POST /api/v1/designations/branches/:branchId` | `employees.create` | Create a designation for an authorized branch. |
| `PATCH /api/v1/designations/branches/:branchId/:designationId` | `employees.update` | Rename a designation. |
| `POST /api/v1/designations/branches/:branchId/:designationId/activate` | `employees.update` | Activate a designation. |
| `POST /api/v1/designations/branches/:branchId/:designationId/deactivate` | `employees.deactivate` | Deactivate a designation. |

Every endpoint authenticates the user, checks the matching `employees.*` permission, and validates the requested branch against the permission-specific server-derived branch scope. A designation ID that belongs to another branch returns `404 DESIGNATION_NOT_FOUND`, so IDs from other branches are not disclosed. Names are unique per branch (case-insensitive); a duplicate returns `409 DESIGNATION_NAME_EXISTS`. Changes write branch-attributed audit events under the `employees` module (`DESIGNATION_CREATED`, `DESIGNATION_UPDATED`, `DESIGNATION_ACTIVATED`, `DESIGNATION_DEACTIVATED`).

## Frontend

`/designations` (Administration → Designations) is shown to users with `employees.read`. Create, edit, and status buttons follow `employees.create`, `employees.update`, and `employees.deactivate`. The branch selector lists only the user's assigned branches and is usability only.

## Intentional boundaries

- This slice does not implement employees, teacher profiles, attendance, leave, or payroll.
- Designation records created through this API are branch-owned. The existing nullable `branchId` schema field is not exposed as organization-wide creation because the global-versus-branch master policy still requires client approval.
- No schema or migration change was needed; the `Designation` model already exists.
- Deactivation is reversible; records are not deleted.
- The frontend branch selector is usability only. The backend remains the authorization boundary.
