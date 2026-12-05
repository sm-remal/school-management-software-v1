# Permission Catalogue

## Status and scope

This document defines the initial permission-code vocabulary for the Phase 2 core access modules. It does not assign permissions to roles and does not authorize access by itself.

The requirements explicitly define broad System Admin and Branch Admin boundaries, but they also state that the final role/permission matrix for operational roles requires client approval. Therefore:

- no role receives implicit or hard-coded permissions;
- no System Admin authorization bypass is defined;
- permission checks must default to deny when a grant is absent;
- branch scope remains a separate mandatory authorization decision;
- operational-domain permissions are added one module at a time after that module's workflow is approved.

## Code convention

Permission codes use the stable `module.action` format. The database `Permission.code`, `Permission.module`, and `Permission.action` fields can store the same three values without a schema change.

Current actions:

| Action | Meaning |
|---|---|
| `read` | View records only inside the separately authorized branch/global scope |
| `create` | Create a record where the caller also has the required scope |
| `update` | Change an existing record inside the required scope |
| `deactivate` | Disable a record without silently deleting its history |
| `assign` | Create an access assignment; target scope must still be validated |
| `approve` | Approve or reject a submitted workflow item (for example an admission application) |
| `publish` | Make content visible to its readers, take it back to draft, or archive it (for example a notice) |
| `revoke` | Remove an access assignment and audit the change |

The existence of an action in this catalogue does not grant it to any user or role.

## Core access catalogue

| Module | Permission codes |
|---|---|
| Users | `users.read`, `users.create`, `users.update`, `users.deactivate` |
| Roles and permissions | `roles-permissions.read`, `roles-permissions.create`, `roles-permissions.update`, `roles-permissions.assign`, `roles-permissions.revoke` |
| Branches | `branches.read`, `branches.create`, `branches.update`, `branches.deactivate`, `branches.assign`, `branches.revoke` |
| System settings | `system-settings.read` (only shows the Organization menu item: every signed-in user can read the organization details, which printed headers need), `system-settings.update` (change them, organization-wide scope) |
| Audit logs | `audit-logs.read` (the Audit log page; branch grants see their branches, an organization-wide grant also sees records with no branch, see [AUDIT_LOG.md](AUDIT_LOG.md)) |
| Dashboard | `dashboard.read` (see [DASHBOARD.md](DASHBOARD.md); each card also needs its own module permission, and the all-branches view needs an organization-wide grant) |
| Admissions | `admissions.read`, `admissions.create`, `admissions.update`, `admissions.approve` (see [ADMISSIONS.md](ADMISSIONS.md)) |
| Students | `students.read`, `students.create`, `students.update` (also used for subject choice, see [STUDENT_SUBJECTS.md](STUDENT_SUBJECTS.md); and for year-end promotion, see [PROMOTION.md](PROMOTION.md)); `students.approve` issues TCs and approves, accepts or rejects branch transfers, see [TRANSFERS.md](TRANSFERS.md); `students.update` issues testimonial and studentship certificates and `students.approve` cancels them, see [CERTIFICATES.md](CERTIFICATES.md); `students.update` prints and replaces student ID cards, see [ID_CARDS.md](ID_CARDS.md) (staff ID cards and staff photos use `employees.read` / `employees.update`) |
| Calendar | `calendar.read`, `calendar.create`, `calendar.update`, `calendar.deactivate` (see [HOLIDAY_CALENDAR.md](HOLIDAY_CALENDAR.md)) |
| Attendance | `attendance.read`, `attendance.create`, `attendance.update` (see [ATTENDANCE.md](ATTENDANCE.md)) |
| Staff attendance | `staff-attendance.read`, `staff-attendance.create`, `staff-attendance.update` (see [STAFF_ATTENDANCE.md](STAFF_ATTENDANCE.md)) |
| Leave | `leave.read`, `leave.create`, `leave.approve`, `leave.update` (see [LEAVE_MANAGEMENT.md](LEAVE_MANAGEMENT.md)) |
| Student leave | `student-leave.read`, `student-leave.create`, `student-leave.approve` (see [STUDENT_LEAVE.md](STUDENT_LEAVE.md)) |
| Academic content | `academic-content.read`, `academic-content.create`, `academic-content.update` (see [ACADEMIC_CONTENT.md](ACADEMIC_CONTENT.md)) |
| Notices | `notices.read`, `notices.create`, `notices.update`, `notices.publish` (see [NOTICE_BOARD.md](NOTICE_BOARD.md); a notice for all branches needs an organization-wide grant) |
| Exams | `exams.read`, `exams.create`, `exams.update`, `exams.deactivate` (see [EXAMS.md](EXAMS.md); semesters, exam types and exams. The organization-wide grading scale is read with `exams.read`; changing it needs `exams.create`, `exams.update` or `exams.deactivate` for all branches. Admit cards: `exams.read` to see them, `exams.update` to print them, which numbers the cards) |
| Marks | `marks.read`, `marks.create` (subject teacher enters and submits), `marks.approve` (class teacher locks or returns), `marks.update` (any sheet of the branch), `marks.revoke` (unlock with a reason) (see [MARKS.md](MARKS.md)) |
| Results | `results.read`, `results.create` (calculate), `results.publish`, `results.revoke` (unpublish with a reason), `results.approve` (head of institution: allow a student who did not pass the annual result to be promoted, with a reason; see [PROMOTION.md](PROMOTION.md); also waive or withdraw a hold for unpaid fees on an admit card or result, see [FEES.md](FEES.md#step-7-dues-and-exams)) (see [RESULTS.md](RESULTS.md)) |
| Fees | `fees.read` (also the fee reports; all-branch reports need all-branch scope), `fees.create` (fee heads; request discounts), `fees.update` (change heads, set rates), `fees.deactivate` (delete unused heads and rates), `fees.approve` (branch admin: approve, reject or end discounts; cancel bills; add or waive fines; reverse or refund receipts; waive or withdraw a hold for unpaid fees on an admit card or result). Fee head and rate changes need access to all branches (see [FEES.md](FEES.md)) |
| Payroll | `payroll.read` (salary components and pay scales; employee salaries of the branch), `payroll.create` (add components and pay scales), `payroll.update` (change them and set pay scale values from a date; give employees of the branch a pay scale), `payroll.deactivate` (delete unused components, pay scales and values), `payroll.approve` (Head Office: approve, return or revoke a branch's monthly payroll; needs access to all branches). Changing the salary setup needs access to all branches, because it is the same for every branch; employee salaries need the employee's branch only (see [PAYROLL.md](PAYROLL.md)) |
| Accounting | `accounting.read` (chart of accounts, fiscal years, opening balances), `accounting.create` (add accounts and fiscal years; load the standard chart), `accounting.update` (change accounts and fiscal years, close and reopen years, save opening balances), `accounting.deactivate` (make accounts inactive or active; delete unused accounts and years), `accounting.approve` (post and reverse vouchers; a user may post their own draft). For vouchers, `accounting.read` lists them and `accounting.create` saves, changes and cancels drafts. Every branch keeps its own books, so each needs the branch in scope (see [ACCOUNTING.md](ACCOUNTING.md)) |
| Communication | `communication.read` (SMS templates, status and the branch's SMS log), `communication.create` (send a test SMS; retry or cancel messages of the branch), `communication.update` (change SMS templates and switch them on or off; needs access to all branches because templates are shared) (see [SMS.md](SMS.md)) |

Branch/global visibility is intentionally not encoded as permission codes. It must be derived server-side from the authenticated user's role grant and branch assignments. For example, `dashboard.read` does not independently allow consolidated all-branch access.

## Defining roles

Roles are now defined by organization-wide administrators in the role editor (Administration → Roles), from this catalogue. See [ROLE_MANAGEMENT.md](ROLE_MANAGEMENT.md). Only `SYSTEM_ADMIN` is created by the bootstrap. The editor enforces that nobody can create a role with permissions they do not hold.

## Explicitly pending approval

The following are not defined by this catalogue:

- role-to-permission grants for System Admin, Branch Admin, Accountant, Teacher, HR/Payroll, Exam Controller, Reception/Cashier, Student, or Parent;
- whether Student and Parent accounts receive authenticated portals;
- delegated Branch Admin limits for creating users or assigning roles;
- reauthentication or multi-approval requirements for high-risk actions;
- permissions for marks, results, fees, accounting, payroll runs and payslips, files, documents, communication, CMS, reports, and exports (exam setup permissions now exist; see above).

Those decisions must be approved and then added in small module-specific changes. Task 2.2 may persist this catalogue, but it must not seed role grants until the applicable matrix is approved.
