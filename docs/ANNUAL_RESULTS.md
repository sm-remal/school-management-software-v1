# Annual results

This is part 3 of Phase 7 step 7. It follows the client decisions of 2026-11-25 ([CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md), exam items 1–5). Single-exam results are described in [RESULTS.md](RESULTS.md).

An annual result belongs to one **class in one academic year**. It is built from the class's three **Semester Final** exams.

## Rules

### Which exams count

| Semester (by sequence) | Weight |
| --- | --- |
| 1st | 25% |
| 2nd | 25% |
| Final (last) | 50% |

- Only exams of type **Semester Final** (exam type code `SEMESTER_FINAL`) that are not cancelled count. Tutorials and other exams do not count.
- Each semester must have **exactly one** Semester Final exam for the class.
- Each of those exams must have **published** results.
- The year must have exactly three semesters.

### Subject marks

- **Each exam:** the subject's percentage is its total divided by the subject's full marks, times 100.
  - An absent student, or a student with no marks, gets 0 for that exam.
- **Weighted marks:** Σ (weight × percentage) ÷ Σ weights, out of 100, rounded to two decimals.
  - If a subject was not examined in one of the semesters, that semester is left out and the other weights are scaled up. For example, 25% and 50% become one third and two thirds.
- **Pass:** a subject passes at **33%** or more of the weighted marks. A subject below 33%, or in a 0-point band, gets the fail grade (F, 0.00).
- **Grade:** the grade and grade point come from the grading scale in effect on the final semester exam's start date.

### GPA, outcome and merit

These work the same way as for a single exam ([RESULTS.md](RESULTS.md)):

- **GPA:** the board formula. Grade points of the 4th subject above 2.00 are added, and the GPA is capped at 5.00.
- **Failed:** any main subject failed. Failing the 4th subject does not fail the result.
- **Absent:** no marks in any subject in any of the three exams.
- **Total marks:** the sum of the weighted subject marks, including the 4th subject.
- **Merit:** passed students only, by GPA, then total marks, then roll. Class merit and section merit are both kept.

### Attendance and conduct

These two are **shown only**. They are not part of the total, the GPA or the merit.

- **Attendance:**
  - The rate is (present + late) ÷ (present + late + absent) over the student's attendance records for that class and year, the same as the attendance reports. Leave days and unmarked days are left out.
  - The rate is turned into marks out of 5:

    | Rate | Marks |
    | --- | --- |
    | 90% or more | 5 |
    | 80–89% | 4 |
    | 70–79% | 3 |
    | 60–69% | 2 |
    | Below 60% | 1 |

  - A student with no attendance records gets no marks ("—").
  - The rate and the marks are saved when the result is calculated.
- **Conduct:** the A–D grade of each semester ([CONDUCT.md](CONDUCT.md)). It is read live.

### Calculate, publish and unpublish

- **Calculate** (`results.create`):
  - It replaces the saved annual results of the class.
  - The screen shows when the saved results no longer match the current marks or attendance (`upToDate`).
- **Publish** (`results.publish`):
  - It calculates once more and saves the result as published.
  - While the annual result is published:
    - It cannot be recalculated (`ANNUAL_PUBLISHED`).
    - The class's **conduct grades are frozen** (`CONDUCT_CLOSED`).
    - The class's semester exams **cannot be unpublished** (`RESULT_ANNUAL_PUBLISHED`). Their marks therefore stay frozen as well.
- **Unpublish** (`results.revoke`): it needs a reason, which goes to the audit log. The result goes back to draft.

### What stops the calculation (`ANNUAL_NOT_READY`, 422)

The error lists every problem, and so does the screen. The possible problems are:

- The year does not have three semesters. The message names the semesters it has.
- A semester has no Semester Final exam for the class, or has more than one.
- A Semester Final's results are not published.
- No grading scale covers the final exam's start date.
- The class has no active students.

## Database

Migration `20261125180000_annual_results` adds two tables.

### `AnnualResult`

- **One row per student per year:** unique on (academic year, student).
- **Fields:**
  - total, GPA, grade and outcome;
  - class and section merit;
  - attendance percentage and marks;
  - status (`ResultStatus`), the time it was calculated, and the time it was published;
  - the grading scale used.
- **Checks:**
  - GPA is from 0 to 10, and the total is not negative.
  - Merit positions are positive, and only a passed result has one.
  - The attendance marks are 1–5, and they are given together with the percentage.
  - A published result has a publish time, and only a published one does.

### `AnnualSubjectResult`

- **One row per subject.** Fields:
  - the weighted marks, grade, grade point, failed flag and 4th-subject flag;
  - `components`: one entry per counted exam, as `{ examId, weight, percent, absent }`.
- Rows are deleted together with their annual result.

## API

These routes are under `/api/v1/annual-results/branches/:branchId/years/:academicYearId/classes/:classId`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/` | `results.read` |
| POST | `/calculate` | `results.create` |
| POST | `/publish` | `results.publish` |
| POST | `/unpublish` (`{ reason }`) | `results.revoke` |
| POST | `/students/:studentId/promotion/approve` and `/withdraw` (`{ reason }`) | `results.approve` ([PROMOTION.md](PROMOTION.md)) |

**What `GET` returns:**

- The header: the organization, branch and address.
- The three terms, each with its semester, weight and exam.
- The problems and the status (`NOT_CALCULATED`, `DRAFT` or `PUBLISHED`), plus `upToDate`.
- The subjects and a summary.
- One row per student, which has:
  - each subject's three semester percentages, weighted marks, grade and point;
  - the total, GPA, outcome and merit;
  - attendance;
  - conduct per semester;
  - the promotion status ([PROMOTION.md](PROMOTION.md)).

## Screen

The page is **Exams → Annual results** (`/annual-results`).

1. Choose the branch, the academic year and the class.
2. The page shows the three Semester Final exams and their status, then any problems, then the Calculate, Publish and Unpublish buttons that the user's permissions allow.
3. **Student table:**
   - The columns are total, GPA, result, merit, attendance and conduct.
   - **Show** opens a student's subjects, with each semester's percentage and the weighted marks.
4. **Section filter:** it switches the merit column to section merit.
5. **Output:** **Download CSV (Excel)** and **Print** (A4 landscape, with the three signature lines) use the same report helpers as the single-exam tabulation.

## Code

- **Backend:** module `backend/src/modules/annual-results`, with controller, interface, routes, service and validation files.
  - It reuses `subjectsOf`, `failBand`, `letterFor`, `compareRoll` and `round2` from the results service.
  - It reuses `percentageOf` from the attendance reports.
- **Frontend:**
  - `features/annual-results`;
  - the page `app/(dashboard-group)/annual-results`.
  - `printReport` is now exported from the results report panel so the annual page can use it.

## Not done yet

- **Students who joined during the year:** a missing exam counts as 0. Ask the client whether such a student's weights should be scaled to the exams they sat.
- **Report card:** done in part 5 ([REPORT_CARDS.md](REPORT_CARDS.md)). It reads these saved results.
- **Withholding for unpaid fees:** done in Phase 8 step 7 ([FEES.md](FEES.md#step-7-dues-and-exams)). Each sheet row carries `dues`, and the page lists withheld students with a waiver.

## Tests

- **Backend (`tests/unit/annual-results/annual-result.service.test.ts`, 8 tests):**
  - the attendance marks table;
  - the semester and exam checks;
  - weighting, including absent and leaving out a semester;
  - GPA with the 4th-subject bonus and the cap;
  - failed and absent outcomes, and merit;
  - calculate, publish, refused recalculation, unpublish and audit;
  - another branch;
  - route wiring.
- **Conduct tests:** a test for the freeze was added.
- **Frontend (`annual-result.types.test.ts`):** the labels, the table, the state and the heading.
- **Real database (2026-11-25),** using a temporary test that was deleted afterwards. Results:
  - The repository queries ran.
  - A saved published row was read back.
  - The single-exam unpublish guard and the conduct freeze both saw the published row.
  - Unpublish set the row back to draft.
  - The check refused a failed result with a merit position.
  - The test data was removed.
  - The development data has 4 semesters and no published Semester Finals, so a real calculation was blocked with clear messages.
