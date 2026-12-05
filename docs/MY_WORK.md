# My work: staff self-service

This follows client decision 27 of 2026-11-25: staff use their own accounts for their leave and their routine. The defaults were approved on 2026-12-01. Marks entry by subject teachers already worked this way ([MARKS.md](MARKS.md)).

## Who can use it

- Any signed-in user linked to an **active employee**. The link is made on the **Users** page (`Employee.userId`).
- No permission is needed. Every call is limited to that employee, and the request cannot name another one.
- The sidebar group **My work** appears only for linked users. Other users who open the pages see "Your account is not linked to an active employee" (`ME_NOT_AN_EMPLOYEE`, 403).

## My leave (`/my-leave`)

- **Balances:** each active leave type for the chosen year, shown as "8 of 10 left (+2 pending)".
- **Applying:** choose a leave type, the dates and an optional reason.
  - The screen shows how many working days the dates cover.
  - The rules are those of the Leave module ([LEAVE_MANAGEMENT.md](LEAVE_MANAGEMENT.md)): Fridays and holidays are not counted, and the quota, overlap, one-calendar-year and employment-dates checks all apply.
  - The application is **pending** until the branch admin approves or rejects it on the Leave page. Nobody can review their own application.
- **Withdrawing:** an employee can withdraw only their own **pending** application. To cancel an approved leave, the office uses the Leave page, which needs `leave.approve`.
- **History:** the employee's applications for the chosen year, with status and the reviewer's remarks.
- **Audit:** the usual leave actions (`LEAVE_REQUESTED`, `LEAVE_CANCELLED`). The audit record's user is the employee, and its data has `selfService: true`.
- The office can still enter leave for any employee of its branch with `leave.create`, as before.

## My routine (`/my-routine`)

- **Weekly grid:** the teacher's regular classes in the branch's **current academic year**. Each class shows the day, period and time, subject, class, section and room. Days without classes are left out. A **Print** button prints the page.
- **Substitute classes:** for the seven days from today (Bangladesh date):
  - classes the teacher covers for a colleague ("You take English, Class 4 · A, for Rahim");
  - the teacher's own classes that a colleague covers ("Karim takes your English class").
- A staff member with no classes sees "No classes".

## API

All routes are under `/api/v1/me` and need only a signed-in user:

| Route | Notes |
| --- | --- |
| `GET /employee` | The linked active employee, or `null` |
| `GET /leave?year=` | The employee, active leave types, balances and the year's applications. The year defaults to the current one |
| `GET /leave/preview?fromDate=&toDate=` | Working days in the range |
| `POST /leave` | `{ leaveTypeId, fromDate, toDate, reason? }`. Any `employeeId` in the body is ignored |
| `POST /leave/:requestId/withdraw` | Only the user's own pending application (`ME_LEAVE_NOT_FOUND` 404, `ME_LEAVE_NOT_PENDING` 409) |
| `GET /routine` | `academicYear`, `entries`, `from`, `to`, `substitutes` |

The code is in `backend/src/modules/me`. It reuses the leave service and reads the routine tables directly. There was no migration and no new permission.
