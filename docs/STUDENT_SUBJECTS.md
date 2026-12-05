# Student subject choice

This screen records which **optional** and **4th** subjects each student takes. It sits between marks entry (step 4) and results (step 5) in [EXAMS.md](EXAMS.md):

- Mark sheets ([MARKS.md](MARKS.md)) list a student for an optional or 4th subject only after the student has chosen it.
- Results will use the 4th subject for the board 4th-subject rule.

## Rules

- **Compulsory subjects** apply to every student in the class and are not stored.
- **Choosable subjects** are the class's subjects for the year whose role in "Class subject assignments" is:
  - **OPTIONAL:** the student may take it as a **main** subject, which counts in the GPA like any other, or as the **4th** subject;
  - **FOURTH:** the student may take it only as the 4th subject.
- A student has **at most one 4th subject**.
- **Who appears:** only students with an **active** enrollment in the section. They are listed in roll order.
- **Marks lock the choice:**
  - Once a student has marks in a chosen subject (any exam of that class and year), the choice cannot be removed.
  - The main/4th role can still change. The result step will use the role in effect at calculation time.
- **Saving:** only the students whose choices changed are saved. If any row is wrong, nothing is saved (`STUDENT_SUBJECT_INVALID`, with the details of each bad row).

## Permissions

No new permissions. This is part of the student record:

- viewing needs `students.read`;
- saving needs `students.update`.

## Database (migration `20261124160000_student_subjects`)

- **Partial unique index `StudentSubject_one_fourth_key`:** one 4th subject per enrollment.
- **Trigger `StudentSubject_fits_check`:**
  - The class subject must be in the student's class and year.
  - It must not be compulsory.
  - A 4th-only subject can only be taken as 4th.
- **Trigger `StudentSubject_unmarked_check`:** a choice with marks cannot be deleted or moved.

## API

Routes are under `/api/v1/student-subjects/branches/:branchId`.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/options` | `students.read` | Active years and sections, for the screen's dropdowns |
| GET | `/sections/:sectionId` | `students.read` | `{ section, subjects[], students[{ enrollmentId, choices[], markedClassSubjectIds[] }] }` |
| PUT | `/sections/:sectionId` | `students.update` | `{ students[{ enrollmentId, choices[{ classSubjectId, role: "OPTIONAL" \| "FOURTH" }] }] }`. Replaces the choices of the students sent |

Audit: `STUDENT_SUBJECTS_SAVED` (module `students`, entity `Section`). It lists each student's added, changed and removed subjects.

## Code and screen

- **Backend:** module `backend/src/modules/student-subjects`, with controller, interface, routes, service and validation files.
- **Frontend:** page `/student-subjects`, "Students → Subject choice":
  - Choose the branch, year, and class and section.
  - The grid has one row per student and one column per choosable subject. Each cell offers **—**, **Main** or **4th**.
  - A row with two 4th subjects is marked red.
  - Subjects that have marks are labelled, and they cannot be set back to **—**.
  - **Save** sends only the changed students. **Undo changes** discards unsaved edits.

## Tests

- **Backend (`tests/unit/student-subjects/student-subject.service.test.ts`):**
  - the choice rules;
  - working out what to add, change and remove;
  - roll order and marked subjects;
  - saving only changes, with audit;
  - refusing bad choices, unknown students, and removing a subject that has marks;
  - the request body and the route wiring.
- **Frontend (`student-subject.types.test.ts`):** the grid helpers, changed students only, and the two-4th-subjects warning.
- **Real database (2026-11-24),** using a temporary test with temporary subjects, class subjects and an exam. They were all deleted afterwards, and a follow-up check found nothing left. Results:
  - A student took one subject as 4th, then switched it to main and took the other as 4th, in one save.
  - The database refused a second 4th subject, and a 4th-only subject taken as main.
  - After a mark was entered, the service and the database both refused to remove that subject.
  - The mark sheet for the optional subject then listed the student.
