# Dashboard (13.2 branch + 13.3 consolidated)

A read-only "today at a glance" page. The data comes from modules that already exist (students, employees, academic setup, attendance, leave, admissions, holiday calendar, and since 2026-12-02 fees, exams, payroll and accounts). There is no new table and no migration.

## Access

| Check | Rule |
| --- | --- |
| Page and API | `dashboard.read` |
| One branch (`?branchId=`) | `dashboard.read` must cover that branch (`requireBranchAccess`) |
| All branches (no `branchId`) | `dashboard.read` must be organization-wide (`requireGlobalBranchScope`) |
| Each card | The viewer must also hold the card's own permission for the branch(es) shown (table below) |

`dashboard.read` by itself shows no figures. A Branch Admin with `dashboard.read` but no `staff-attendance.read` sees no staff-attendance card. In the all-branches view each card adds up only the branches where the viewer holds that card's permission. Cells for the other branches are empty (`null`) in the comparison table.

| Card | Permission | Source |
| --- | --- | --- |
| Active students | `students.read` | Students with status `ACTIVE` |
| Active employees (teachers / staff) | `employees.read` | Employees with status `ACTIVE` |
| Classes and sections | `academic-setup.read` | Active classes; active sections in the branch's current, active academic year |
| Student attendance today | `attendance.read` | Same roster rule as the attendance reports: active enrollment in a section on the date, active student |
| Staff attendance today | `staff-attendance.read` | The staff-attendance daily sheet summary |
| Waiting for approval | `admissions.approve`, `leave.approve`, `student-leave.approve` (each line separately) | Admissions `SUBMITTED`; staff leave `PENDING`; student leave `PENDING` |
| Absence alerts | `attendance.read` | The absence-alert report with its default thresholds: 3+ absent days in a row, or below 75% over 30 days |
| Upcoming holidays | `calendar.read` (any active grant; the calendar is organization-wide) | Holidays starting within the next 30 days; weekly Fridays are not listed; at most 6 |
| Recent notices | `notices.read` | Up to 5 live notices for the branch(es) shown plus all-branch notices, pinned first. In the all-branches view, an organization-wide reader sees notices from every branch. See [NOTICE_BOARD.md](NOTICE_BOARD.md) |
| Fees | `fees.read` | Collected today and this month: completed receipts by their payment time in Asia/Dhaka (reversed and refunded receipts are left out). Total due: the balance of live bills (issued, partly paid or overdue; not draft, cancelled or paid). Overdue: the part whose due date has passed. Students with dues. The same rules as Fees → Reports ([FEES.md](FEES.md)) |
| Exams | `exams.read` | Exams of the current academic year that are not cancelled. Running now: today is between the start and end dates. Marks not locked: started, unpublished exams with marks that are not locked yet. Results to publish: exams whose end date has passed and whose results are not published. Starting in the next 14 days: at most 5, with class and branch |
| Payroll | `payroll.read` | Per branch: this month's payroll run, otherwise the latest one (cancelled runs are left out), with its status, total net pay, employees, and how many have a completed salary payment |
| Accounts | `accounting.read` | Cash in hand and in the bank today (opening balance of the fiscal year that holds today plus posted and reversed vouchers to today), this month's income and expense, and draft vouchers waiting to be posted. Totals over the branches, and one line per branch when there are several. "No fiscal year covers today" when none does. Links: accounting reports, vouchers, fiscal years |

The permission lookup for all cards is batched (`findBranchScopes` in `branch-access.repository.ts`). It follows the same rules as `findBranchScope`: a global grant means all branches, and a branch grant counts only for an active branch the user is assigned to. On 2026-11-21 it was checked against the real database: 3 users × 54 permissions gave 0 differences.

## Rules and defaults

- "Today" is the date in Asia/Dhaka.
- Attendance percentage = (present + late) ÷ (present + late + absent), the same formula as the reports. Leave and not-marked are not counted. With nothing marked the percentage is `null` (shown as "—").
- Student "not marked" = enrolled students − saved records. "Sections marked" = sections with at least one saved record today.
- Holiday notes: the student card uses holidays that apply to students. The staff card shows a note when the day is a holiday for teachers or for staff.
- All-branches view: active branches only, Head Office first, then by name. Totals are summed per branch from per-branch figures. A student, employee or request belongs to exactly one branch, so nothing is counted twice.
- A single inactive branch can still be opened by someone with organization-wide access.
- The frontend caches the summary for 60 seconds. Changing the branch loads that branch's summary.
- Money is shown in taka with Indian digit grouping, for example ৳ 1,25,000.
- The branch comparison also shows:
  - fees collected today and fees due;
  - the payroll status ("Not started" when a branch has no payroll run);
  - cash and bank together (empty without a fiscal year today);
  - draft vouchers.

## API

### `GET /api/v1/dashboard/summary?branchId=`

`branchId` is optional (UUID). Without it, the response is the organization-wide view.

Response `data`:

```json
{
  "date": "2026-11-21",
  "scope": { "kind": "branch", "branch": { "id": "…", "code": "MUGDA", "name": "Mugda Campus", "isHeadOffice": true, "status": "ACTIVE" } },
  "cards": {
    "fees": { "todayAmount": 12500.5, "todayReceipts": 3, "monthAmount": 125000, "due": 48000, "dueStudents": 12, "overdue": 9000 },
    "exams": { "ongoing": 1, "resultPending": 0, "marksPending": 1, "upcomingDays": 14, "upcoming": [{ "examId": "…", "branchId": "…", "branchName": "Mugda Campus", "name": "2nd Tutorial", "className": "Class 5", "startDate": "2026-12-15" }] },
    "payroll": { "branches": [{ "branchId": "…", "branchName": "Mugda Campus", "run": { "periodYear": 2026, "periodMonth": 11, "status": "APPROVED", "totalNet": 250000, "employeeCount": 11, "paid": 4 } }] },
    "accounts": { "branches": [{ "branchId": "…", "branchName": "Mugda Campus", "fiscalYear": "2026", "cash": 49900, "bank": 0, "monthIncome": 0, "monthExpense": 100, "draftVouchers": 0 }], "totals": { "cash": 49900, "bank": 0, "monthIncome": 0, "monthExpense": 100, "draftVouchers": 0 } },
    "students": { "active": 2 },
    "employees": { "teachers": 1, "staff": 0, "total": 1 },
    "academics": { "classes": 2, "sections": 1 },
    "studentAttendance": { "isHoliday": false, "holidays": [], "enrolled": 1, "present": 0, "late": 0, "absent": 0, "leave": 0, "unmarked": 1, "percentage": null, "sections": 1, "sectionsMarked": 0 },
    "staffAttendance": { "isHoliday": false, "holidays": [], "total": 1, "present": 0, "late": 0, "absent": 0, "leave": 0, "unmarked": 1, "percentage": null },
    "pendingApprovals": { "admissions": 0, "staffLeave": 1, "studentLeave": 0, "total": 1 },
    "absenceAlerts": { "minStreak": 3, "belowPercent": 75, "students": 0, "absentStreak": 0, "lowAttendance": 0 },
    "upcomingHolidays": { "from": "2026-11-21", "to": "2026-12-21", "items": [{ "holidayId": "…", "title": "Victory day", "startDate": "2026-12-16", "endDate": "2026-12-17", "days": 2, "appliesToStudents": true, "appliesToTeachers": true, "appliesToStaff": true }] },
    "notices": { "items": [{ "id": "…", "branch": null, "type": "EXAM", "title": "Half-yearly exam routine", "isPinned": true, "isUrgent": false, "publishOn": "2026-11-20", "hasFile": true }] }
  },
  "branches": null
}
```

- A card is `null` when the viewer has no permission for it. In `pendingApprovals`, a line is `null` when that one permission is missing.
- In the all-branches view, `scope` is `{ "kind": "all", "branchCount": 5 }` and `branches` lists one row per branch: `students`, `teachers`, `staff`, `studentAttendance`, `staffAttendance`, `pendingApprovals` (total), `absenceAlerts` (student count), `feesToday`, `feesDue`, `payrollStatus`, `cashAndBank`, `draftVouchers`. Any cell may be `null`.

Errors: `403 PERMISSION_DENIED` (no `dashboard.read`), `403 BRANCH_ACCESS_DENIED`, `403 GLOBAL_BRANCH_SCOPE_REQUIRED` (all-branches view without organization-wide access), `404 BRANCH_NOT_FOUND`, `400` for an invalid `branchId`.

## Frontend

`/dashboard` (`features/dashboard/components/dashboard-home.tsx`):

- **Branch picker:** offers "All branches" only to users with organization-wide `dashboard.read`. Such users start on it; everyone else starts on their default branch. The picker is hidden when there is only one choice.
- **Card links:** each card links to its module page. The approval lines link only when the viewer can open the list.
- **Empty states:** a message for "no dashboard access" and for "nothing to show".

## Performance

Each call runs a fixed set of queries, plus the staff sheet and the absence-alert report once per branch shown. Against the development database (Neon, us-east-2, about 260 ms per query from Dhaka), a call took about 2.8 s for one branch and 4.1 s for all 5 branches. Almost all of that time is network delay. On a database on the same server (the planned cPanel setup) each query takes about 1 ms. If the all-branches view is slow with real data, the per-branch staff and alert work can be batched later.

## Tests

- Backend `tests/unit/dashboard/dashboard.service.test.ts`: cards per permission, a permission for another branch is not used, all-branches totals and comparison cells, unknown branch, holiday today (audience, Friday), upcoming holidays (recurring, ranges cut at 30 days, later ones left out).
- Frontend `features/dashboard/components/dashboard-home.test.tsx`: branch choices and default, only the returned cards render, switching from all branches to one branch, no-access and nothing-to-show states.

## Deferred

- Charts (trends over days or months). Recharts is not installed; add it when a chart is approved.
- Configurable alert thresholds and a holiday window other than 30 days.
- A cross-branch picker listing branches the user is not assigned to (the picker uses assigned branches, like the other pages).
