# Role Management (Role editor)

## Scope (step 3 of user management)

**Administration → Roles** (`/roles`) lets an organization-wide administrator create roles, choose their permissions in a matrix, edit them, and delete unused ones. Roles are then given to users on the Users page ([USER_MANAGEMENT.md](USER_MANAGEMENT.md)), either for one branch or for the whole organization.

This replaces guessing a role-to-permission matrix in code. The client's administrators define roles such as *Admission clerk*, *Accountant*, or *Branch Admin* themselves, from the approved permission catalogue ([PERMISSION_CATALOGUE.md](PERMISSION_CATALOGUE.md)).

No schema change was needed: `Role`, `Permission`, and `RolePermission` already existed.

## API

| Endpoint | Permission | Purpose |
|---|---|---|
| `GET /api/v1/roles` | `roles-permissions.read` | Roles with permission codes and `userCount` (number of role grants) |
| `GET /api/v1/roles/permissions` | `roles-permissions.read` | The permission catalogue grouped by module |
| `POST /api/v1/roles` | `roles-permissions.create` | `{ code, name, description?, permissionCodes }` |
| `PATCH /api/v1/roles/:roleId` | `roles-permissions.update` | `{ name?, description?, permissionCodes? }`; the permission list replaces the old one |
| `DELETE /api/v1/roles/:roleId` | `roles-permissions.update` | Delete an unused role |

## Rules

1. **Organization-wide only.** A role applies to every branch where it is granted. Creating, editing, or deleting therefore needs an organization-wide grant of the permission; otherwise the API answers `403 ROLE_EDIT_REQUIRES_ORGANIZATION_SCOPE`. Branch administrators can still *give* existing roles within their branches.
2. **No privilege escalation.** A role may only contain permissions the editor holds organization-wide (`403 ROLE_EXCEEDS_OWN_PERMISSIONS`, listing the missing codes). Removing permissions is always allowed. The matrix greys out what the editor cannot add.
3. **System roles are read-only.** `SYSTEM_ADMIN` (`isSystem`) is managed by the bootstrap configuration (`prisma/bootstrap.json` and `npm run db:seed`), so the API answers `409 ROLE_SYSTEM_LOCKED`. This also prevents an administrator from locking everyone out by stripping the System Admin role.
4. **Changes apply immediately** to everyone holding the role, because permissions are read on each request. The editor warns when a role is in use.
5. **Delete only unused roles** (`409 ROLE_IN_USE`). `UserRole → Role` cascades on delete in the schema, so the delete is a single conditional statement (`deleteMany … where users: none`). A grant made at the same moment can never be removed silently.
6. **Codes** are 2–40 characters of `A–Z`, `0–9`, and `_` (upper-cased automatically), unique, and fixed after creation. Names are unique (case-insensitive). Only catalogue permission codes are accepted. At least one permission is required.

Audit events under module `roles-permissions`:
- `ROLE_CREATED` (with its permissions);
- `ROLE_UPDATED` (with added and removed permissions and the number of affected grants);
- `ROLE_DELETED`.

## Frontend

The roles list shows name, code, permission count, how many grants use it, and a **System** badge. The editor has name, code (fixed after creation), description, and the permission matrix:
- rows are areas such as Admissions or Students;
- columns are actions: read, create, update, deactivate, approve, assign, revoke;
- an **All** toggle per row.

System roles open read-only. **Delete role** appears only for unused roles. Saving refreshes the role picker on the Users page.

## Verified end to end (2026-11-16)

Temporary users and roles were tested against the real app and database, then deleted (audit writes stubbed for the test only):

| Check | Result |
|---|---|
| Branch admin creates a role | `403 ROLE_EDIT_REQUIRES_ORGANIZATION_SCOPE` |
| Global admin creates "admission clerk" | `201` with 4 permissions; code upper-cased |
| Edit `SYSTEM_ADMIN` | `409 ROLE_SYSTEM_LOCKED` |
| Unknown permission code | `400` validation error |
| Clerk with the role in Mugda: admissions in Mugda | `200` |
| Clerk: admissions in Narayanganj, employees, roles | `403` |
| Removing `academic-setup.read` from the role | The clerk's academic-setup call went from `200` to `403` immediately |
| Delete a role in use | `409 ROLE_IN_USE` |
| Delete after removing the grant | `200` |

## Suggested starting roles (for the client to confirm)

These are examples only; nothing is created automatically.

| Role | Possible permissions |
|---|---|
| Branch Admin | Everything except `branches.create`/`branches.deactivate`, roles editing, and system settings; granted per branch |
| Admission clerk | `admissions.read`, `admissions.create`, `admissions.update`, `students.read`, `academic-setup.read` |
| Principal | The clerk's permissions plus `admissions.approve`, `students.create`, `students.update` |
| Teacher | `academic-setup.read`, `academic-content.read`, `academic-content.create`, `attendance.read`, `attendance.create`, `marks.read`, `marks.create` (subject teachers enter marks only for their own assignments, see [MARKS.md](MARKS.md)); class teachers also get `marks.approve` |
