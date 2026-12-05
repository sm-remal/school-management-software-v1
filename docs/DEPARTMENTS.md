# Departments

## Phase 4, Task 4.5 foundation scope

Departments are branch-owned staff master data. This slice establishes department create, list, update, activate, and deactivate behavior before designations and employee records are added.

## API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/departments/branches/:branchId` | `employees.read` | List departments for an authorized branch. |
| `POST /api/v1/departments/branches/:branchId` | `employees.create` | Create a department for an authorized branch. |
| `PATCH /api/v1/departments/branches/:branchId/:departmentId` | `employees.update` | Rename a department. |
| `POST /api/v1/departments/branches/:branchId/:departmentId/activate` | `employees.update` | Activate a department. |
| `POST /api/v1/departments/branches/:branchId/:departmentId/deactivate` | `employees.deactivate` | Deactivate a department. |

Every endpoint authenticates the user, checks the matching `employees.*` permission, and validates the requested branch against the permission-specific server-derived branch scope. Changes write branch-attributed audit events.

## Intentional boundaries

- This slice does not implement employees, teacher profiles, attendance, leave, or payroll.
- Department records created through this API are branch-owned. The existing nullable schema field is not exposed as organization-wide creation because the global-versus-branch master policy still requires client approval.
- Deactivation is reversible; records are not deleted.
- The frontend branch selector is usability only. The backend remains the authorization boundary.
