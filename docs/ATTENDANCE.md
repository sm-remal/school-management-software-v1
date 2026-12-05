# Student Attendance (6.4)

Daily attendance for one section on one date. There is one record per student per day.

## Permissions

| Code | Allows |
| --- | --- |
| `attendance.read` | View a section's sheet for a date |
| `attendance.create` | Save attendance for students who have no record yet on that date |
| `attendance.update` | Change records that are already saved (corrections) |

All three are branch-scoped through `requireBranchAccess`. Organization-wide users can work in any branch; others only in their assigned branches. The codes are in `bootstrap.json` / `bootstrap.example.json`; run `npm run db:seed` after pulling, then restart the backend.

## Statuses

`PRESENT` (P), `ABSENT` (A), `LATE` (L), `LEAVE` (Lv). Each row may have optional remarks (up to 200 characters).

## API

### `GET /api/v1/attendance/branches/:branchId/sheet?sectionId=&date=`

Returns:

- `date`, `section` (id, name, class name, academic year);
- `holiday`: `{ isHoliday, reasons }`. Reasons are `WEEKLY` (Friday) or calendar holidays; see [HOLIDAY_CALENDAR.md](HOLIDAY_CALENDAR.md);
- `isFuture`: true when the date is after today in Asia/Dhaka;
- `students`: the roster sorted by roll number, each with `record` (status, remarks, holidayOverride, recorded by and at) or `null`;
- `summary`: present, absent, late, leave, unmarked and total counts.

The roster holds students with an `ACTIVE` enrollment in the section whose start date is on or before the date, and whose student record is active.

### `PUT /api/v1/attendance/branches/:branchId/sheet`

```json
{
  "sectionId": "uuid",
  "date": "2026-11-12",
  "confirmHoliday": false,
  "entries": [{ "studentId": "uuid", "status": "ABSENT", "remarks": "Fever" }]
}
```

Records are upserted by `(studentId, date)`. The response is the updated sheet.

## Rules and error codes

| Code | HTTP | When |
| --- | --- | --- |
| `ATTENDANCE_FUTURE_DATE` | 422 | The date is after today (Asia/Dhaka) |
| `SECTION_NOT_FOUND` | 404 | The section is not in this branch |
| `ATTENDANCE_SECTION_INACTIVE` | 422 | The section is inactive |
| `ATTENDANCE_OUTSIDE_YEAR` | 422 | The date is outside the section's academic year |
| `ATTENDANCE_STUDENT_NOT_IN_SECTION` | 422 | An entry's student is not on the roster for that date |
| `ATTENDANCE_ON_HOLIDAY` | 409 | The date is a Friday or a calendar holiday and `confirmHoliday` is not true. `details.reasons` lists why |
| `ATTENDANCE_UPDATE_FORBIDDEN` | 403 | The request changes saved records and the user lacks `attendance.update` in this branch |

### Holiday confirmation

Saving on a holiday is allowed, but only after confirmation, for example for a make-up class. The first save returns `409 ATTENDANCE_ON_HOLIDAY`. The screen shows the reasons and asks "Save attendance anyway?". Confirming sends `confirmHoliday: true`, and those records are saved with `holidayOverride = true`.

## Audit

Each save writes one audit event with entity type `Section`:

- `ATTENDANCE_RECORDED` when only new records were added;
- `ATTENDANCE_CORRECTED` when saved records changed.

The event's `afterData` holds the date, class, section, per-status counts, the number of new and changed records, and whether a holiday was overridden.

## Frontend

The page is `/attendance` (Students → Attendance, needs `attendance.read`).

- Filters: branch, date (no later than today), academic year, class, section.
- New rows start as Present, so only exceptions need a click. "Mark all present" resets the editable rows.
- Saved rows are read-only for users without `attendance.update`.
- A holiday banner appears before saving, and a confirmation panel appears on save.

## Approved student leave

The sheet returns `approvedLeave` for students whose approved leave covers the date. They start as Leave on screen. See [STUDENT_LEAVE.md](STUDENT_LEAVE.md).

## Reports

The reports are read-only and need `attendance.read` in the branch. They are built from saved records, approved student leave, and the holiday calendar. The arithmetic is in `attendance-report.calculations.ts` (pure functions with unit tests).

### Definitions

- **School day:** a date that is not a Friday or a calendar holiday for students, inside the academic year, not after today (Asia/Dhaka). For each student, only days inside their enrollment count.
- **Attendance %** = (Present + Late) ÷ (Present + Late + Absent), to one decimal place. Leave and unmarked days are left out, so approved leave or a forgotten register does not lower a student's percentage. It is empty when nothing is marked.
- **Leave:** recorded Leave, plus unmarked school days inside an approved student leave (shown in italics in the grid).
- **Absent in a row:** consecutive Absent school days that are still running on the last day. Leave ends a streak; unmarked days neither count nor break it.
- **Make-up classes:** a record on a holiday is shown in the grid but not counted.

### Endpoints

| Endpoint | Returns |
| --- | --- |
| `GET /api/v1/attendance/branches/:branchId/reports/monthly?sectionId=&month=YYYY-MM` | One section for one month: the days (holiday names included), and for each student in roll order the day-by-day marks, totals, percentage and streaks, plus section totals. Students who joined or left during the month count only for their enrolled days. Returns `ATTENDANCE_FUTURE_MONTH` and `ATTENDANCE_OUTSIDE_YEAR`, as saving does. |
| `GET …/reports/alerts?classId=&sectionId=&minStreak=3&belowPercent=75` | Over the last 30 days: active students absent `minStreak`+ school days in a row (still absent), or below `belowPercent` with at least 5 marked days. Sorted by streak, then lowest percentage. Includes class, section, roll and the student's phone. |
| `GET …/reports/students/:studentId?academicYearId=` | One student for one academic year (their latest by default), month by month, with year-to-date totals and a list of their years. |

### Frontend

The page is `/attendance/reports` (Students → Attendance reports).

- **Monthly register:**
  - pick the branch, month, year, class and section;
  - a grid like a paper register: P, L, A, Lv, · (not marked) and shaded holidays, with a warning sign next to students still absent 3+ days;
  - totals and % per student;
  - **Download CSV (Excel)**: a UTF-8 file with a BOM, so Bangla names open correctly, and cells that start like a formula are defused.
- **Absence alerts:** filter by class, choose the streak length and the percentage threshold.
- **Click a student's name** in either tab to open their year, month by month.

## Printing the monthly register

Added on 2026-12-02. **Print register** on the Monthly register tab of Attendance reports prints the shown section and month from the browser:

- **Paper:** A4 landscape. Long classes continue on the next page, and the column heads repeat on every page.
- **Heading:**
  - the logo, institution and branch;
  - "Monthly attendance register";
  - class, section and academic year;
  - the month, school days and number of students.
- **Grid:** roll and name, then one column per day, with the date and the weekday letter. The marks are the screen's: P, L, A (bold red), Lv (italic when it comes from approved leave), · not marked and — not enrolled. Holidays are shaded. At the end of each row: P, L, A, Lv and %.
- **End of the page:**
  - the section total row and the legend;
  - the number of marks not entered;
  - the month's holidays with their dates;
  - the printed-on date;
  - **Class teacher** and **Head of institution** signature lines.
- **Permission:** the same as the report (`attendance.read`). No backend change was needed; the page is built from the report the screen already loaded.

## Deferred

- SMS or notification to parents for absences.
- A PDF file of the register (the browser can save the print as PDF).
- Restricting attendance to the section's class teacher.
- Half-day status, which depends on the client's answer about Thursday.
