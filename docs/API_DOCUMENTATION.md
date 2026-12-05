# API Documentation Baseline

## Versioning

Application endpoints use the `/api/v1` prefix. New domain routers must be mounted below this boundary. A breaking API contract requires a new version rather than silently changing an existing version.

Infrastructure health checks remain intentionally unversioned:

- `GET /health` — process liveness
- `GET /health/ready` — application and database readiness

The existing `GET /` service response remains available for deployment and backwards-compatibility checks.

## Current documentation endpoints

- `GET /api/v1` — API version metadata
- `GET /api/v1/docs` — documentation index
- `GET /api/v1/docs/openapi.json` — OpenAPI 3.1 document
- `POST /api/v1/auth/login` — password login, access-token issue, and refresh-session start
- `POST /api/v1/auth/refresh` — CSRF-protected refresh-session rotation
- `POST /api/v1/auth/logout` — CSRF-protected current-session revocation
- `POST /api/v1/auth/password` — CSRF-protected password change; signs out other sessions ([PASSWORD_CHANGE.md](PASSWORD_CHANGE.md))

The OpenAPI document is intentionally a small foundation. Each domain module must add its paths, request schemas, response schemas, authentication requirements, and permission expectations when that module is implemented.

## Branch management endpoints

- `GET /api/v1/branches` — list branches within the authenticated user's authorized scope
- `GET /api/v1/branches/:branchId` — retrieve one authorized branch
- `POST /api/v1/branches` — create a non-head-office branch; global `branches.create` scope required
- `PATCH /api/v1/branches/:branchId` — update branch contact details; global `branches.update` scope required
- `POST /api/v1/branches/:branchId/activate` — activate a branch; global `branches.update` scope required
- `POST /api/v1/branches/:branchId/deactivate` — deactivate a branch; global `branches.deactivate` scope required

## Academic year endpoints

- `GET /api/v1/academic-years/branches/:branchId` — list academic years in an authorized branch
- `POST /api/v1/academic-years/branches/:branchId` — create an academic year in an authorized branch
- `PATCH /api/v1/academic-years/branches/:branchId/:academicYearId` — update an academic year
- `POST /api/v1/academic-years/branches/:branchId/:academicYearId/current` — set the current academic year
- `POST /api/v1/academic-years/branches/:branchId/:academicYearId/activate` — activate an academic year
- `POST /api/v1/academic-years/branches/:branchId/:academicYearId/deactivate` — deactivate an academic year

## Designation endpoints

See [DESIGNATIONS.md](DESIGNATIONS.md) for rules and error codes.

- `GET /api/v1/designations/branches/:branchId` — list designations in an authorized branch (`employees.read`)
- `POST /api/v1/designations/branches/:branchId` — create a designation (`employees.create`)
- `PATCH /api/v1/designations/branches/:branchId/:designationId` — rename a designation (`employees.update`)
- `POST /api/v1/designations/branches/:branchId/:designationId/activate` — activate (`employees.update`)
- `POST /api/v1/designations/branches/:branchId/:designationId/deactivate` — deactivate (`employees.deactivate`)

## Employee endpoints

See [EMPLOYEES.md](EMPLOYEES.md) for fields, rules, and error codes.

- `GET /api/v1/employees/branches/:branchId` — paginated, filterable employee list (`employees.read`)
- `GET /api/v1/employees/branches/:branchId/:employeeId` — retrieve one employee (`employees.read`)
- `POST /api/v1/employees/branches/:branchId` — create an employee (`employees.create`)
- `PATCH /api/v1/employees/branches/:branchId/:employeeId` — update an employee (`employees.update`)
- `POST /api/v1/employees/branches/:branchId/:employeeId/activate` — activate (`employees.update`)
- `POST /api/v1/employees/branches/:branchId/:employeeId/deactivate` — deactivate (`employees.deactivate`)
- `GET /api/v1/employees/branches/:branchId/:employeeId/photo` — the staff photo (`employees.read`); `PUT` (multipart field `photo`) and `DELETE` change or remove it (`employees.update`). See [ID_CARDS.md](ID_CARDS.md#staff-photos)

## Teacher assignment endpoints

See [TEACHER_ASSIGNMENTS.md](TEACHER_ASSIGNMENTS.md) for rules and error codes. Teacher profile fields are part of the employee endpoints.

- `GET /api/v1/teacher-assignments/branches/:branchId?sectionId=|employeeId=` — list assignments (`academic-setup.read`)
- `GET /api/v1/teacher-assignments/branches/:branchId/teachers` — active teachers for dropdowns (`academic-setup.read`)
- `POST /api/v1/teacher-assignments/branches/:branchId` — assign a teacher (`academic-setup.create`)
- `DELETE /api/v1/teacher-assignments/branches/:branchId/:assignmentId` — remove an assignment (`academic-setup.update`)
- `PUT /api/v1/sections/branches/:branchId/:sectionId/class-teacher` — set or remove (`null`) the section class teacher (`academic-setup.update`)

## Period and class routine endpoints

See [CLASS_ROUTINES.md](CLASS_ROUTINES.md) for rules and error codes.

- `GET /api/v1/periods/branches/:branchId` — list periods (`academic-setup.read`)
- `POST /api/v1/periods/branches/:branchId` — create a period (`academic-setup.create`)
- `PATCH /api/v1/periods/branches/:branchId/:periodId` — update a period (`academic-setup.update`)
- `DELETE /api/v1/periods/branches/:branchId/:periodId` — delete an unused period (`academic-setup.deactivate`)
- `GET /api/v1/class-routines/branches/:branchId?sectionId=|employeeId=` — section or teacher routine (`academic-setup.read`)
- `POST /api/v1/class-routines/branches/:branchId` — add a routine entry (`academic-setup.create`)
- `PATCH /api/v1/class-routines/branches/:branchId/:routineId` — change subject, teacher, or room (`academic-setup.update`)
- `DELETE /api/v1/class-routines/branches/:branchId/:routineId` — remove a routine entry (`academic-setup.update`)
- `GET /api/v1/class-routines/branches/:branchId/substitutes?date=` — a day's classes, who is away, and which classes need cover (`academic-setup.read`); see [SUBSTITUTE_ROUTINE.md](SUBSTITUTE_ROUTINE.md)
- `GET /api/v1/class-routines/branches/:branchId/substitutes/teachers?date=&routineId=` — teachers for one class, free ones first, busy ones with the reason (`academic-setup.read`)
- `POST /api/v1/class-routines/branches/:branchId/substitutes` — assign a one-day substitute `{ routineId, date, teacherEmployeeId }` (`academic-setup.update`)
- `DELETE /api/v1/class-routines/branches/:branchId/substitutes/:substituteId` — remove a substitute for today or later (`academic-setup.update`)

## Admission and student endpoints

See [ADMISSIONS.md](ADMISSIONS.md) for the workflow, rules, and error codes.

- `GET|POST /api/v1/admissions/branches/:branchId` — list or create applications (`admissions.read` / `admissions.create`)
- `GET|PATCH /api/v1/admissions/branches/:branchId/:admissionId` — view or edit a submitted application (`admissions.read` / `admissions.update`)
- `POST /api/v1/admissions/branches/:branchId/:admissionId/approve|reject` — review (`admissions.approve`)
- `POST /api/v1/admissions/branches/:branchId/:admissionId/cancel` — cancel (`admissions.update`)
- `POST /api/v1/admissions/branches/:branchId/:admissionId/enroll` — create the student and enrollment (`students.create`)
- `GET|PUT|DELETE /api/v1/admissions/branches/:branchId/:admissionId/photo` — applicant photo (`admissions.read` / `admissions.create` / `admissions.update`)
- `GET /api/v1/students/branches/:branchId` — paginated student list (`students.read`)
- `GET|PATCH /api/v1/students/branches/:branchId/:studentId` — profile (`students.read` / `students.update`)
- `POST /api/v1/students/branches/:branchId/:studentId/guardians` — add a guardian (`students.update`)
- `PATCH /api/v1/students/branches/:branchId/:studentId/guardians/:guardianId` — update a guardian (`students.update`)
- `PATCH /api/v1/students/branches/:branchId/:studentId/enrollment` — section and roll (`students.update`)
- `GET|PUT|DELETE /api/v1/students/branches/:branchId/:studentId/photo` — view, upload (multipart field `photo`), or remove the photo (`students.read` / `students.update`); see [FILE_STORAGE.md](FILE_STORAGE.md)

## User management endpoints

See [USER_MANAGEMENT.md](USER_MANAGEMENT.md) for scope rules and error codes.

- `GET|POST /api/v1/users` — list or create accounts (`users.read` / `users.create`)
- `GET|PATCH /api/v1/users/:userId` — view or edit (`users.read` / `users.update`)
- `POST /api/v1/users/:userId/activate|suspend|disable` — status (`users.update` / `users.deactivate`)
- `POST /api/v1/users/:userId/reset-password` — temporary password (`users.update`)
- `PUT /api/v1/users/:userId/branches` — branches (`branches.assign`, `branches.revoke`)
- `POST|DELETE /api/v1/users/:userId/roles[/:grantId]` — role grants (`roles-permissions.assign` / `roles-permissions.revoke`)
- `PUT /api/v1/users/:userId/employee` — employee link (`users.update`)
- `GET /api/v1/users/roles`, `GET /api/v1/users/linkable-employees` — form options

## Role endpoints

See [ROLE_MANAGEMENT.md](ROLE_MANAGEMENT.md).

- `GET /api/v1/roles`, `GET /api/v1/roles/permissions` — roles and the permission catalogue (`roles-permissions.read`)
- `POST /api/v1/roles` — create (`roles-permissions.create`, organization-wide)
- `PATCH|DELETE /api/v1/roles/:roleId` — edit or delete an unused role (`roles-permissions.update`, organization-wide)

## Holiday calendar endpoints

See [HOLIDAY_CALENDAR.md](HOLIDAY_CALENDAR.md).

- `GET /api/v1/holidays?year=` and `GET /api/v1/holidays/check?date=` — calendar and date check (`calendar.read`)
- `POST /api/v1/holidays`, `PATCH /api/v1/holidays/:holidayId` — add or edit (`calendar.create` / `calendar.update`, organization-wide)
- `POST /api/v1/holidays/:holidayId/activate|deactivate` — status (`calendar.update` / `calendar.deactivate`)

## Student attendance endpoints

See [ATTENDANCE.md](ATTENDANCE.md).

- `GET /api/v1/attendance/branches/:branchId/sheet?sectionId=&date=` — the day's sheet for a section, with holiday information (`attendance.read`)
- `PUT /api/v1/attendance/branches/:branchId/sheet` — save the sheet (`attendance.create`; changing saved records also needs `attendance.update`)
- `GET /api/v1/attendance/branches/:branchId/reports/monthly|alerts|students/:studentId` — monthly register, absence alerts, one student's year (`attendance.read`)

## Staff attendance endpoints

See [STAFF_ATTENDANCE.md](STAFF_ATTENDANCE.md).

- `GET /api/v1/staff-attendance/branches/:branchId/sheet?date=` — the day's sheet for the branch's employees (`staff-attendance.read`)
- `PUT /api/v1/staff-attendance/branches/:branchId/sheet` — save, with optional check-in and check-out (`staff-attendance.create`; corrections also need `staff-attendance.update`)
- `GET /api/v1/staff-attendance/branches/:branchId/monthly?month=YYYY-MM` — per-employee month summary for payroll (`staff-attendance.read`)

## Leave endpoints

See [LEAVE_MANAGEMENT.md](LEAVE_MANAGEMENT.md).

- `GET /api/v1/leave/types` — leave types (`leave.read`); `POST /api/v1/leave/types`, `PATCH /api/v1/leave/types/:leaveTypeId` — manage (`leave.update`, organization-wide)
- `GET /api/v1/leave/branches/:branchId/requests|preview|balances` — applications, working-day count, yearly balances (`leave.read`)
- `POST /api/v1/leave/branches/:branchId/requests` — apply (`leave.create`)
- `POST /api/v1/leave/branches/:branchId/requests/:requestId/approve|reject` — decide (`leave.approve`); `/cancel` — withdraw (`leave.create`; approved leave also needs `leave.approve`)

## Student leave endpoints

See [STUDENT_LEAVE.md](STUDENT_LEAVE.md).

- `GET /api/v1/student-leave/branches/:branchId/requests|preview` — applications and school-day count (`student-leave.read`); `/students?search=` — student picker (`student-leave.create`)
- `POST /api/v1/student-leave/branches/:branchId/requests` — record (`student-leave.create`)
- `POST /api/v1/student-leave/branches/:branchId/requests/:requestId/approve|reject` — decide (`student-leave.approve`); `/cancel` — withdraw (`student-leave.create`; approved leave also needs `student-leave.approve`)

## Academic content endpoints

See [ACADEMIC_CONTENT.md](ACADEMIC_CONTENT.md).

- `GET /api/v1/academic-content/branches/:branchId/options` — years, classes, subjects, caller's teaching assignments (`academic-content.read`)
- `GET|POST /api/v1/academic-content/branches/:branchId/syllabi` — list (`read`) / add (`create`; teachers only for assigned class + subject)
- `PATCH|DELETE /api/v1/academic-content/branches/:branchId/syllabi/:syllabusId` — own syllabus with `create`, any with `update`
- `GET|PUT|DELETE /api/v1/academic-content/branches/:branchId/syllabi/:syllabusId/file` — download (`read`) / attach or replace (multipart field `file`) / remove
- `GET|POST /api/v1/academic-content/branches/:branchId/class-notes`, `PATCH|DELETE …/class-notes/:noteId`, `GET|PUT|DELETE …/class-notes/:noteId/file` — class notes per section + subject (teachers only for their assigned section); optional http(s) link and availability dates

## Dashboard endpoints

See [DASHBOARD.md](DASHBOARD.md).

- `GET /api/v1/dashboard/summary?branchId=` — today's summary cards for one branch (`dashboard.read` for that branch), or for all active branches with a branch comparison when `branchId` is left out (organization-wide `dashboard.read`); each card also needs its own module permission

## Notice board endpoints

See [NOTICE_BOARD.md](NOTICE_BOARD.md). Every route is under a branch the caller can open. A notice for all branches is reached through any of those branches.

- `GET /api/v1/notices/branches/:branchId?state=&type=&search=` — the branch's notices plus all-branch notices (`notices.read`). Readers get live notices only; drafts, scheduled, expired and archived notices are listed only for people who manage notices.
- `POST /api/v1/notices/branches/:branchId` — save a draft (`notices.create`). `organizationWide: true` needs organization-wide `notices.create`.
- `PATCH /api/v1/notices/branches/:branchId/:noticeId` — edit. Your own drafts need `notices.create`; any notice needs `notices.update`.
- `POST /api/v1/notices/branches/:branchId/:noticeId/status` with body `{ "action": "publish" | "unpublish" | "archive" }` — needs `notices.publish`.
- `DELETE /api/v1/notices/branches/:branchId/:noticeId` — drafts only.
- `GET|PUT|DELETE /api/v1/notices/branches/:branchId/:noticeId/file` — download (`read`; a live notice, or for people who can see the draft) / attach or replace (multipart field `file`) / remove

## Exam setup endpoints

See [EXAMS.md](EXAMS.md). Every route is under `/api/v1/exams/branches/:branchId` and needs that branch.

- `GET …/semesters?academicYearId=` (`exams.read`), `POST …/semesters` (`exams.create`), `POST …/semesters/standard` with `{ academicYearId }` to add 1st, 2nd and Final Semester (`exams.create`), `PATCH …/semesters/:semesterId` (`exams.update`), `DELETE …/semesters/:semesterId` (`exams.deactivate`, only without exams)
- `GET …/types` (`exams.read`, organization-wide types plus the branch's own), `POST …/types` with `{ name, code }` (`exams.create`), `PATCH …/types/:examTypeId` with `{ name?, status? }` (`exams.update`, branch types only)
- `GET …?academicYearId=&semesterId=&classId=&status=` (`exams.read`), `GET …/:examId` (`exams.read`)
- `POST …` with `{ academicYearId, semesterId?, examTypeId, name, classIds[], startDate?, endDate? }` — one exam per class (`exams.create`)
- `PATCH …/:examId` (`exams.update`, draft or scheduled exams), `POST …/:examId/status` with `{ status: "DRAFT" | "SCHEDULED" | "CANCELLED" }` (`exams.update`; scheduling needs dates and a dated routine), `DELETE …/:examId` (`exams.deactivate`, draft or cancelled exams without marks or results)
- Exam subjects and routine: `GET …/:examId/subjects` (`exams.read`); `POST …/:examId/subjects`, `POST …/:examId/subjects/all`, `PATCH …/:examId/subjects/:examSubjectId`, `DELETE …/:examId/subjects/:examSubjectId` (`exams.update`)
- Grading scales are organization-wide, under `/api/v1/exams/grading-scales` with no branch:
  - `GET` lists the versions, newest first. It needs `exams.read`.
  - `POST` with `{ name, effectiveFrom, bands[{ grade, minPercent, gradePoint }] }` adds a version. It needs `exams.create` for all branches.
  - `PATCH /:scaleId` with `{ name?, bands? }` needs `exams.update` for all branches. The grades are fixed once results use the version.
  - `DELETE /:scaleId` needs `exams.deactivate` for all branches. Only the latest version can be deleted, and only while no results use it.

## Marks entry endpoints

See [MARKS.md](MARKS.md). Routes are under `/api/v1/marks/branches/:branchId/exams/:examId/sheets`:

- `GET` lists every section × subject sheet (`marks.read`).
- `GET /:sectionId/:subjectId` returns one sheet (`marks.read`).
- `PUT /:sectionId/:subjectId` with `{ entries[] }` saves marks (`marks.create`, subject teacher).
- `POST …/submit` needs `marks.create`.
- `POST …/lock` and `POST …/return` with `{ reason }` need `marks.approve` (class teacher).
- `POST …/unlock` with `{ reason }` needs `marks.revoke`.

## Conduct grade endpoints

See [CONDUCT.md](CONDUCT.md). Routes are under `/api/v1/conduct/branches/:branchId/semesters/:semesterId/sections`:

- `GET` lists every section of the semester's year, with graded counts (`marks.read`).
- `GET /:sectionId` returns one conduct sheet (`marks.read`).
- `PUT /:sectionId` with `{ entries: [{ studentId, grade: "A"|"B"|"C"|"D"|null, remarks? }] }` saves grades (`marks.approve` as the section's class teacher, or `marks.update`).

## Student subject choice endpoints

See [STUDENT_SUBJECTS.md](STUDENT_SUBJECTS.md). Routes are under `/api/v1/student-subjects/branches/:branchId`:

- `GET /options` needs `students.read`.
- `GET /sections/:sectionId` needs `students.read`.
- `PUT /sections/:sectionId` with `{ students[{ enrollmentId, choices[] }] }` needs `students.update`.

## Result endpoints

See [RESULTS.md](RESULTS.md). Routes are under `/api/v1/results/branches/:branchId/exams/:examId`:

- `GET` needs `results.read`.
- `POST /calculate` needs `results.create`.
- `POST /publish` needs `results.publish`.
- `POST /unpublish` with `{ reason }` needs `results.revoke`. It gives `RESULT_ANNUAL_PUBLISHED` while the annual result of the class is published.
- `GET /tabulation` needs `results.read` and returns the tabulation data. It gives `RESULT_NOT_CALCULATED` before the first calculation.

## Annual result endpoints

See [ANNUAL_RESULTS.md](ANNUAL_RESULTS.md). Routes are under `/api/v1/annual-results/branches/:branchId/years/:academicYearId/classes/:classId`:

- `GET` needs `results.read`. It returns the three semester finals, any problems, and the saved results with attendance and conduct.
- `POST /calculate` needs `results.create`.
- `POST /publish` needs `results.publish`.
- `POST /unpublish` with `{ reason }` needs `results.revoke`.
- `POST /students/:studentId/promotion/approve` and `POST /students/:studentId/promotion/withdraw`, each with `{ reason }`, need `results.approve`. See [PROMOTION.md](PROMOTION.md).

## Fee endpoints

See [FEES.md](FEES.md). Routes are under `/api/v1/fees`.

- **Reading:** `GET /heads`, `GET /list?date=` and `GET /rates?className=` need `fees.read`.
- **Changing** needs access to all branches as well:
  - `POST /heads` needs `fees.create`.
  - `PATCH /heads/:headId` and `PUT /rates` (`{ effectiveFrom, rates }`) need `fees.update`.
  - `DELETE /heads/:headId` and `DELETE /rates/:rateId` need `fees.deactivate`.

## Fee discount endpoints

See [FEES.md](FEES.md#step-2-discounts-and-scholarships). Routes are under `/api/v1/fee-discounts/branches/:branchId`, and every route needs access to the branch.

- **Reading** needs `fees.read`: `GET /` (`?status=&studentId=`), `GET /students?search=` and `GET /students/:studentId/preview?date=`.
- **Requesting and cancelling** need `fees.create`: `POST /` and `POST /:discountId/cancel` (`{ note }`).
- **Deciding and ending** need `fees.approve`:
  - `POST /:discountId/approve` (`{ note? }`);
  - `POST /:discountId/reject` (`{ note }`);
  - `POST /:discountId/end` (`{ endDate, reason }`).

## Fee bill endpoints

See [FEES.md](FEES.md#step-3-monthly-and-one-time-bills). Routes are under `/api/v1/fee-invoices/branches/:branchId`, and every route needs access to the branch.

- **Reading** needs `fees.read`: `GET /setup`, `GET /` (`?kind=&month=&classId=&state=&search=`) and `GET /:invoiceId`.
- **Making bills** needs `fees.create`:
  - `POST /monthly/preview` and `POST /monthly` (`{ month, classId? }`);
  - `POST /one-time/preview` and `POST /one-time` (`{ title, headIds, dueDate, classId?, studentIds? }`).
- **Cancelling** needs `fees.approve`: `POST /:invoiceId/cancel` (`{ reason }`). It is refused once money has been received.

## Fee payment endpoints

See [FEES.md](FEES.md#step-4-payments-receipts-and-fines). Routes are under `/api/v1/fee-payments/branches/:branchId`, and every route needs access to the branch.

- **Reading** needs `fees.read`: `GET /students/:studentId/dues`, `GET /` (`?from=&to=&method=&studentId=&search=`) and `GET /:paymentId` (the receipt).
- **Taking money** needs `fees.create`: `POST /` with `{ studentId, invoiceIds, amount, method, reference?, paidOn?, notes?, idempotencyKey }`. Sending the same key again returns the same receipt.
- **Fines** need `fees.approve`: `POST /bills/:invoiceId/fines` (`{ amount, reason }`) and `POST /fines/:fineId/waive` (`{ reason }`).
- **Reversing and refunding** a whole receipt need `fees.approve` (see [FEES.md](FEES.md#step-5-reversing-and-refunding-a-payment)):
  - `POST /:paymentId/reverse` (`{ reason }`) for a wrong entry;
  - `POST /:paymentId/refund` (`{ reason, method, reference?, refundedOn? }`) when the money is given back.

  Both return the receipt with its `reversal`. The person who took the money gets `FEE_PAYMENT_SELF_REVERSAL` (403) unless they have access to all branches.

## Exam dues endpoints (admit cards and waivers)

See [FEES.md](FEES.md#step-7-dues-and-exams). Routes are under `/api/v1/exam-dues/branches/:branchId`, and every route needs access to the branch.

- `GET /exams/:examId/admit-cards?sectionId=` needs `exams.read`. It returns the exam's students with their dues state and card numbers.
- `POST /exams/:examId/admit-cards` (`{ sectionId?, studentIds? }`) needs `exams.update`. It numbers the cards of students who may have one and returns `printed` and `skipped`.
- `POST /waivers` (`{ kind: ADMIT_CARD | EXAM_RESULT | ANNUAL_RESULT, examId? | academicYearId?, studentId, reason }`) needs `results.approve` or `fees.approve` for the branch.
- `POST /waivers/:waiverId/withdraw` (`{ reason }`) needs `results.approve` or `fees.approve` for the branch.

Result tabulations (`GET /results/.../tabulation`) and annual result sheets now carry `dues` on each row. Report cards leave out withheld students and list them under `withheld`.

## Fee report endpoints

See [FEES.md](FEES.md#step-6-fee-reports). Every route needs `fees.read`.

- **One branch** (routes under `/api/v1/fee-reports/branches/:branchId`; they need access to that branch):
  - `GET /dues` (`?classId=&sectionId=&upToMonth=YYYY-MM&overdueOnly=true&minDue=`);
  - `GET /collection` (`?from=&to=`, at most 366 days);
  - `GET /students/:studentId/ledger` (`?academicYearId=`);
  - `GET /monthly` (`?month=YYYY-MM`).
- **All branches together** (they need access to every branch, otherwise `GLOBAL_BRANCH_SCOPE_REQUIRED`):
  - `GET /api/v1/fee-reports/all/collection`;
  - `GET /api/v1/fee-reports/all/monthly`.

## Year-end promotion endpoints

See [PROMOTION.md](PROMOTION.md#moving-students-to-the-next-class-year-end-promotion). Routes are under `/api/v1/promotions/branches/:branchId` and need `students.update` for the branch.

- `GET /plan?fromYearId=&toYearId=`
- `POST /preview` (`{ fromYearId, toYearId, classId, targetClassId?, promoteAllReason?, decisions? }`)
- `POST /run` (same body)
- `POST /undo` (`{ fromYearId, toYearId, classId, reason }`)

## Transfer and TC endpoints

See [TRANSFERS.md](TRANSFERS.md#api). Routes are under `/api/v1/transfers/branches/:branchId`. They need `students.read`, `students.update` or `students.approve` depending on the action. Waiving unpaid fees also needs `fees.approve`.

- `GET /students/:studentId`, `POST /leaving`
- `GET /transfers?direction=out|in`, `POST /transfers`, `POST /transfers/:transferId/approve|cancel|reject|accept`
- `GET /certificates`, `POST /certificates/:issueId/print`, `POST /certificates/:issueId/cancel`

## Certificate endpoints (testimonial, studentship, transcript)

See [CERTIFICATES.md](CERTIFICATES.md#api). Routes are under `/api/v1/certificates/branches/:branchId`: reading needs `students.read`, issuing and printing `students.update`, and cancelling `students.approve`.

- `GET /students/:studentId`, `GET /certificates`, `POST /certificates`
- `POST /certificates/:issueId/print`, `POST /certificates/:issueId/cancel`

## My work (staff self-service)

See [MY_WORK.md](MY_WORK.md#api). Under `/api/v1/me`, sign-in only, limited to the employee linked to the user: `GET /employee`, `GET /leave`, `GET /leave/preview`, `POST /leave`, `POST /leave/:requestId/withdraw`, `GET /routine`.

## Audit log endpoints

See [AUDIT_LOG.md](AUDIT_LOG.md#api). Read only, `audit-logs.read`: `GET /api/v1/audit-logs` (filters `from`, `to`, `branchId` or `none`, `module`, `action`, `actorId`, `entityId`, `requestId`, `page`, `pageSize`) and `GET /api/v1/audit-logs/options`. Also `GET /api/v1/audit-logs/export` (CSV, at most 5,000 rows) and the history routes `GET /api/v1/audit-logs/students/:studentId/history` and `/employees/:employeeId/history`, which also need `students.read` or `employees.read`.

## Public document check

See [VERIFICATION.md](VERIFICATION.md#api). `GET /api/v1/verify?code=` or `?number=&id=` needs no sign-in and allows 10 lookups a minute per client.

## ID card endpoints (students, staff)

See [ID_CARDS.md](ID_CARDS.md#api). Routes are under `/api/v1/id-cards/branches/:branchId`. Student cards need `students.read` to list and `students.update` to print or replace; staff cards need `employees.read` and `employees.update`.

- `GET /students?academicYearId=&classId=&sectionId=`, `POST /students/print`, `POST /students/cards/:cardId/replace`
- `GET /employees`, `POST /employees/print`, `POST /employees/cards/:cardId/replace`

## Salary setup endpoints

See [PAYROLL.md](PAYROLL.md#step-1-salary-components-and-pay-scales). Routes are under `/api/v1/salary-setup`.

- **Reading** needs `payroll.read`: `GET /components`, `GET /pay-scales` and `GET /pay-scales/:structureId?date=` (the pay scale on a date, with totals and history).
- **Changing** needs access to all branches as well:
  - `POST /components` and `POST /pay-scales` need `payroll.create`.
  - `PATCH /components/:componentId`, `PATCH /pay-scales/:structureId` and `PUT /pay-scales/:structureId/values` (`{ effectiveFrom, values: [{ componentId, value }] }`) need `payroll.update`.
  - `DELETE /components/:componentId`, `DELETE /pay-scales/:structureId` and `DELETE /values/:valueId` need `payroll.deactivate`.

## Employee salary endpoints

See [PAYROLL.md](PAYROLL.md#step-2-employee-salaries). Routes are under `/api/v1/salary-assignments/branches/:branchId`, and every route needs access to the branch.

- **Reading** needs `payroll.read`: `GET /?date=` (every employee's salary on a date), `GET /employees/:employeeId?date=` and `POST /employees/:employeeId/preview` (nothing saved).
- **Changing** needs `payroll.update`:
  - `POST /employees/:employeeId` (`{ structureId, effectiveFrom, note?, values? }`) gives a pay scale from a date, with own values. The same date again replaces it.
  - `POST /bulk` (`{ employeeIds, structureId, effectiveFrom, note? }`) gives one pay scale to several employees, or to none if one cannot take it.
  - `DELETE /assignments/:assignmentId`.

## Salary advance endpoints

See [PAYROLL.md](PAYROLL.md#step-3-salary-advances). Routes are under `/api/v1/salary-advances/branches/:branchId`, and every route needs access to the branch.

- **Reading** needs `payroll.read`: `GET /` (`?status=&search=`), `GET /:advanceId` and `POST /preview` (nothing saved).
- **Changing** needs `payroll.update`:
  - `POST /` (`{ employeeId, amount, givenOn, method, reference?, reason, instalmentCount, firstMonth }`) gives an advance with its monthly instalments.
  - `POST /:advanceId/postpone` (`{ month, reason }`) moves an instalment and the later ones a month.
  - `POST /:advanceId/repay` (`{ repaidOn, method, reference?, note? }`) takes the rest back at once.
  - `POST /:advanceId/cancel` (`{ reason }`) cancels a wrong entry while nothing is recovered.

## Monthly payroll endpoints

See [PAYROLL.md](PAYROLL.md#step-4-monthly-payroll). Routes are under `/api/v1/payroll-runs/branches/:branchId`, and every route needs access to the branch.

- **Reading** needs `payroll.read`: `GET /` (the branch's payrolls) and `GET /months/:month` (`YYYY-MM`: the run, each employee's lines and snapshot, and who has no salary).
- **Changing** needs `payroll.update`:
  - `POST /months/:month/calculate` calculates a month that has ended, or recalculates an open run.
  - `DELETE /months/:month` deletes an open run.
  - `POST /months/:month/submit` (`{ note? }`) sends a calculated payroll to Head Office, and `POST /months/:month/withdraw` (`{ reason }`) takes it back.
- **Head Office** needs `payroll.approve` with access to all branches (see [PAYROLL.md](PAYROLL.md#step-5-submitting-and-approving)):
  - `GET /api/v1/payroll-runs/submitted` lists every branch's submitted payrolls.
  - `POST /months/:month/approve` approves (locks it, marks its advance instalments DEDUCTED).
  - `POST /months/:month/return` (`{ reason }`) sends it back to the branch.
  - `POST /months/:month/revoke` (`{ reason }`) undoes an approval before any salary is paid.
- While a month's payroll is submitted or approved, staff attendance, back-dated employee salaries, leave approvals and the advances on it answer `PAYROLL_MONTH_LOCKED` (409).

## Salary payment endpoints

See [PAYROLL.md](PAYROLL.md#step-6-payslips-and-salary-payments). Routes are under `/api/v1/salary-payments/branches/:branchId`, and every route needs access to the branch.

- `POST /months/:month/pay` (`{ itemIds?, method, paidOn, reference? }`) needs `payroll.update`. It records salaries of an approved payroll as paid (each employee's whole net); with no `itemIds`, everyone still unpaid. The payroll becomes FINALIZED, then PAID.
- `POST /payments/:paymentId/reverse` (`{ reason }`) needs `payroll.update`. It reverses a wrong payment; the record is kept.
- `GET /employees/:employeeId/payslips` needs `payroll.read`. It lists the employee's payslips from approved payrolls.
- `GET /` needs `payroll.read`. It lists the branch's approved payrolls with how much is still to pay, the months owing first.

## Payroll report endpoints

See [PAYROLL.md](PAYROLL.md#step-7-payroll-reports). Every route needs `payroll.read` and reads approved payrolls only. Each returns `{ heading, summary, tables, fileName, signatures }`.

- **One branch** (routes under `/api/v1/payroll-reports/branches/:branchId`; they need access to that branch):
  - `GET /monthly?month=`;
  - `GET /yearly?year=`;
  - `GET /component?year=&component=` (a component id, `ABSENCE` or `ADVANCE`);
  - `GET /employees/:employeeId?year=`;
  - `GET /payments?from=&to=` (at most 366 days);
  - `GET /advances?year=`.
- **All branches:** `GET /api/v1/payroll-reports/all/monthly?month=` needs access to all branches.

## Report card endpoints

See [REPORT_CARDS.md](REPORT_CARDS.md).

- `GET /api/v1/report-cards/branches/:branchId/years/:academicYearId/classes/:classId` needs `results.read`.
- The optional query `sectionId` or `studentId` picks the cards.
- It works only for a published annual result (`REPORT_CARD_NOT_PUBLISHED`, 409).

## Organization profile endpoints

See [ORGANIZATION.md](ORGANIZATION.md). Routes are under `/api/v1/organization`:

- `GET /` and `GET /logo` need any signed-in user.
- `PATCH /`, `PUT /logo` (multipart field `logo`) and `DELETE /logo` need `system-settings.update` for all branches.

## Interactive documentation decision

An interactive Swagger UI is deferred. The project context requests OpenAPI/Swagger when the API surface becomes substantial, while the current API has no approved domain endpoints. Deferring the UI avoids adding an unnecessary runtime dependency and keeps the cPanel deployment surface small.

The machine-readable OpenAPI endpoint is available now so API clients and future documentation tooling have a stable source. Interactive documentation can be added later as a separately reviewed task without changing the versioned API boundary.

## Security boundary

Documentation must never contain secrets, real credentials, production data, password hashes, tokens, internal file paths, or unapproved business rules. Publishing documentation does not replace authentication, permission, or branch-scope enforcement on protected endpoints.
