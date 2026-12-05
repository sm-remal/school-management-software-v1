# Single-exam results (Phase 7.6)

This is step 5 of the exam plan in [EXAMS.md](EXAMS.md). Results are calculated from **locked** marks ([MARKS.md](MARKS.md)) with the grading scale ([EXAMS.md](EXAMS.md#step-3-75-grading-scale)), then published by an administrator.

## Rules (client decisions of 2026-11-23)

### Which subjects count

- Each student is graded on the exam's **compulsory** subjects.
- They are also graded on the optional or 4th subjects they chose ([STUDENT_SUBJECTS.md](STUDENT_SUBJECTS.md)).
- An optional subject taken as **main** counts like a compulsory subject.

### Subject grade

- The percentage is the total divided by the subject's full marks, times 100.
- The grade and grade point come from the grading scale version in effect on the exam's start date.
- **Fail grade (F, 0 points):**
  - absent;
  - below the subject's **pass marks**;
  - or in a 0-point band.
- Each mark keeps the grade and grade point it was given (`StudentMark.grade` and `gradePoint`).

### GPA (board rule)

```
GPA = ( sum of main subject grade points + max(0, 4th subject grade point − 2) ) ÷ number of main subjects
```

- **Cap:** the GPA is at most the top grade point, 5.00.
- **Rounding:** two decimals.
- **4th subject:** only points above 2.00 add to the GPA. Failing the 4th subject does not fail the result.
- **Overall grade:** the band with the highest grade point not above the GPA (5.00 is A+, 4.00–4.99 is A, 3.50–3.99 is A-, and so on).

### Outcome

| Outcome | When | GPA | Merit |
| --- | --- | --- | --- |
| Passed | Every main subject passed | Board formula | Yes |
| Failed | Any main subject failed (including absent) | 0.00, grade F | No |
| Absent | Absent in every subject | 0.00, grade F | No |

### Merit

- **Class merit** covers passed students only. They are ordered by GPA (high first), then total marks (high first), then roll number. Ties therefore do not share a position.
- **Section merit** is the same order within each section.
- **Total marks** include every subject the student sits, the 4th subject too.

### When results can be calculated

- **Exam status:** scheduled. Draft and cancelled exams are refused (`RESULT_EXAM_NOT_READY`).
- **Marks:** every student must have marks or be absent in every subject they sit, and every mark must be **locked** (`RESULT_MARKS_NOT_READY`).
  - The error and the screen list each sheet that is not ready, for example "Section A — Bangla: 3 not locked".
- **Scale:** a grading scale must cover the exam's start date (`RESULT_NO_SCALE`).
- **Recalculating:**
  - Calculating again replaces the earlier results.
  - The screen shows whether the saved results still match the marks (`calculated`).

### Publish and unpublish

- **Publish:**
  - It calculates once more, so the published results always match the locked marks.
  - Then it marks the results and the exam as **published**.
- **After publishing:**
  - Marks cannot change or be unlocked. The service checks this, and so does a database trigger.
  - The exam cannot be edited.
  - The grading scale's grades are fixed, because results use them.
- **Unpublish** (`results.revoke`):
  - It needs a reason, which goes to the audit log.
  - The exam goes back to scheduled and the results to draft.
  - The marks can then be unlocked and corrected, and the results published again.

## Permissions

| Permission | Allows |
| --- | --- |
| `results.read` | View results |
| `results.create` | Calculate results |
| `results.publish` | Publish results |
| `results.revoke` | Unpublish results, with a reason |

The System Admin role has all four.

## Database (migration `20261124190000_exam_results`)

- **Checks on `StudentResult`:**
  - GPA is from 0 to 10, and ranks are positive.
  - Only passed students have ranks.
  - A published result has a publish time.
- **Check on `StudentMark.gradePoint`:** from 0 to 10.
- **Trigger `StudentMark_published_check`:**
  - The marks and status of a published exam's marks cannot change, and they cannot be deleted.
  - The saved grade can still be written.
- **Results:** saved together in one transaction. The marks' grades are written with one statement.

## API

Routes are under `/api/v1/results/branches/:branchId/exams/:examId`.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `` | `results.read` | Exam, scale name, `calculated`, `problems[]`, subjects, a row per student, and a summary |
| POST | `/calculate` | `results.create` | Calculates and saves draft results |
| POST | `/publish` | `results.publish` | Recalculates and publishes |
| POST | `/unpublish` | `results.revoke` | `{ reason }` |

Each row has:

- `subjects` keyed by subject id, each with `{ totalMarks, grade, gradePoint, isAbsent, isFourth }`;
- `totalMarks`, `gpa`, `grade`, `outcome`, `classRank` and `sectionRank`.

Audit actions (module `results`, entity `Exam`):

- `RESULTS_CALCULATED`
- `RESULTS_PUBLISHED`
- `RESULTS_UNPUBLISHED`

## Code and screen

- **Backend:** module `backend/src/modules/results`, with controller, interface, routes, service and validation files. The pure functions `computeResults`, `subjectResult`, `letterFor` and `readinessProblems` hold the rules.
- **Frontend:** page `/results`, "Exams → Results":
  - Choose the branch, year and exam.
  - **Not ready:** the screen lists the sheets that are not ready.
  - **Buttons:** Calculate (Recalculate), Publish, and Unpublish (with a reason).
  - **Table:** merit (class and section), roll, student, each subject's marks and grade (4th subject marked, failed grades in red), total, GPA, grade and result. It is sorted by merit.

## Tests

- **Backend unit tests (`tests/unit/results/result.service.test.ts`):**
  - **GPA and the 4th subject:** the board rule, the 5.00 cap, a 4th subject at or below 2.00, and a failed 4th subject.
  - **Failing:** a subject's own pass marks, a failed or absent main subject, absent in everything, and an optional subject taken as main.
  - **Merit:** class and section ranks, and the tie-breaks.
  - **Grades and readiness:** GPA to letter, and the readiness messages.
  - **Flow:** the service flow and the route wiring.
- **Frontend:** `result.types.test.ts` covers the cell and GPA labels and the result state.
- **Real database (2026-11-24),** using a temporary test that was deleted afterwards. It used a temporary exam for a real class with locked marks. Results:
  - With no marks, calculation was refused.
  - With locked marks:
    - The results were calculated, and every mark got its grade. First place had GPA 5.00 and merit 1.
    - The database refused a merit position for a failed result.
  - After publishing:
    - The database refused unlocking a mark of the published exam.
    - The database refused changing the scale's bands.
    - Calculating again was refused.
  - Unpublish moved everything back to draft.
  - The exam, its marks and its results were deleted afterwards, and a check found nothing left. Its audit rows (request id `tmp-results`) remain, because the audit log is append-only.

## Step 6: tabulation sheet, merit list and summary

### Where

The results page (`/results`) has four tabs once an exam is chosen:

- **Results** (step 5);
- **Tabulation sheet**;
- **Merit list**;
- **Summary**.

### How the reports work

- **Data:** each report reads `GET …/exams/:examId/tabulation` (`results.read`).
  - It returns the saved marks with the grade saved at calculation time, every saved result, the subjects with their marks split, the sections, the grading scale's grades, and a header with the organization, branch name and address.
  - Before the first calculation it answers `RESULT_NOT_CALCULATED`, and the screen asks you to calculate first.
- **Section:** choose **All sections** or one section.
- **Building the reports:** they are built in the browser by pure functions in `features/results/types/result-report.types.ts`. The screen, the CSV and the print view therefore show the same table.

### Reports

| Report | Content |
| --- | --- |
| **Tabulation sheet** | One row per student: roll, name, student number and section. For each subject: CQ, MCQ (when the subject has it), total, grade and grade point. Then total, GPA, grade, result, class merit and section merit |
| **Merit list** | Passed students only. All sections shows **class merit**; one section shows **section merit** |
| **Summary** | Three tables: pass and fail per section (and the whole class, with pass rate); students per overall grade; and per subject (full and pass marks, sat, absent, passed, failed, top-grade count, highest and average marks) |

On the tabulation sheet:

- "Abs" means absent.
- A 4th subject's grade is marked with `*`.
- An empty subject cell means the student does not take that subject.

### Header, CSV and print

- **Header on every report:**
  - organization name, and branch with address;
  - report and exam name;
  - class, section and grading scale;
  - "Published on …", or **"DRAFT — these results are not published"**.
- **Download CSV (Excel):**
  - The file is UTF-8 with a BOM, so Bangla names open correctly.
  - Every cell is quoted, and cells that start like a formula get a `'` prefix so Excel does not run them.
  - The file is named like `tabulation-Class_9-all-Half-yearly.csv`.
- **Print:**
  - It opens a standalone English page in a new tab and starts printing.
  - The page is A4 landscape, with lines for the class teacher, exam controller and head of institution to sign.
  - Text is escaped.
- **Stale results:** if the marks changed after the results were calculated, the report shows a warning to recalculate first.

### Tests

- **Backend:** a tabulation test in `result.service.test.ts` covers the not-calculated error, the header, the grades, the rows and the cells. The route test covers the new route.
- **Frontend (`result-report.types.test.ts`):**
  - the tabulation columns and cells (absent, 4th subject, subjects not taken);
  - class and section merit;
  - the three summary tables;
  - the heading lines;
  - CSV safety, HTML escaping and the file name.
- **Real database (2026-11-24),** using a temporary test that was deleted afterwards, with a temporary exam and locked marks:
  - Before calculation, the tabulation was refused.
  - After calculation, it returned the branch header, all students, and each subject's CQ 50 + MCQ 22 = 72 with grade A (4.00). GPA was 4.00, grade A.
  - All test data was removed.

### Not done yet

- **PDF files:** they wait for the PDF foundation (11.5). For now, use the browser's print or "Save as PDF".
- **Client's layouts:** the client's own report card, tabulation layout, logo and signatories are still open questions.

## Deferred

- **Withholding results:** done in Phase 8 step 7 ([FEES.md](FEES.md#step-7-dues-and-exams)). A result is withheld while fees up to the exam month are unpaid, unless waived. It is worked out each time and shown as "Withheld" on the sheets; the stored `WITHHELD` status is not used.
- **Annual or combined result:** across exams (step 7). It needs the client's weights.
- **Attendance or behaviour marks:** these need the client's details.
- **Student or guardian view:** of published results, through the portal.
