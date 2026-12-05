# Marks entry (Phase 7.4)

This is step 4 of the exam plan in [EXAMS.md](EXAMS.md).

A **mark sheet** is one exam, one section and one subject:

- the subject teacher enters the marks and submits the sheet;
- the class teacher verifies and locks it, or sends it back with a reason;
- an administrator can unlock a locked sheet, with a reason.

Every change is kept in `MarkHistory`.

## Rules

### Who can do what

| Action | Permission | Who, in addition |
| --- | --- | --- |
| View sheets | `marks.read` | Anyone with the permission in the branch |
| Enter, save and submit marks | `marks.create` | The subject teacher: a `TeacherAssignment` for that section and subject in the exam's year |
| Verify and lock, or return | `marks.approve` | The class teacher of the section (`Section.classTeacherId`) |
| Any of the above for any sheet | `marks.update` | For an exam controller or admin |
| Unlock | `marks.revoke` | Administrator; a reason is required |

- A teacher is linked to their login through `Employee.userId`.
- The System Admin role has all five permissions.
- To set up teachers, create a role in the role editor:
  - subject teachers get `marks.read` and `marks.create`;
  - class teachers also get `marks.approve`.

### Which students are on a sheet

- Students with an **active** enrollment in the section, in roll order.
- **Compulsory subject:** every student in the section.
- **Optional or 4th subject:** only students who chose it (`StudentSubject`).
  - Choices are made on "Students → Subject choice". See [STUDENT_SUBJECTS.md](STUDENT_SUBJECTS.md).

### When marks can be entered

- The exam must be scheduled. Draft, cancelled and published exams are closed (`MARKS_ENTRY_CLOSED`).
- The subject's exam date must be today or earlier, in Dhaka time.

### Marks

- **Parts:**
  - CQ marks, from 0 to the CQ full marks.
  - MCQ marks, from 0 to the MCQ full marks. They are required when the subject has an MCQ part and refused when it has none.
  - Marks have at most two decimals.
- **Total:** CQ + MCQ, worked out by the server.
- **Absent:** the student has no marks. A remark of up to 200 characters is optional.
- **Clearing a row:** saving it blank clears it ("not entered").
- **Errors:** the whole save is refused if any row is wrong (`MARKS_INVALID`). The error details list each bad row.
- **What is not checked:** pass or fail, grade and GPA belong to step 5. The screen shows totals below the pass marks in red.

### Sheet status

The sheet takes the lowest status among its marks:

| Status | Meaning | Next |
| --- | --- | --- |
| Not started | No marks saved | Teacher saves marks |
| Draft | Teacher is entering | Teacher submits. Every student must have marks or be absent (`MARKS_SHEET_INCOMPLETE`) |
| Submitted | Waiting for the class teacher | Class teacher locks it, or returns it with a reason. Either way the marks cannot change (`MARKS_SHEET_NOT_EDITABLE`) |
| Locked | Final. Who verified it and when are saved | Admin unlocks it with a reason, which makes it a draft again |

Every save, submit, return, lock and unlock is checked against these rules.

### History and audit

- **`MarkHistory`, per student:**
  - `ENTERED` and `UPDATED`, with the values before and after;
  - `SUBMITTED` and `LOCKED`;
  - `RETURNED` and `UNLOCKED`, with the reason.
- **Audit log, module `marks`, one event per sheet action:**
  - `MARKS_SAVED`
  - `MARKS_SUBMITTED`
  - `MARKS_LOCKED`
  - `MARKS_RETURNED`
  - `MARKS_UNLOCKED`

## Database (migration `20261124130000_marks_entry`)

- **Checks on `StudentMark`:**
  - Marks are not negative.
  - An absent student has no marks.
  - The total equals the sum of the parts, or everything is empty.
  - A locked mark has its lock and verify times.
  - Remarks are at most 200 characters.
- **Trigger `StudentMark_fits_check`:**
  - The subject must be part of the exam.
  - CQ and MCQ cannot exceed the exam subject's split.
  - Practical and other marks are refused.
- **Trigger `StudentMark_lock_check`:**
  - A locked mark cannot change or be deleted.
  - Unlocking changes only the status.
- **Checks on `MarkHistory`:**
  - The action must be from the list above.
  - `RETURNED` and `UNLOCKED` need a reason.

## API

All routes are under `/api/v1/marks/branches/:branchId/exams/:examId/sheets`.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `` | `marks.read` | Every section × subject. Each has its student count, entered and absent counts, status, and `canEnter`, `canLock` and `canUnlock` for the current user |
| GET | `/:sectionId/:subjectId` | `marks.read` | The sheet: marks split, `closedReason`, who locked it and when, and the student rows |
| PUT | `/:sectionId/:subjectId` | `marks.create` | `{ entries[{ studentId, cqMarks, mcqMarks, isAbsent, remarks? }] }`. Only the rows sent are saved |
| POST | `/:sectionId/:subjectId/submit` | `marks.create` | Draft to submitted |
| POST | `/:sectionId/:subjectId/lock` | `marks.approve` | Submitted to locked |
| POST | `/:sectionId/:subjectId/return` | `marks.approve` | `{ reason }`. Submitted to draft |
| POST | `/:sectionId/:subjectId/unlock` | `marks.revoke` | `{ reason }`. Locked to draft |

Error codes:

- `MARKS_EXAM_NOT_FOUND`
- `MARKS_SHEET_NOT_FOUND`
- `MARKS_NOT_YOUR_SUBJECT`
- `MARKS_NOT_CLASS_TEACHER`
- `MARKS_UNLOCK_FORBIDDEN`
- `MARKS_ENTRY_CLOSED`
- `MARKS_SHEET_NOT_EDITABLE`
- `MARKS_SHEET_NOT_DRAFT`
- `MARKS_SHEET_NOT_SUBMITTED`
- `MARKS_SHEET_NOT_LOCKED`
- `MARKS_SHEET_INCOMPLETE`
- `MARKS_INVALID`

## Code and screen

- **Backend:** module `backend/src/modules/marks`, with controller, interface, routes, service and validation files. It is mounted at `/marks`.
- **Frontend:** page `/marks`, "Exams → Marks entry" (`features/marks`):
  - Choose the branch, year and exam. Only scheduled or later exams are listed.
  - The sheet list shows section, subject, exam date, how many are entered, and status. "Show only the sheets I enter or lock" is on by default.
  - **The sheet** has one row per student: CQ, MCQ, an Absent box, the total and remarks. Totals below the pass marks are red, and bad input is marked on its row.
  - **Buttons:** Save marks and Submit for the subject teacher; Verify and lock, and Return, for the class teacher; Unlock for the admin. Return and Unlock ask for a reason.

## Tests

- **Backend unit tests (`tests/unit/marks/marks.service.test.ts`):**
  - sheet students and roll order, with optional subjects only for students who chose them;
  - checking marks against the split;
  - when entry opens;
  - sheet status;
  - the request body;
  - rights for the subject teacher, class teacher, admin and others;
  - save with history, unchanged rows and bad rows;
  - the full submit, return, lock and unlock flow, with reasons and audit events.
- **Route test:** `marks.routes.test.ts`.
- **Frontend test:** `marks.types.test.ts` covers the row form, entries, totals and typing mistakes.
- **Real database (2026-11-24),** using a temporary test that was deleted afterwards. It created a scheduled exam for a real class section and used the System Admin. Results:
  - The sheet listed the section's students.
  - Saving one student's marks with the rest absent gave a total of 79.5.
  - The database refused CQ over the full marks, a wrong total, and absent with marks.
  - Submit and lock worked. A locked mark could then not be changed or deleted.
  - History for unlocking without a reason was refused.
  - Unlock worked, and the history read `ENTERED, SUBMITTED, LOCKED, UNLOCKED`.
  - The marks, the exam subject and the exam were deleted afterwards. Its audit rows (request id `tmp-marks`) remain, because the audit log is append-only.

## Printing

Added on 2026-12-02. An open mark sheet has **Print** and **Download CSV** buttons. Both are turned off while there are unsaved changes.

- **Print:** an A4 portrait page with:
  - the logo, institution and branch, and "MARK SHEET";
  - the sheet's status in a box: "DRAFT — marks not final", "SUBMITTED — not yet locked", or "Locked by … on …";
  - the exam, class and section, subject (code, and whether it is the 4th or an optional subject), exam date, full marks (with the CQ/MCQ split) and pass marks;
  - a table of roll, student ID, name, CQ, MCQ, total and remarks. "Absent" spans the marks columns, and marks not yet entered are blank;
  - a summary: students, marks entered, absent, highest and average total (of the students who sat);
  - signature lines for the **Subject teacher** (with the name of whoever entered the marks), the **Class teacher** (with the section's class teacher) and the **Exam controller**.
- **No grades or pass/fail** are printed. They come from the published result.
- **CSV:** roll, student ID, name, CQ, MCQ, total, absent and remarks.
  - It is UTF-8 with a byte-order mark, so Excel reads Bangla names.
  - A cell that would start a spreadsheet formula gets a leading apostrophe.
  - The file name is `marks-<exam>-<class>-<section>-<subject code>.csv`.
- **Permission:** whoever can open the sheet. Both are built in the browser from the loaded sheet, so there is no new route.

## Deferred

- **Exam status:** moving an exam to ongoing or completed automatically. Results (step 5) will do this.
- A history view of a sheet's changes on the screen (the audit log has them).
