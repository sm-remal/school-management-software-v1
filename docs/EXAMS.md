# Exams (Phase 7)

Phase 7 is built step by step. This document covers:

- **Step 1 (7.1):** semesters, exam types and exams.
- **Step 2 (7.2):** exam subjects, marks split and exam routine.
- **Step 3 (7.5):** grading scale.

Later steps (marks entry, results, report cards) will add their own sections.

## Client decisions (2026-11-23)

| Topic | Decision |
| --- | --- |
| Structure | Academic year → Semester (1st / 2nd / Final) → Exam (for example "2nd Tutorial", "Semester Final") |
| Exam kinds | Tutorial, Half-yearly, Semester Final, Annual |
| Sections | One exam covers every section of a class |
| Branch types | Madrasah, Qawmi, School and Hifz use the same exam rules |
| Marks | CQ only, or CQ + MCQ; full marks 100; pass on the subject total (33%); no practical |
| Grading | Bangladesh board scale and the board 4th-subject rule |
| Marks workflow | The subject teacher enters marks; the class teacher verifies and locks |
| Result | Failing any subject fails the result; no grace marks; the annual result uses all exams; attendance/behaviour marks will exist |
| Merit | Class-wise; GPA, then total marks, then roll; no position for a failed student |
| Publishing | An admin publishes. A result is not withheld once a set minimum fee is paid |
| Admit card | Needed; withheld for unpaid fees. Seat plan not needed for now |
| Print language | English |

**Still open:** the weight of each exam in the annual result; how attendance/behaviour marks are given; the minimum fee for results and admit cards; sample layouts and signatories; who unlocks marks after lock (default: admin only, with a reason).

## Step 1 (7.1): semesters, exam types and exams

### Data

Migration `20261123140000_exam_semesters`:

- New table **`Semester`**: branch, academic year, name, sequence (order, 1–12) and optional start and end dates. The name and the sequence are each unique within a year.
- **`Exam.semesterId`** (optional). A year-level exam such as Annual can have no semester.
- Database checks:
  - date order on `Semester` and `Exam`;
  - the semester's branch matches (the `Semester_branch_refs_check` trigger and the extended `Exam_branch_refs_check` trigger);
  - an exam's semester belongs to the exam's academic year (`Exam_semester_year_check`).
- Seeds four **organization-wide exam types** (`branchId` NULL): Tutorial, Half-yearly, Semester Final and Annual.

No existing data was affected: the exam tables were empty.

### Rules

**Semesters**

- Can only be added to an active academic year of the branch.
- Dates are optional. When set, they must be inside the academic year and must not overlap another semester of that year.
- "Add 1st, 2nd and Final Semester" creates the three standard semesters and skips any whose name or number already exists.
- New dates cannot leave an existing exam of the semester outside them (`SEMESTER_EXAMS_OUTSIDE`).
- A semester can be deleted only if it has no exams (`SEMESTER_IN_USE`).

**Exam types**

- Organization-wide types are shared by every branch and cannot be changed from a branch (`EXAM_TYPE_GLOBAL`).
- A branch may add its own type. The code uses capital letters, digits and underscores, and must not repeat any code the branch can see, organization-wide ones included.
- Branch types can be renamed or deactivated. An inactive type cannot be used for new exams.

**Exams**

- An exam belongs to one class and covers all of its sections. Choosing several classes creates one exam per class in a single transaction.
- Year, class, semester and type must belong to the branch. The year must be active, and the semester must be in that year. Every problem is reported together (`EXAM_CONTEXT_INVALID`, `details.fields[]` with reasons `NOT_FOUND`, `INACTIVE`, `OTHER_YEAR`).
- The name is unique per class and year, ignoring case. The error lists the clashing classes (`EXAM_ALREADY_EXISTS`).
- Dates are optional while the exam is a draft. When set, they must be in order and inside both the academic year and the semester's dates.

Statuses:

| From | Can move to |
| --- | --- |
| Draft | Scheduled (needs start and end dates, and, since step 2, at least one subject with every subject dated), Cancelled |
| Scheduled | Draft, Cancelled |
| Cancelled | Draft (reopen) |
| Ongoing, Completed, Published | Set by later steps (marks and results) |

- Editing is allowed while the exam is a draft or scheduled. A scheduled exam must keep its dates.
- Deleting is allowed for a draft or cancelled exam with no marks, results, admit cards or seat plans (`EXAM_NOT_DELETABLE`, `EXAM_IN_USE`). Its exam subjects are deleted with it.
- Class and academic year cannot be changed. Delete the exam and create it again instead.

### Permissions

New permission module `exams`, granted to System Admin in the bootstrap manifests (run `npm run db:seed`):

| Permission | Allows |
| --- | --- |
| `exams.read` | View semesters, exam types and exams |
| `exams.create` | Add semesters, branch exam types and exams |
| `exams.update` | Edit semesters and exams; schedule, cancel or reopen exams; edit or deactivate branch exam types |
| `exams.deactivate` | Delete unused semesters, and draft or cancelled exams |

Give a Branch Admin or an Exam Controller role these permissions in the role editor. Teachers will need only `exams.read` once marks entry exists.

### API

See [API_DOCUMENTATION.md](API_DOCUMENTATION.md#exam-setup-endpoints). All routes are under `/api/v1/exams/branches/:branchId`.

Audit events (module `exams`):

- `SEMESTER_CREATED`, `SEMESTER_UPDATED`, `SEMESTER_DELETED`
- `EXAM_TYPE_CREATED`, `EXAM_TYPE_UPDATED`
- `EXAM_CREATED`, `EXAM_UPDATED`, `EXAM_STATUS_CHANGED`, `EXAM_DELETED`

### Code

**Backend** (`backend/src/modules/exams/`), in the 5-file layout:

- `exam.interface.ts`, `exam.validation.ts`, `exam.controller.ts`, `exam.routes.ts`
- three services: `exam.service.ts`, `semester.service.ts` and `exam-type.service.ts`

**Frontend:**

- The page is `/exams` (menu **Exams → Exam setup**), in `features/exams/`.
- Controls: branch and academic year (the current year is chosen first).
- Three tabs:
  - **Exams:** filter by semester and class; create for several classes; edit; Schedule, Cancel, Reopen; Delete.
  - **Semesters:** add one, or the standard three; edit; delete.
  - **Exam types:** add a branch type; activate or deactivate it.

### Tests

- **Backend:** `tests/unit/exams/semester.service.test.ts` and `exam.service.test.ts` (26 tests) cover:
  - year, branch and date rules;
  - overlap;
  - standard semesters;
  - the exam-type scope;
  - creating for several classes;
  - reporting every invalid reference together;
  - name clashes;
  - status moves;
  - edit and delete limits.
- **Frontend:**
  - `exam.types.test.ts` covers the status buttons, edit and delete limits, date labels and the next semester number;
  - the navigation test covers the menu entry.
- **Real database** (2026-11-23), using a temporary test that was deleted afterwards:
  - The four organization-wide types are listed.
  - The standard semesters are created.
  - An exam is created for one class.
  - A second exam with the same name in different letter case is refused.
  - Scheduling works.
  - A scheduled exam cannot be deleted.
  - A semester that has exams cannot be deleted.
  - The database refuses an exam whose semester is in another academic year. This was checked in a rolled-back transaction.
  - The database refuses an end date before the start date.
  - The draft exam is deleted.
  - All test rows were removed.

## Step 2 (7.2): exam subjects and routine

Each exam lists its subjects. For each subject it records how the marks are split, the pass marks, and the date, time and room.

### Data

There are no new columns. `ExamSubject` already had the fields (date, start and end time, room, CQ, MCQ and practical marks, full marks and pass marks).

Migration `20261123170000_exam_subjects` adds database checks:

- Every marks part is above 0.
- Full marks = CQ + MCQ + practical.
- Pass marks are between 0 and the full marks.
- The start and end time are both set or both empty. Time format and order were already checked.
- A room, if set, is not blank.
- The subject belongs to the exam's branch (trigger `ExamSubject_branch_check`, because `ExamSubject` has no `branchId`).
- An index on (`examId`, `examDate`) supports the routine.

`ClassSubject` also has marks columns, but no screen sets them, so they are not used. Practical marks are not used, per the client.

### Rules

**Subjects**

- Only subjects assigned to the exam's class for that academic year can be added (Class subject assignments). The subject must be active. Each subject appears once per exam.
- The subject's role (compulsory, optional, 4th subject) comes from the class assignment and is shown in the list.
- **Add all class subjects** adds every missing active class subject with the same marks split and no routine. It is only offered for a draft exam.

**Marks**

- CQ only, or CQ + MCQ. Full marks are the sum, and the client default is CQ 100.
- Pass marks default to 33% of full marks, rounded up: 33 of 100, 17 of 50. They can be changed.
- If the split changes and the total stays the same, custom pass marks are kept. If the total changes, pass marks go back to 33% unless new pass marks are given.
- Once marks are entered for a subject (step 4), its split and pass marks are locked and it cannot be removed (`EXAM_SUBJECT_HAS_MARKS`). Its date, time and room can still change.

**Routine**

- The date must fall within the exam's dates. If the exam has no dates yet, it must fall within the academic year (`EXAM_SUBJECT_DATE_OUTSIDE`).
- The date cannot be a students' holiday: a Friday or a holiday in the calendar (`EXAM_SUBJECT_ON_HOLIDAY`).
- Two subjects of the same exam cannot overlap in time on the same day (`EXAM_SUBJECT_TIME_CLASH`). A morning and an afternoon paper on one day are allowed.
- Exams of different classes are not checked against each other, because their students are different.

**Effect on the exam**

- **Scheduling** needs at least one subject (`EXAM_SUBJECTS_REQUIRED`), and a date for every subject (`EXAM_SUBJECT_DATES_REQUIRED`).
- On a scheduled exam:
  - every subject keeps a date;
  - a new subject must come with a date.
- **Changing the exam dates** cannot leave a subject's date outside them (`EXAM_SUBJECT_DATES_OUTSIDE`).
- **When subjects can change:** only while the exam is a draft or scheduled (`EXAM_NOT_EDITABLE`).

### API

All routes are under `/api/v1/exams/branches/:branchId/:examId/subjects`. Reading needs `exams.read`. Every change needs `exams.update`, because it is part of editing the exam.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `` | Returns `{ exam, subjects[], notAdded[] }`. Subjects are in routine order: date, then time. `notAdded` lists the class subjects not in the exam yet |
| POST | `` | `{ subjectId, cqFullMarks, mcqFullMarks?, passMarks?, examDate?, startTime?, endTime?, room? }` |
| POST | `/all` | `{ cqFullMarks = 100, mcqFullMarks?, passMarks? }`. Returns the updated list |
| PATCH | `/:examSubjectId` | Any of the fields above. A time change sends both times |
| DELETE | `/:examSubjectId` | Removes the subject |

Audit actions (module `exams`, entity `ExamSubject`):

- `EXAM_SUBJECT_ADDED`
- `EXAM_SUBJECT_UPDATED`
- `EXAM_SUBJECT_REMOVED`

### Code and screen

- **Backend:** `exam-subject.service.ts`, plus additions to the exams interface, validation, controller and routes files.
- **Frontend:** each exam row has a **Subjects & routine** button. It opens:
  - the routine table: date, time, subject with its role, marks split, pass marks and room;
  - **Add all class subjects** and **Add one subject**;
  - **Edit** and **Remove** on each row.
  - The form fills in pass marks at 33% until you type your own.
  - When you edit, only the fields you changed are sent, so a room change still works after marks are entered.

### Tests

- **Backend:** `exam-subject.service.test.ts` has 16 tests, and `exam.service.test.ts` has 2 new ones for scheduling and date changes.
- **Frontend:** `exam-subject-panel.test.ts` covers labels, the form checks and sending only changed fields.
- **Real database** (2026-11-23), using a temporary test that was deleted afterwards. It used class 12, which has one class subject. Results:
  - Scheduling with no subjects was refused.
  - **Add all** added the subject with CQ 70 + MCQ 30 = 100 and pass marks 33.
  - Scheduling with an undated subject was refused.
  - A Friday was refused, and so was a date outside the exam.
  - The database refused full marks that did not match the parts, pass marks above full marks, and a subject from another branch. The last was checked in a rolled-back transaction.
  - Scheduling worked once the routine was complete.
  - Clearing a subject's date on the scheduled exam was refused.
  - Moving the exam start date past a subject's date was refused.
  - Deleting the exam also deleted its subjects.
  - The time-clash check needs two subjects in one class, so it is covered by unit tests only.

## Step 3 (7.5): grading scale

The client chose the Bangladesh board scale. The migration seeds it, and it can be changed later through new versions.

### Data

- Migration `20261124100000_grading_scales` uses the existing `GradingScale` and `GradeBand` tables.
- **Seeded scale:** "Bangladesh board scale", in effect from the beginning:

| Grade | Marks % | Grade point |
| --- | --- | --- |
| A+ | 80 – 100 | 5.00 |
| A | 70 – 79.99 | 4.00 |
| A- | 60 – 69.99 | 3.50 |
| B | 50 – 59.99 | 3.00 |
| C | 40 – 49.99 | 2.00 |
| D | 33 – 39.99 | 1.00 |
| F | 0 – 32.99 | 0.00 |

- **Database checks:**
  - The name and grade cannot be blank. A grade has at most 5 characters.
  - Two organization-wide versions cannot cover the same day (exclusion constraint `GradingScale_global_no_overlap`).
  - Once a `StudentResult` uses a scale, triggers stop its bands from changing and stop the scale from being deleted.

### Rules

- **Scope:** one scale for the whole organization. The table can also hold branch, class, group or medium scales, but the screen and API do not offer them. The client did not ask for them.
- **Versions:**
  - Each version is in effect from its start date until the day before the next version starts.
  - Adding a version closes the latest one automatically.
  - A new version must start after the latest version's start (`GRADING_SCALE_START_TOO_EARLY`).
  - The start date cannot be edited. To change it, delete the latest version and add it again.
- **Which version applies:** results (step 5) will use the version in effect on the exam's start date, through `scaleForDate`. Each result saves the scale it used.
- **Bands:**
  - The user enters the grade, its start percentage and its grade point.
  - Each band runs up to 0.01 below the next band's start. The top band ends at 100.
  - `gradeFor` returns the band for a percentage. The result step will use it.
  - The checks (`GRADING_BANDS_INVALID`):
    - 2 to 15 bands, with at most two decimals.
    - Grades and start percentages are unique.
    - One band starts at 0%.
    - A higher band has more grade points.
    - The lowest band is the fail grade, with 0 points.
- **Edit:**
  - The name can always change.
  - Once results use a version, its grades cannot change (`GRADING_SCALE_IN_USE`).
- **Delete:**
  - Only the latest version can be deleted (`GRADING_SCALE_NOT_LATEST`).
  - It must not be in use, and it must not be the only version (`GRADING_SCALE_LAST`).
  - The version before it then runs on with no end date.
- **Not in this step:** the 4th-subject rule, GPA and pass/fail are applied when results are calculated (step 5).

### API

Routes are under `/api/v1/exams/grading-scales`. They have no branch, because the scale is organization-wide.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `` | `exams.read` | Versions, newest first, each with `isCurrent` (in effect today, Dhaka time), `inUse` and `bands[]` |
| POST | `` | `exams.create` for all branches | `{ name, effectiveFrom, bands[{ grade, minPercent, gradePoint }] }` |
| PATCH | `/:scaleId` | `exams.update` for all branches | `{ name?, bands? }` |
| DELETE | `/:scaleId` | `exams.deactivate` for all branches | Latest version only |

A user whose grant covers only some branches gets `GLOBAL_BRANCH_SCOPE_REQUIRED`.

Audit actions (module `exams`, entity `GradingScale`, no branch):

- `GRADING_SCALE_CREATED`
- `GRADING_SCALE_CLOSED`
- `GRADING_SCALE_UPDATED`
- `GRADING_SCALE_DELETED`
- `GRADING_SCALE_REOPENED`

### Code and screen

- **Backend:** `grading-scale.service.ts`, plus additions to the exams interface, validation, controller and routes files.
- **Frontend:** the **Grading scale** tab on `/exams` (`grading-scale-panel.tsx`):
  - It shows each version with its period, **Current** and **Used by results** badges, and its grade table.
  - **Add new version** opens a form filled in from the newest version.
  - **Edit** changes the name and, while the version is unused, the grades.
  - **Delete** appears on the latest unused version.
  - The buttons show only to users with an organization-wide grant.

### Tests

- **Backend unit tests (`grading-scale.service.test.ts`):**
  - band checks, upper limits and grade lookup at the edges (79.99 gives A, 33 gives D, 32.99 gives F);
  - picking the version for a date;
  - adding a version and closing the latest one;
  - refusing an early start;
  - editing and deleting rules;
  - audit actions.
- **Route test:** `exam.routes.test.ts` covers the four new routes.
- **Frontend:** `grading-scale-panel.test.ts` covers the form parsing and the period label.
- **Real database (2026-11-24),** using a temporary test that was deleted afterwards. Results:
  - The board scale was seeded with 7 bands, is current, and 79.99 gives A while 33 gives D.
  - A version from 2099-01-01 closed the board scale on 2098-12-31. `scaleForDate` picked the right version on each side of that date.
  - A second version starting on the same day was refused.
  - Inserting an overlapping version directly was refused by the database.
  - Editing the bands set the right upper limits.
  - In a rolled-back transaction, a result using the version blocked deleting its bands.
  - Deleting the test version reopened the board scale with no end date.
  - The test's audit rows (request id `tmp-grading`) remain, because the audit log is append-only.

## Next steps

| Step | Content |
| --- | --- |
| 3 (7.5) | Done: grading scale |
| 4 (7.4) | Done: marks entry. See [MARKS.md](MARKS.md) |
| 5 (7.6) | Done: single-exam result. See [RESULTS.md](RESULTS.md). Student subject choice: [STUDENT_SUBJECTS.md](STUDENT_SUBJECTS.md) |
| 6 (7.7, 7.8) | Done: tabulation sheet, merit list and summary, with CSV and print. See [RESULTS.md](RESULTS.md#step-6-tabulation-sheet-merit-list-and-summary) |
| 7 | Done: organization logo ([ORGANIZATION.md](ORGANIZATION.md)), conduct grades ([CONDUCT.md](CONDUCT.md)), annual result ([ANNUAL_RESULTS.md](ANNUAL_RESULTS.md)), promotion status ([PROMOTION.md](PROMOTION.md)) and printable report cards ([REPORT_CARDS.md](REPORT_CARDS.md)) |
| 8 (7.3, 7.7) | Admit cards and withholding for unpaid fees: done in Phase 8 step 7 ([FEES.md](FEES.md#step-7-dues-and-exams)). PDF output waits for 11.5 |
