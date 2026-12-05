# Employees

## Phase 4, Task 4.5 foundation scope

Employees are branch-owned teacher and staff records. This slice adds the employee master record and links it to the existing [Departments](DEPARTMENTS.md), [Designations](DESIGNATIONS.md), and Shifts masters. It is the base for later teacher profiles/assignments (4.6), attendance, leave, and payroll.

## API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/employees/branches/:branchId` | `employees.read` | Paginated list. Query: `page` (default 1), `pageSize` (1–100, default 20), `search` (name, employee number, phone), `status`, `employeeType`, `departmentId`, `designationId`, `shiftId`, `gender`. Returns `meta: { page, pageSize, total, totalPages }`. |
| `GET /api/v1/employees/branches/:branchId/:employeeId` | `employees.read` | One employee. |
| `POST /api/v1/employees/branches/:branchId` | `employees.create` | Create an employee. |
| `PATCH /api/v1/employees/branches/:branchId/:employeeId` | `employees.update` | Update any subset of fields; `null` clears an optional field. |
| `POST /api/v1/employees/branches/:branchId/:employeeId/activate` | `employees.update` | Activate. |
| `POST /api/v1/employees/branches/:branchId/:employeeId/deactivate` | `employees.deactivate` | Deactivate. |

Every endpoint authenticates the user, checks the matching `employees.*` permission, and validates the requested branch against the permission-specific server-derived branch scope. Changes write branch-attributed audit events under the `employees` module (`EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`, `EMPLOYEE_ACTIVATED`, `EMPLOYEE_DEACTIVATED`).

## Fields

Required: `employeeNo`, `firstName`, `employeeType` (`TEACHER` | `STAFF`).

Optional: `lastName`, `employmentType` (`PERMANENT` | `CONTRACTUAL` | `PART_TIME` | `TEMPORARY`), `departmentId`, `designationId`, `shiftId`, `phone`, `email`, `dateOfBirth`, `gender`, `address`, `joiningDate`, `leavingDate` (dates as `YYYY-MM-DD`).

`fullName` is derived on the server from first and last name.

Teacher profile (Task 4.6): `qualification` and `specialization` (optional, max 200 characters) are accepted only when the effective employee type is `TEACHER`, otherwise `422 EMPLOYEE_TEACHER_PROFILE_NOT_ALLOWED`. On update, a field that is omitted keeps its stored value. The response includes `teacherProfile: { qualification, specialization } | null`. A teacher who still has teaching assignments cannot be changed to staff (`409 EMPLOYEE_HAS_TEACHING_ASSIGNMENTS`), nor can a section class teacher (`409 EMPLOYEE_IS_CLASS_TEACHER`). See [TEACHER_ASSIGNMENTS.md](TEACHER_ASSIGNMENTS.md).

## Rules

| Rule | Error |
|---|---|
| Employee from another branch (IDOR) | `404 EMPLOYEE_NOT_FOUND` |
| `employeeNo` already used in the branch (stored uppercase) | `409 EMPLOYEE_NUMBER_EXISTS` |
| Newly linked department/designation/shift is missing, inactive, or from another branch | `422 EMPLOYEE_REFERENCE_INVALID` with `details.fields` |
| `leavingDate` before `joiningDate` (also checked against stored values on partial update) | `400` validation / `EMPLOYEE_DATE_RANGE_INVALID` |

- Department and designation may also be organization-wide (`branchId` NULL) records, matching the database branch trigger; a shift must belong to the branch.
- An unchanged link is not re-validated on update, so deactivating a department/designation/shift does not block editing employees that already use it.
- The database trigger `Employee_branch_refs_check` remains the last line of defense for branch consistency.

## Frontend

`/employees` (Administration → Employees) is shown to users with `employees.read`. It provides a branch selector, search and filters (status, type, department, designation), server-side pagination, and a create/edit form. Selectors offer only active masters, while keeping an employee's current (now inactive) master visible when editing.

## Blood group

Optional, one of `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-` (database check `Employee_blood_group_check`). It is printed on the staff ID card. See [VERIFICATION.md](VERIFICATION.md#blood-groups).

## Photo

A staff photo can be uploaded, changed or removed in the edit form (`employees.update`). It is used on staff ID cards. See [ID_CARDS.md](ID_CARDS.md#staff-photos).

## Login account

An employee who signs in is linked to a user account on the **Users** page (`Employee.userId`). The link is used for marks entry by subject teachers, leave self-review checks and "My" pages for staff.

## NID and bank account

Added on 2026-12-02. The fields are optional and are on the employee form under "NID and bank account".

| Field | Rule | Storage |
| --- | --- | --- |
| NID (`nationalId`) | 10, 13 or 17 digits; spaces and dashes are removed; empty clears it | Encrypted, with a lookup hash (`nationalIdHash`). **One NID per employee across all branches** (`EMPLOYEE_NATIONAL_ID_EXISTS`, 409) |
| Bank, bank branch, account name | Text, at most 100 / 100 / 120 characters | Plain |
| Account number (`bankAccountNo`) | 5 to 20 digits; spaces and dashes are removed | Encrypted. Two employees may share an account |

- **Lists** (`GET /employees/branches/:branchId`) never carry the full numbers, only the last four digits ("••••••7890").
- **The detail** (`GET …/:employeeId`) carries them in full only for a user who holds `employees.update` for the branch; otherwise also only the last four digits. `identifiersMasked` tells which.
- **Saving:** create and update return them in full, because the user just typed them. A masked value sent back is refused by the validation, and the form never sends it, so it cannot overwrite the real number. The edit form loads the detail before it can be saved.
- **Audit:** the numbers are never written. The records show `hasNationalId`, `hasBankAccountNo`, the bank, branch and account name, and on a change `identifiersChanged` (for example `["nationalId"]`).
- **Migration** `20261202100000_employee_identity`: `Employee.nationalIdHash` with a unique index, and the check `Employee_national_id_hash_check` (an NID always has its hash).
- **Not yet:** the account number on payslips and in a bank file (waits for the bank format), and mobile-banking numbers such as bKash.

## Intentionally deferred

| Item | Reason |
|---|---|
| Bank salary file and account number on payslips | The bank file format is pending client approval. NID and bank account fields were added on 2026-12-02 (above). |
| Automatic employee-number generation | Numbering format is pending client approval; numbers are entered manually. The legacy system appears to use 2xxxx for teachers and 3xxxx for staff. |
| Legacy filters such as religion, residential status, tags, academic shift | Not in the current schema; require client confirmation. |
