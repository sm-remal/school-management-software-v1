# Periods and Class Routine

## Phase 6, Task 6.2 scope

- **Periods:** the daily time slots of a branch (number, name, start/end time) and break periods.
- **Class routine:** the regular weekly timetable, one entry per section, day, and period, with a subject, an optional teacher, and an optional room. A teacher view shows each teacher's week.

No schema or migration change was needed. Date-specific substitute entries (`isSubstitute`, `substituteDate`, `substituteForEmployeeId`) are managed by Task 6.3 ([SUBSTITUTE_ROUTINE.md](SUBSTITUTE_ROUTINE.md)). They are excluded from every query here.

## Period API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/periods/branches/:branchId` | `academic-setup.read` | List periods ordered by number. |
| `POST /api/v1/periods/branches/:branchId` | `academic-setup.create` | Body `{ name, periodNo, startTime, endTime, isBreak? }`. Times are 24-hour `HH:MM`. |
| `PATCH /api/v1/periods/branches/:branchId/:periodId` | `academic-setup.update` | Update any subset of fields. |
| `DELETE /api/v1/periods/branches/:branchId/:periodId` | `academic-setup.deactivate` | Delete an unused period. |

| Rule | Error |
|---|---|
| Period from another branch (IDOR) | `404 PERIOD_NOT_FOUND` |
| `periodNo` already used in the branch | `409 PERIOD_NUMBER_EXISTS` |
| End time not after start time (also checked against stored values on partial update) | `400` validation / `PERIOD_TIME_RANGE_INVALID` |
| Deleting a period used by routine entries, or turning it into a break | `409 PERIOD_IN_USE` |

`Period` has no status field, so an unused period may be deleted, because it is configuration only. A period that is used is kept. The database time-format and time-order constraints remain the last line of defense. Overlapping periods are not rejected, because different shifts may use overlapping times.

## Class routine API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/class-routines/branches/:branchId?sectionId=&employeeId=&academicYearId=` | `academic-setup.read` | Regular routine for a section or a teacher. `sectionId` or `employeeId` is required. |
| `POST /api/v1/class-routines/branches/:branchId` | `academic-setup.create` | Body `{ sectionId, dayOfWeek, periodId, subjectId, teacherEmployeeId?, room? }`. |
| `PATCH /api/v1/class-routines/branches/:branchId/:routineId` | `academic-setup.update` | Change `subjectId`, `teacherEmployeeId` (`null` clears it), or `room`. |
| `DELETE /api/v1/class-routines/branches/:branchId/:routineId` | `academic-setup.update` | Remove an entry. |

`dayOfWeek` is one of `SATURDAY` … `FRIDAY`. Day and period cannot be edited. To move an entry, delete it and create it again.

### Rules

- The **academic year and class are derived from the section** on the server and are never accepted from the client.
- The section and its academic year must be active.
- The period must belong to the branch and must not be a break.
- The subject must belong to the branch, be active, and be assigned to the section's class for that year (Class subject assignment).
- The teacher is optional. If given, the teacher must be an active `TEACHER` of the branch.
- **No double booking:** a section has one class per day and period, and a teacher cannot teach two sections in the same day and period of the year. The service checks this first, so it can return a clear message naming the other class. The partial unique indexes from the integrity-hardening migration enforce it under concurrency.
- References from another branch are reported as `NOT_FOUND`.
- On update, an unchanged subject or teacher is not re-validated. This means the room of an entry can still be edited after its teacher is deactivated.
- Removing an entry deletes the row; the audit log keeps the history.

| Situation | Error |
|---|---|
| Invalid section, period, subject, or teacher | `422 CLASS_ROUTINE_CONTEXT_INVALID`, `details.fields: [{ field, reason }]` with reasons `NOT_FOUND`, `INACTIVE`, `IS_BREAK`, `NOT_ASSIGNED_TO_CLASS`, `NOT_A_TEACHER` |
| Section already has a class in that slot | `409 CLASS_ROUTINE_SECTION_SLOT_TAKEN` |
| Teacher already teaches another section in that slot | `409 CLASS_ROUTINE_TEACHER_BUSY`, `details: { className, sectionName }` |
| Concurrent request took the slot | `409 CLASS_ROUTINE_SLOT_CONFLICT` |
| Entry from another branch (IDOR) | `404 CLASS_ROUTINE_NOT_FOUND` |

Audit events under `academic-setup`:
- `PERIOD_CREATED`, `PERIOD_UPDATED`, `PERIOD_DELETED`
- `CLASS_ROUTINE_CREATED`, `CLASS_ROUTINE_UPDATED`, `CLASS_ROUTINE_DELETED`

Routine snapshots record year, class, section, day, period number, subject code, teacher employee number, and room. The `ClassRoutine_branch_refs_check` trigger remains the last line of defense for branch consistency.

## Frontend

- `/periods` (Academics → Periods): branch selector, period table, and a create/edit form. Delete is offered to users with `academic-setup.deactivate`.
- `/class-routines` (Academics → Class routine), with two views:
  - **By section:** choose branch, year, class, and section. The grid shows days as rows and periods as columns; break periods are shaded. Clicking a cell opens an editor with subject, teacher, and room. Teachers assigned to the chosen subject in that section (Teacher assignments) are listed first.
  - **By teacher:** a read-only weekly grid for one teacher.

## Decisions and pending client confirmation

- **Periods are branch-wide, not per shift.** If morning and day shifts use different timings, create separate periods (for example "Day 1st period"). Confirm whether periods should be defined per shift.
- **Friday is the weekly holiday** (client decision, 2026-11-17). The grid shows Saturday–Thursday from `GET /api/v1/class-routines/working-days`, and adding a Friday entry is refused (`422 CLASS_ROUTINE_WEEKLY_HOLIDAY`). The rule lives in the holiday calendar ([HOLIDAY_CALENDAR.md](HOLIDAY_CALENDAR.md)). Whether Thursday is a half day is still open.
- **A routine teacher does not need a teaching assignment** for that subject; assigned teachers are only suggested first. Confirm whether this should be enforced.
- Room is free text; there is no room master or room double-booking check.
