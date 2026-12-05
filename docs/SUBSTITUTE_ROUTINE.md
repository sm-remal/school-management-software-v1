# Substitute routine (6.3)

One-day cover for regular routine classes when the teacher is away. Office or academic staff open **Academics → Substitutes**, pick a date, see which classes need cover, and assign a free teacher.

## Data

A substitute is a `ClassRoutine` row with `substituteDate` set. The columns existed in the first schema.

| Column | Value on a substitute row |
| --- | --- |
| `substituteDate` | The date |
| `isSubstitute` | `true` |
| `teacherEmployeeId` | The substitute teacher (required) |
| `substituteForEmployeeId` | The regular teacher, or null if the class had no teacher |
| class, section, subject, period, day, room | Copied from the regular entry |

Migration `20261123100000_substitute_routine` adds two things:

- An index on (`branchId`, `substituteDate`).
- The check `ClassRoutine_substitute_shape_check`. A regular row has no substitute fields. A substitute row has a date and a teacher, and that teacher is not the one being covered.

Double booking among substitutes was already blocked by the unique indexes `ClassRoutine_substitute_section_slot_key` (one substitute per section, date and period) and `ClassRoutine_substitute_teacher_slot_key` (one per teacher, date and period). A substitute clashing with a regular class is checked in the service.

Regular routine screens and queries ignore substitute rows (`substituteDate IS NULL`), as before.

## Who is away

A teacher is away on a date when either of these applies:

- they have an **approved staff leave** that covers the date (the leave type name is shown); or
- the **staff attendance** sheet marks them **Absent** or **Leave** that day.

An approved leave request wins when both exist.

## Rules

| Rule | Detail |
| --- | --- |
| Classes of the day | Regular entries on that weekday, in an active section and an active academic year that covers the date |
| Holidays | No classes on a students' holiday (weekly Friday or calendar). The day view shows the holiday and assigning is refused (`SUBSTITUTE_ON_HOLIDAY`) |
| Needs cover | The teacher is away, or the entry has no teacher, and no substitute is set |
| Dates | Assigning and removing work for today or a later date only. Past days are read-only, and a past substitute is kept as the record of who taught |
| Weekday | The date must fall on the class's weekday (`SUBSTITUTE_DAY_MISMATCH`) |
| Substitute teacher | An active teacher of the branch; not the regular teacher; not away that day; and free in that period. Free means no own regular class at that time, unless someone else covers it, and no other substitute class |
| One per class | One substitute per class, date and period (`SUBSTITUTE_ALREADY_ASSIGNED`). To change it, remove it first |
| Manual cover | Any class can be covered, even when its teacher is not away (for example, a meeting). The audit records the reason: `ON_LEAVE`, `ABSENT`, `MANUAL` or `NO_TEACHER` |

The teacher picker lists free teachers first, those with the fewest classes that day at the top. Busy or away teachers are shown greyed out, with the reason.

## Permissions

These are the same as for the class routine. No new permission or seed was needed.

| Action | Permission |
| --- | --- |
| View the day, list teachers | `academic-setup.read` for the branch |
| Assign or remove | `academic-setup.update` for the branch |

## API

All routes are under `/api/v1/class-routines/branches/:branchId/substitutes`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `?date=YYYY-MM-DD` | Day view: `date`, `dayOfWeek`, `isHoliday`, `holidays`, `canAssign`, `absentTeachers`, `summary { classes, needsCover, covered }`, `slots[]` |
| GET | `/teachers?date=&routineId=` | Teachers for one class: `{ teacher, available, reason, classesThatDay }[]` |
| POST | body `{ routineId, date, teacherEmployeeId }` | Assign. Returns `{ id, date, routineId, teacher, substituteFor }` |
| DELETE | `/:substituteId` | Remove (today or later only) |

Each slot contains: `routineId`, `period`, `class`, `section`, `subject`, `room`, `teacher`, `teacherAbsence { reason, leaveType }`, `substitute { id, teacher }` and `needsCover`.

Errors:

- 404: `CLASS_ROUTINE_NOT_FOUND`, `SUBSTITUTE_NOT_FOUND`.
- 422: `SUBSTITUTE_DATE_PAST`, `SUBSTITUTE_DAY_MISMATCH`, `SUBSTITUTE_ROUTINE_INACTIVE`, `SUBSTITUTE_OUTSIDE_YEAR`, `SUBSTITUTE_ON_HOLIDAY`, `SUBSTITUTE_SAME_TEACHER`, `SUBSTITUTE_TEACHER_INVALID`.
- 409: `SUBSTITUTE_ALREADY_ASSIGNED`, `SUBSTITUTE_TEACHER_AWAY`, `SUBSTITUTE_TEACHER_BUSY` (with `busyWith`), `SUBSTITUTE_CONFLICT` (a database clash from two requests at once), `SUBSTITUTE_PAST`.

Audit actions (module `academic-setup`, entity `ClassRoutine`): `CLASS_ROUTINE_SUBSTITUTE_ASSIGNED` and `CLASS_ROUTINE_SUBSTITUTE_REMOVED`.

## Code

**Backend** (`backend/src/modules/class-routines/`):

- `class-routine-substitute.service.ts`: rules and Prisma code.
- The substitute types, schemas, handlers and routes were added to the module's interface, validation, controller and routes files.

**Frontend:**

- `/class-routines/substitutes` (`features/class-routines/client/substitute-management.tsx`).
- Controls: branch, date (defaults to today in Dhaka), and "Classes needing cover" or "All classes".
- Shows a summary line and the teachers away that day.
- Each class row has a picker to assign a substitute, or a Remove button when one is set.

## Tests

- **Backend** `tests/unit/class-routines/class-routine-substitute.service.test.ts` (13 tests):
  - day view and needs-cover; an existing substitute counts as covered;
  - holiday and past dates;
  - picker order and reasons; a teacher whose own class is covered counts as free;
  - assigning, including manual cover;
  - refusals: date, weekday, holiday, same teacher, non-teacher, other branch, away, busy, already covered, database clash;
  - removing; past substitutes are kept.
- **Frontend:** `class-routine.types.test.ts` (Dhaka date, absence labels, picker text) and the navigation entry.
- **Real database** (2026-11-23), using one temporary routine row:
  - the day view lists it;
  - the shape check refuses self-cover and a wrong flag;
  - the unique index refuses a second substitute for the same class, date and period;
  - the covered slot shows the substitute;
  - all rows were removed.
  - Assigning through the service could not run end to end, because the database has only one teacher. The unit tests cover that path.

## Deferred

- Notifying the substitute teacher by SMS or the app (needs the SMS provider, 12.1).
- Counting substitute classes per teacher, and any extra pay for them (payroll, Phase 10).
- Suggesting the best substitute, for example a teacher of the same subject.
- Showing substitutes on the teacher's own weekly routine view.
