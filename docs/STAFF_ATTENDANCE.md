# Staff Attendance (6.5)

Daily attendance for the teachers and staff of a branch, with a monthly summary for payroll. There is one record per employee per day (`EmployeeAttendance`). Student attendance is separate; see [ATTENDANCE.md](ATTENDANCE.md).

## Permissions

| Code | Allows |
| --- | --- |
| `staff-attendance.read` | View the daily sheet and the monthly summary |
| `staff-attendance.create` | Save attendance for employees with no record yet that day |
| `staff-attendance.update` | Change records that are already saved (corrections) |

These codes are separate from student `attendance.*`, so a teacher who takes class attendance cannot mark staff attendance. All three are branch-scoped. They were added to the bootstrap roles that hold `employees.read`.

## Who is on the sheet

Employees of the branch who were employed on the date:

- `joiningDate` is empty or on or before the date;
- `leavingDate` is empty or on or after the date;
- their status is `ACTIVE`, or they already have a record in the range. Someone deactivated later still shows in past months.

Teachers are listed first, then staff, each by name.

## Statuses, times, late minutes

- Statuses: `PRESENT`, `ABSENT`, `LATE`, `LEAVE`, with optional remarks (up to 200 characters).
- Check-in and check-out are optional `HH:mm` times in Asia/Dhaka.
  - They are kept only for Present or Late. For Absent or Leave they are dropped.
  - Check-out must be after check-in. Overnight shifts are not supported.
- `lateMinutes` is calculated on the server: the minutes the check-in falls after the employee's shift `lateAfter` time (or `startTime` if that is empty). It is empty when there is no check-in or no shift time.
- The status is always the user's choice. To help, the screen switches Present to Late when the check-in typed is after the late threshold.
- The employee's shift is stored on the record (`shiftId`), so later shift changes do not rewrite history.

## Holidays

Holidays come from the organization-wide calendar ([HOLIDAY_CALENDAR.md](HOLIDAY_CALENDAR.md)). Every Friday is a holiday, plus calendar holidays.

- A calendar holiday can apply to teachers only, staff only, or both (`appliesToTeachers` / `appliesToStaff`). Each employee is checked against their own group.
- Saving for anyone on a holiday returns `409 ATTENDANCE_ON_HOLIDAY` with the reasons. After the user confirms, the request is resent with `confirmHoliday: true`, and those records get `holidayOverride = true` (migration `20261117120000_employee_attendance_holiday_override`).

## API

| Method and path | Permission |
| --- | --- |
| `GET /api/v1/staff-attendance/branches/:branchId/sheet?date=YYYY-MM-DD` | `staff-attendance.read` |
| `PUT /api/v1/staff-attendance/branches/:branchId/sheet` | `staff-attendance.create`; corrections also need `staff-attendance.update` |
| `GET /api/v1/staff-attendance/branches/:branchId/monthly?month=YYYY-MM` | `staff-attendance.read` |

Save body:

```json
{
  "date": "2026-11-16",
  "confirmHoliday": false,
  "entries": [
    { "employeeId": "uuid", "status": "LATE", "checkIn": "08:40", "checkOut": "14:10", "remarks": null }
  ]
}
```

### Monthly summary

The summary covers the first day of the month up to today, or the month end if that is earlier. Each employee row has:

- `workingDays`: days employed that are not holidays for their group;
- `present`, `late`, `absent`, `leave`;
- `unmarked`: working days with no record;
- `onApprovedLeave`: working days with no record that approved leave covers;
- `unpaidLeaveDays`: working days inside approved unpaid leave;
- `absentOnUnpaidLeave`: of those, the days also marked Absent, so the payroll counts them once (Payroll step 4, [PAYROLL.md](PAYROLL.md));
- `holidayWorked`: records saved on a holiday;
- `lateMinutes`: the month's total.

## Error codes

| Code | HTTP | When |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Bad time format, check-out not after check-in, duplicate employee |
| `BRANCH_NOT_FOUND` | 404 | Unknown branch |
| `ATTENDANCE_FUTURE_DATE` | 422 | The date is after today (Asia/Dhaka) |
| `ATTENDANCE_FUTURE_MONTH` | 422 | The summary month has not started |
| `STAFF_ATTENDANCE_EMPLOYEE_NOT_ON_ROSTER` | 422 | The employee is not in this branch or not employed on that date |
| `ATTENDANCE_ON_HOLIDAY` | 409 | Holiday for at least one entry, not confirmed |
| `ATTENDANCE_UPDATE_FORBIDDEN` | 403 | Changing saved records without `staff-attendance.update` in this branch |
| `PAYROLL_MONTH_LOCKED` | 409 | The month's payroll is submitted or approved ([PAYROLL.md](PAYROLL.md#step-5-submitting-and-approving)) |

## Audit

Each save writes `STAFF_ATTENDANCE_RECORDED` or `STAFF_ATTENDANCE_CORRECTED` (entity type `Branch`). The event's `afterData` holds the date, the counts, the number of new and changed records, the IDs of changed employees, and whether a holiday was overridden.

## Frontend

The page is `/staff-attendance` (Administration → Staff attendance).

- **Daily sheet:**
  - branch and date filters, with an All / Teachers / Staff filter;
  - a status and in/out time for each person, with the shift and its late time shown;
  - only the rows on screen are saved, so a filtered view never marks hidden people.
- **Monthly summary:** a table per employee for the chosen month.

## Deferred

- SMS to absent employees (the `absenteeSmsSentAt` column is ready).
- Biometric or fingerprint device import.
- Employee self check-in.
- Per-shift off days (`Shift.offDays`); only Friday and calendar holidays count now.
- Half day. Approved leave from 6.6 is already shown; see [LEAVE_MANAGEMENT.md](LEAVE_MANAGEMENT.md).
- Payroll deductions (Phase 7 HR/payroll will read the monthly summary).
