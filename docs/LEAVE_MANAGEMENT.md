# Leave Management (6.6)

Leave applications for teachers and staff, with one approval step, yearly quotas, and a link to staff attendance. Student leave is separate; see [STUDENT_LEAVE.md](STUDENT_LEAVE.md).

The client has not confirmed the leave policy. The defaults below are standard school practice; change the leave types and quotas in the UI once the policy is approved.

## Permissions

| Code | Allows |
| --- | --- |
| `leave.read` | View applications, balances and leave types |
| `leave.create` | Enter an application for an employee, or withdraw a pending one |
| `leave.approve` | Approve or reject pending applications, and cancel approved leave |
| `leave.update` | Manage leave types (organization-wide scope only) |

Application permissions are branch-scoped. They were added to the bootstrap roles that hold `employees.read`.

Staff can also apply for themselves, and withdraw their own pending applications, on **My leave** without any of these permissions ([MY_WORK.md](MY_WORK.md)).

## Leave types

- Leave types are organization-wide: `LeaveType.branchId` is NULL, and the same list applies to every branch. Only organization-wide administrators can change them (`LEAVE_TYPES_REQUIRE_ORGANIZATION_SCOPE`).
- Each type has a name, a unique code, paid or unpaid, and an optional yearly quota in days.
- Types are deactivated, never deleted. A deactivated type cannot be used for new applications.
- No types are seeded. The screen suggests these starting values:

| Type | Code | Paid | Yearly quota |
| --- | --- | --- | --- |
| Casual leave | CASUAL | Yes | 10 |
| Sick leave | SICK | Yes | 14 |
| Earned leave | EARNED | Yes | none |
| Maternity leave | MATERNITY | Yes | none |
| Leave without pay | UNPAID | No | none |

## Rules

- **Day count:** `days` counts working days only. Fridays and calendar holidays for the employee's group (teachers or staff, see [HOLIDAY_CALENDAR.md](HOLIDAY_CALENDAR.md)) are not counted. The count is fixed when the application is made.
- **Year boundary:** an application must stay within one calendar year (`LEAVE_CROSSES_YEAR`). Quotas are per calendar year, counted by `fromDate`.
- **Quota on applying:** approved + pending + requested days must fit the quota.
- **Quota on approving:** approved + requested days must fit the quota. Both checks return `LEAVE_QUOTA_EXCEEDED`.
- **Overlap:** an employee cannot have two pending or approved applications that overlap (`LEAVE_OVERLAP`).
- **Backdating:** past dates are allowed, for example to record sick leave after the fact. Dates must fall within the employee's joining and leaving dates.
- **Self-approval:** nobody can approve or reject their own leave. This is checked through the employee's linked user account (`LEAVE_SELF_REVIEW`).
- **Reasons:** rejecting, and cancelling an approved leave, both need a reason. Cancelling an approved leave also needs `leave.approve`.

### Statuses

`PENDING` → `APPROVED` or `REJECTED`. `PENDING` or `APPROVED` → `CANCELLED`.

### Schema changes

Migration `20261118100000_leave_requests` adds `days` (with a check that it is greater than 0), `createdById`, `reviewRemarks`, and an index on (branch, status, fromDate). `reviewedById` and `reviewedAt` record who made the last decision, including a cancellation.

## Link with staff attendance

Approved leave is read when needed. It is not copied into attendance records.

- The staff sheet returns `approvedLeave` for each employee. On screen, an employee on approved leave starts as **Leave** and shows a badge. Saving still creates the attendance record as usual.
- The monthly summary adds:
  - `onApprovedLeave`: working days with no record that approved leave covers. These are no longer counted in `unmarked`.
  - `unpaidLeaveDays`: working days inside approved unpaid leave, for payroll.

Cancelling an approved leave immediately removes it from both screens.

## API

| Method and path | Permission |
| --- | --- |
| `GET /api/v1/leave/types` | `leave.read` |
| `POST /api/v1/leave/types`, `PATCH /api/v1/leave/types/:leaveTypeId` | `leave.update` (organization-wide) |
| `GET /api/v1/leave/branches/:branchId/requests?year=&status=&employeeId=` | `leave.read` |
| `GET /api/v1/leave/branches/:branchId/preview?employeeId=&fromDate=&toDate=` | `leave.read` |
| `GET /api/v1/leave/branches/:branchId/balances?year=` | `leave.read` |
| `POST /api/v1/leave/branches/:branchId/requests` | `leave.create` |
| `POST /api/v1/leave/branches/:branchId/requests/:requestId/approve` | `leave.approve` |
| `POST /api/v1/leave/branches/:branchId/requests/:requestId/reject` | `leave.approve` |
| `POST /api/v1/leave/branches/:branchId/requests/:requestId/cancel` | `leave.create`; approved leave also needs `leave.approve` |

The approve, reject and cancel bodies are `{ "remarks": "..." }`.

## Error codes

| Code | HTTP |
| --- | --- |
| `LEAVE_TYPE_NOT_FOUND`, `LEAVE_REQUEST_NOT_FOUND`, `LEAVE_EMPLOYEE_NOT_FOUND` | 404 |
| `LEAVE_TYPE_CODE_TAKEN`, `LEAVE_OVERLAP`, `LEAVE_NOT_PENDING`, `LEAVE_NOT_CANCELLABLE`, `PAYROLL_MONTH_LOCKED` (approving, or cancelling an approved leave, in a month whose payroll is submitted or approved; see [PAYROLL.md](PAYROLL.md#step-5-submitting-and-approving)) | 409 |
| `LEAVE_TYPES_REQUIRE_ORGANIZATION_SCOPE`, `LEAVE_SELF_REVIEW`, `LEAVE_CANCEL_FORBIDDEN` | 403 |
| `LEAVE_TYPE_INACTIVE`, `LEAVE_EMPLOYEE_INACTIVE`, `LEAVE_CROSSES_YEAR`, `LEAVE_OUTSIDE_EMPLOYMENT`, `LEAVE_NO_WORKING_DAYS`, `LEAVE_QUOTA_EXCEEDED`, `LEAVE_REMARKS_REQUIRED` | 422 |

## Audit

The audit actions are `LEAVE_TYPE_CREATED`, `LEAVE_TYPE_UPDATED`, `LEAVE_REQUESTED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, and `LEAVE_CANCELLED`, all in module `leave`.

## Frontend

The page is `/leave` (Administration → Leave), with three tabs.

- **Applications:**
  - filter by branch, year and status (pending by default);
  - the new-application form shows the employee's balance and the working-day count before submitting;
  - each row has Approve, Reject, Withdraw or Cancel, with a remarks box.
- **Balances:** each employee against each active leave type, showing "x of y left (+z pending)".
- **Leave types:** the list, plus add, edit and activate/deactivate for organization-wide administrators. Suggested types are offered when the list is empty.

## Deferred (needs client decisions)

- The actual leave policy: which types, quotas, carry-forward of unused days, and half-day leave.
- Employees applying themselves after logging in (needs the employee portal).
- Multi-level approval, for example head teacher then head office.
- Parent requests through a portal (office-entered student leave exists, see [STUDENT_LEAVE.md](STUDENT_LEAVE.md)).
- SMS or notification on approval or rejection.
- Payroll deduction for unpaid leave (Phase 7 HR/payroll will read `unpaidLeaveDays`).
