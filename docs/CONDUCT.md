# Conduct grades

This is part 2 of Phase 7 step 7. The client decided on 2026-11-25 that the class teacher gives each student a conduct grade of A, B, C or D every semester (see [CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md), exam item 4). The grade is printed on the report card. It does **not** affect the GPA, the result or the merit list.

## Grades

| Grade | Shown as |
| --- | --- |
| A | Excellent |
| B | Good |
| C | Satisfactory |
| D | Needs improvement |

The labels are only in the frontend (`features/conduct/types/conduct.types.ts`). The database stores the letter.

## Rules

- **Sheet:** one conduct sheet is one **semester + section**.
  - It lists the section's active students in roll order.
  - Each student can have one grade per semester and an optional remark of up to 200 characters.
  - The remark can be printed on the report card.
- **Who can give grades:**
  - The section's class teacher (`Section.classTeacherId`), with `marks.approve`. That is the same permission the class teacher uses to lock mark sheets.
  - Anyone with `marks.update` (an exam controller), for any section of the branch.
  - Reading needs `marks.read`.
  - There is no new permission.
- **Saving:**
  - Only the rows that changed are sent.
  - Choosing "—" removes a student's grade.
  - A remark without a grade is refused.
  - A student who is not in the section is refused.
- **Section moves:** if a student moved section since the last save, the next save records the new section.
- **Freeze:** once the annual result of the class is published ([ANNUAL_RESULTS.md](ANNUAL_RESULTS.md)), the grades of every semester of that class and year cannot change (`CONDUCT_CLOSED`, 409). The sheet shows the reason in `closedReason`. Unpublishing the annual result opens them again.
- **Audit:** module `marks`, action `CONDUCT_SAVED`, entity `Semester`. The audit record lists the semester, class and section, how many grades were saved and removed, and each grade change (student number, before, after).

## Database

Migration `20261125150000_student_conduct` adds:

- **Enum `ConductGrade`:** A, B, C or D.
- **Table `StudentConduct`:**
  - Fields: branch, semester, student, section, grade, remarks, who entered it, and the created and updated times.
  - Unique on (semester, student).
  - A check limits remarks to 200 characters.
- **Trigger `StudentConduct_fits_check`:**
  - The semester and the section must belong to the row's branch and to the same academic year.
  - The student must be enrolled in that section in that year.

## API

These routes are under `/api/v1/conduct/branches/:branchId/semesters/:semesterId/sections`.

| Method | Path | Access | Notes |
| --- | --- | --- | --- |
| GET | `/` | `marks.read` | Every section of the semester's year, in class order, with students, graded and `canEdit` |
| GET | `/:sectionId` | `marks.read` | The sheet: one row per student with grade, remark, and who saved it and when |
| PUT | `/:sectionId` | `marks.approve` (class teacher) or `marks.update` | `{ entries: [{ studentId, grade, remarks? }] }`; `grade: null` removes the grade |

**Error codes:**

- `CONDUCT_SEMESTER_NOT_FOUND` (404)
- `CONDUCT_SECTION_NOT_FOUND` (404)
- `CONDUCT_NOT_CLASS_TEACHER` (403)
- `CONDUCT_INVALID` (422, with the refused rows in `details`)

## Screen

The page is **Exams → Conduct grades** (`/conduct`).

1. Choose the branch, the academic year and the semester. Semesters come from Exam setup.
2. The sections table shows the class, section, class teacher and how many students are graded.
   - A class teacher sees only their own sections by default. A checkbox shows all sections.
3. Open a section.
   - Choose a grade and type a remark for each student.
   - "Give everyone without a grade" fills every empty row with one grade. Nothing is saved until **Save grades** is pressed.

## Code

- **Backend:** module `backend/src/modules/conduct`, with controller, interface, routes, service and validation files.
- **Frontend:**
  - `features/conduct`, which has the management page, the sheet panel, the API client and the types.
  - The page `app/(dashboard-group)/conduct`.

## Tests

- **Backend (`tests/unit/conduct/conduct.service.test.ts`, 8 tests):**
  - the save plan: create, update, remove, skip unchanged rows, and the refused rows;
  - the overview's class order, counts and `canEdit`;
  - roll order, saving with an audit record, and a repeat save that writes nothing;
  - refusing other teachers, other branches and unknown sections;
  - `marks.update` access;
  - validation;
  - route wiring.
- **Frontend (`conduct.types.test.ts`):** the form helpers.
- **Real database (2026-11-25),** using a temporary test that was deleted afterwards. Results:
  - Grade A with a remark was saved, then changed to C, then removed.
  - There were 3 audit events.
  - The trigger refused a student who is not enrolled in the section.
  - No rows were left behind.
