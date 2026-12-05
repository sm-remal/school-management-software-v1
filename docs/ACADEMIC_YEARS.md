# Academic Years

## Phase 4, Task 4.2 scope

Academic years are branch-owned master data. Each record has a name, date range, status, and current-year flag. The existing tracked database migration enforces a valid date range and permits at most one current academic year per branch.

## API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/academic-years/branches/:branchId` | `academic-setup.read` | List years for an authorized branch. |
| `POST /api/v1/academic-years/branches/:branchId` | `academic-setup.create` | Create a year for an authorized branch. |
| `PATCH /api/v1/academic-years/branches/:branchId/:academicYearId` | `academic-setup.update` | Update name or dates. |
| `POST /api/v1/academic-years/branches/:branchId/:academicYearId/current` | `academic-setup.update` | Set an active year as current. |
| `POST /api/v1/academic-years/branches/:branchId/:academicYearId/activate` | `academic-setup.update` | Activate a year. |
| `POST /api/v1/academic-years/branches/:branchId/:academicYearId/deactivate` | `academic-setup.deactivate` | Deactivate a year and clear its current flag. |

Every endpoint authenticates the user, checks the required permission, and validates `branchId` against the permission-specific server-derived branch scope before data access. Changes are audited.

## Intentional boundaries

- The implementation does not define grading, promotion, semester/term, admission, or fee policy.
- An inactive year cannot become current.
- Creating a current year or changing the current year uses a Prisma transaction, so the branch cannot retain two current years.
- A branch-scoped role can operate only on its assigned branch when it has the matching academic-setup permission. The frontend selector is usability only.
