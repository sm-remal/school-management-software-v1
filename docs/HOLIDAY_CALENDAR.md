# Holiday Calendar

## Phase 6, Task 6.1 scope

The holiday calendar exists so that attendance (Task 6.4) can warn when attendance is taken on a holiday. Later, employee attendance and payroll will use it too.

**Client decisions (2026-11-17):**
- One **organization-wide** holiday calendar for all branches.
- **Every Friday** is a weekly holiday.

No schema change was needed. Holidays are `CalendarEvent` rows with `isHoliday = true` and `branchId = null`. The weekly holiday is a fixed rule in `backend/src/modules/holidays/holiday.calendar.ts` (`WEEKLY_HOLIDAYS = ["FRIDAY"]`); change it there if the decision changes.

## Holiday types

| Type | How it is entered |
|---|---|
| Weekly holiday (Friday) | Built in; nothing to enter |
| Same date every year (21 February, 26 March, 16 December, …) | Add once with "Same date every year". It repeats from its first year on; ranges over New Year are supported. |
| Moving holidays (Eid, Puja, …) | Add each year with that year's dates (a date range) |

Each holiday says whether it applies to students, teachers, and/or staff. Holidays are deactivated, not deleted.

## Permissions

New catalogue module `calendar`:

| Code | Allows |
|---|---|
| `calendar.read` | View the calendar and check a date |
| `calendar.create` | Add holidays |
| `calendar.update` | Edit or reactivate holidays |
| `calendar.deactivate` | Deactivate holidays |

The calendar is organization-wide, so changes also require an **organization-wide** grant (`403 CALENDAR_REQUIRES_ORGANIZATION_SCOPE` otherwise). The bootstrap manifest grants these permissions to `SYSTEM_ADMIN`; run `npm run db:seed` after pulling.

## API

| Endpoint | Permission | Purpose |
|---|---|---|
| `GET /api/v1/holidays?year=2026` | `calendar.read` | `{ weeklyHolidays, holidays }`: the year's holidays plus all recurring ones |
| `GET /api/v1/holidays/check?date=YYYY-MM-DD&audience=students` | `calendar.read` | `{ isHoliday, reasons }`. Reasons are `{ type: "WEEKLY", weekday }` or `{ type: "HOLIDAY", title }`. |
| `POST /api/v1/holidays` | `calendar.create` | `{ title, description?, startDate, endDate, isRecurring?, appliesToStudents?, appliesToTeachers?, appliesToStaff? }` |
| `PATCH /api/v1/holidays/:holidayId` | `calendar.update` | Partial update; the date range is checked against stored values |
| `POST /api/v1/holidays/:holidayId/activate` / `deactivate` | `calendar.update` / `calendar.deactivate` | Status |

Errors:
- `400 HOLIDAY_DATE_RANGE_INVALID`: the end date is before the start date;
- `404 HOLIDAY_NOT_FOUND`;
- `403 CALENDAR_REQUIRES_ORGANIZATION_SCOPE`.

Audit events under module `calendar`: `HOLIDAY_CREATED`, `HOLIDAY_UPDATED`, `HOLIDAY_ACTIVATED`, `HOLIDAY_DEACTIVATED`.

## Frontend

`/holidays` (Academics → Holiday calendar) has:
- a year selector and a "Weekly holiday: every Friday" note;
- the list of holidays, with an "Every year" badge, who each applies to, and its status;
- Add, Edit, Deactivate, and Activate actions for organization-wide administrators.

## Verified against the real database (2026-11-17)

Results:
- Friday 20 Nov 2026 is the weekly holiday, and Thursday is a working day.
- A recurring 16 December applied in 2028.
- A 9–12 March 2027 Eid range covered 11 March but not 13 March.
- A deactivated holiday stopped counting.

The test rows were removed.
