# Student Leave (6.6, part 2)

Office staff record leave for a student, usually after a guardian asks by phone, in writing, or in person. The leave is then approved in one step. Approved leave shows on the student attendance sheet. Staff leave is separate; see [LEAVE_MANAGEMENT.md](LEAVE_MANAGEMENT.md).

## Permissions

| Code | Allows |
| --- | --- |
| `student-leave.read` | View student leave |
| `student-leave.create` | Record leave, search students for the form, withdraw a pending application |
| `student-leave.approve` | Approve or reject pending leave, and cancel approved leave |

All three are branch-scoped. They are separate from staff `leave.*`, so a school can let class teachers handle student leave without giving them staff leave. They were added to the bootstrap roles that hold `employees.read`.

## Rules

- **Who:** the student must belong to the branch, be active, and have an active enrollment. Otherwise the request fails with `STUDENT_LEAVE_STUDENT_NOT_FOUND` or `STUDENT_LEAVE_STUDENT_INACTIVE`.
- **Fields:** a reason is required. "Requested by" is optional, for example "Father, by phone".
- **Day count:** `days` counts school days only. Fridays and calendar holidays that apply to students are not counted. A range that is all holidays is refused (`LEAVE_NO_WORKING_DAYS`).
- **Overlap:** a student cannot have two pending or approved leaves on the same dates (`LEAVE_OVERLAP`).
- **No quota:** there is no yearly limit for students. Past dates are allowed.
- **Reasons for decisions:** rejecting needs a reason. Cancelling an approved leave needs a reason and `student-leave.approve`.

### Statuses

`PENDING` → `APPROVED` or `REJECTED`. `PENDING` or `APPROVED` → `CANCELLED`.

### Schema changes

Migration `20261118140000_student_leave` adds `days` (with a check that it is greater than 0), `requestedBy`, `createdById` and `reviewRemarks` to `StudentLeave`.

## Link with student attendance

Approved leave is read when needed. It is not copied into attendance records.

- The attendance sheet returns `approvedLeave` (`requestId`, `reason`) for each student whose approved leave covers the date.
- On screen, that student starts as **Leave** and shows an "On approved leave: <reason>" badge. The teacher still saves the sheet as usual.
- Cancelling the leave removes it from the sheet immediately.

## API

| Method and path | Permission |
| --- | --- |
| `GET /api/v1/student-leave/branches/:branchId/requests?year=&status=&studentId=` | `student-leave.read` |
| `GET /api/v1/student-leave/branches/:branchId/students?search=` | `student-leave.create` |
| `GET /api/v1/student-leave/branches/:branchId/sections` | `student-leave.create` |
| `GET /api/v1/student-leave/branches/:branchId/sections/:sectionId/students` | `student-leave.create` |
| `GET /api/v1/student-leave/branches/:branchId/preview?studentId=&fromDate=&toDate=` | `student-leave.read` |
| `POST /api/v1/student-leave/branches/:branchId/requests` | `student-leave.create` |
| `POST /api/v1/student-leave/branches/:branchId/requests/:requestId/approve` | `student-leave.approve` |
| `POST /api/v1/student-leave/branches/:branchId/requests/:requestId/reject` | `student-leave.approve` |
| `POST /api/v1/student-leave/branches/:branchId/requests/:requestId/cancel` | `student-leave.create`; approved leave also needs `student-leave.approve` |

Endpoint notes:

- **Student search:** returns up to 20 active students matching the name or student number. Each result includes the current class, section and roll. It exists so the form works without `students.read`.
- **Class and section picker:** `sections` lists active sections (active class, active academic year) with the class, year and current-year flag, in class display order. `sections/:sectionId/students` lists the actively enrolled students in roll order (2 before 10). A section from another branch returns `404 SECTION_NOT_FOUND`. Neither needs `academic-setup.read`.
- **Create body:** `{ studentId, fromDate, toDate, reason, requestedBy? }`.
- **Approve, reject and cancel body:** `{ remarks }`.

## Audit

The audit actions are `STUDENT_LEAVE_REQUESTED`, `STUDENT_LEAVE_APPROVED`, `STUDENT_LEAVE_REJECTED`, and `STUDENT_LEAVE_CANCELLED`, all in module `student-leave` with entity type `StudentLeave`.

## Frontend

The page is `/student-leave` (Students → Student leave).

- **Filters:** branch, year and status (pending by default).
- **New student leave form:**
  - find the student in one of two ways:
    - **Search by name or number:** type at least 2 characters, then click a result (class, section and roll are shown);
    - **Choose by class and section:** pick the academic year (only shown when there is more than one), the class and the section, then the student from a list in roll order ("Roll 112 — Hossain Ahmed (MUGDA-26-0001)");
  - enter the dates, reason and "requested by";
  - the school-day count is shown before saving.
- **List actions:** Approve, Reject, Withdraw or Cancel, with a remarks box.

## Deferred

- Guardians applying themselves, which needs the parent portal decision.
- SMS to guardians on approval (Phase 12).
- Attaching a written application or medical certificate. The secure file service exists, so this can be added when needed.
- Attendance reports that separate leave from absence.

## Related change: faster bootstrap seed

`prisma/seed.ts` used to upsert each permission and each role grant in its own round trip. With the larger catalogue, that went past the 60-second transaction limit on the remote database. The seed now:

- reads existing permissions once;
- creates the missing ones in a single `createMany`;
- updates only definitions whose text changed;
- adds role grants with `createMany` and `skipDuplicates`.

Behaviour is unchanged: grants are only ever added, never removed.
