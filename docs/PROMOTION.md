# Promotion status

This is part 4 of Phase 7 step 7. It follows client decision 6 of 2026-11-25 ([CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md)): a student who fails the annual result is not promoted. The head of institution may allow the promotion with a written reason, which is kept on record.

Promotion is read from the annual result ([ANNUAL_RESULTS.md](ANNUAL_RESULTS.md)). It is shown on the annual result screen, and the report card (part 5) will print it.

## Rules

| Annual outcome | Head's approval | Promotion status | Shown as |
| --- | --- | --- | --- |
| Passed | — | `PROMOTED` | Promoted |
| Failed or absent | none | `NOT_PROMOTED` | Not promoted |
| Failed or absent | given, with a reason | `PROMOTED_ON_APPROVAL` | Promoted (approved) |

- **Who decides:** a user with the new permission `results.approve`. It is meant for the head of institution. The System Admin role has it in the bootstrap files.
- **When:** only while the annual result is **published**, and only for a student who did **not** pass (`PROMOTION_NOT_PUBLISHED`, `PROMOTION_NOT_NEEDED`).
- **Reason:**
  - Approving needs a reason of 3–500 characters.
  - The reason, who gave it and when are saved with the decision and shown on the screen.
  - Approving again with a new reason replaces the old reason. The audit log keeps both.
- **Withdraw:**
  - An approval can be withdrawn, with a reason that goes to the audit log.
  - The student goes back to "Not promoted".
- **Recalculation:**
  - A decision is kept in its own table. Unpublishing and recalculating the annual result does not remove it.
  - If the student still has not passed, the decision applies again.
  - If the student now passes, the decision is ignored and the status is simply "Promoted".
- **Audit:**
  - Module `results`, entity `Student`.
  - Actions `PROMOTION_APPROVED` and `PROMOTION_WITHDRAWN`.
  - The record has the year, class, student number, outcome and reason, and the earlier reason when there was one.

## Database

Migration `20261125210000_promotion_decisions` adds the table `PromotionDecision`:

- **Fields:** branch, academic year, class, student, reason, who decided (`decidedById`) and when (`decidedAt`).
- **Unique** on (academic year, student).
- **Checks:**
  - A check keeps the trimmed reason between 3 and 500 characters.
  - Trigger `PromotionDecision_fits_check`: the student must have a **published** annual result in the same branch, year and class, and that result must not be a pass.
- It has no foreign key to `AnnualResult`, because calculating replaces those rows.

## API

These routes are under `/api/v1/annual-results/branches/:branchId/years/:academicYearId/classes/:classId`.

| Method | Path | Permission | Body |
| --- | --- | --- | --- |
| POST | `/students/:studentId/promotion/approve` | `results.approve` | `{ reason }` |
| POST | `/students/:studentId/promotion/withdraw` | `results.approve` | `{ reason }` |

- Both routes return the whole annual sheet.
- In the `GET` sheet:
  - Each row has `promotion: { status, decision }`. `decision` holds `{ reason, decidedByName, decidedAt }`, or `null`.
  - The summary has `promoted` and `notPromoted`.

**Error codes:**

- `PROMOTION_STUDENT_NOT_FOUND` (404): the student has no annual result in this class and year.
- `PROMOTION_NOT_PUBLISHED` (409)
- `PROMOTION_NOT_NEEDED` (409): the student passed.
- `PROMOTION_NOT_APPROVED` (409): there is no approval to withdraw.

## Screen

The screen is **Exams → Annual results** (`/annual-results`).

- **Promotion column:** a coloured badge on every row. An approved promotion also shows the reason, who gave it and the date.
- **Buttons:** once the result is published, a user with `results.approve` sees:
  - **Allow** on a "Not promoted" row;
  - **Withdraw** on a "Promoted (approved)" row.

  Either button opens a reason form.
- **Summary line:** it shows how many students are promoted and how many are not.
- **CSV and print:** both have a Promotion column, and a note explains "Promoted (approved)".

## Not done yet

- **Moving students to the next class:** built on 2026-11-29; see "Moving students to the next class (year-end promotion)" below. Moving between branches (TC) is still open.
- **Report card:** part 5 prints the promotion status ([REPORT_CARDS.md](REPORT_CARDS.md)).

## Tests

- **Backend (`tests/unit/annual-results/annual-result.service.test.ts`):**
  - the status rule (`promotionOf`);
  - the full flow:
    - refused before publishing;
    - statuses and summary counts;
    - refused for a passed student and an unknown student;
    - approve with the reason and who decided;
    - withdraw, and withdraw twice;
    - the decision surviving unpublish and recalculation;
    - the audit records;
  - route wiring.
- **Frontend (`annual-result.types.test.ts`):** the Promotion column in the table.
- **Real database (2026-11-25),** using a temporary test that was deleted afterwards. Results:
  - The trigger refused a decision on a draft result and on a passed result.
  - The check refused a reason that was too short.
  - A decision on a published failed result was saved. Its reason was replaced and read back with the decider's name.
  - The decision survived deleting the annual result row.
  - Removing the decision worked, and the test data was cleaned up.

## Moving students to the next class (year-end promotion)

Built on 2026-11-29. It follows client decision 6 and defaults the user agreed the same day. There is no migration and no new permission.

### Rules

- **Who:** `students.update` for the branch.
- **Years:**
  - Last year and next year must be in the same branch, and next year must start after last year ends (`PROMOTION_YEARS_INVALID`). Next year must be ACTIVE.
  - Next year is **not** made current here. That is done on the Academic years page.
- **Who goes where:**
  - **Promoted** or **Promoted (approved)** in the published annual result: up to the next class.
  - **Not promoted:** repeats the class.
  - **No next class** (the last class): a promoted student **graduates**. The student's status becomes GRADUATED, and no new enrollment is made.
  - **A draft annual result** blocks the class (`PROMOTION_ANNUAL_NOT_PUBLISHED`).
  - **A class with no annual result** (for example Play or Nursery) can promote everyone, with a reason that goes into the audit.
  - **A student without a result row** needs a choice: promote, repeat or skip.
  - Anyone can be **skipped**: they stay in last year, still active.
  - A student who is not ACTIVE (left and so on), or whose transfer is pending, is skipped automatically.
  - The class cannot be confirmed while a decision is missing (`PROMOTION_DECISION_NEEDED`, with the names).
- **Next class:**
  - The class's own `nextClassId`, otherwise the next active class by display order.
  - A class chosen on the screen is used and saved as the class's next class. "None" means this is the last class.
- **Section:**
  - The same section name in next year's class.
  - A missing section is **created** with last year's name, code, capacity, shift and medium, but no class teacher.
  - A student with no section gets none.
- **Roll numbers:**
  - Per new section: 1, 2, 3 and so on, skipping rolls already used there.
  - Order: students with a result by GPA, then total marks; then the rest by old section and roll.
  - "Confirm all" goes from the lowest class up, so promoted students get the first rolls of their new class and repeaters follow.
- **Enrollments:**
  - The old enrollment becomes **PROMOTED** (moved up) or **COMPLETED** (repeated or graduated). It ends on last year's end date, or on its own start date if it started later; the database requires `startDate <= endDate`.
  - The new enrollment is **ACTIVE** from next year's start date. It is linked to the old one by `previousEnrollmentId` and keeps the group/stream.
  - Optional and 4th subjects are chosen again.
- **Saving:**
  - One class at a time, in one transaction. The old enrollments are locked and checked again (`PROMOTION_CHANGED` if one changed since the preview).
  - Students already moved are shown as done, so pressing again does nothing (`PROMOTION_NOTHING_TO_DO`).
- **Undo:**
  - A class's move can be undone with a reason, while none of its students has attendance, subjects, transfers, marks, bills or conduct in next year (`PROMOTION_IN_USE`, with the names).
  - The new enrollments are deleted, the old ones become ACTIVE again, and graduates become ACTIVE again.
  - Sections created by the move are kept.
- **Audit (module `students`):**
  - `STUDENTS_PROMOTED`: per class, the years, the next class, the promote-all reason, the counts, and each student's action and new place;
  - `PROMOTION_UNDONE`.

### Last year's lists keep promoted students

A student has one ACTIVE enrollment at a time, so the move closes last year's enrollment. Lists of a particular year or section now include ACTIVE, PROMOTED and COMPLETED enrollments, and students who are ACTIVE or GRADUATED. The rule is `src/utility/enrollmentRoster.ts`.

- **Lists that changed:**
  - results;
  - marks;
  - annual results (and so report cards);
  - conduct;
  - admit cards;
  - subject choice;
  - attendance marking;
  - the attendance register;
  - the student leave list.
- **Lists that did not change:** lists of "now" (students, fee bills, dashboard, admission capacity) still use ACTIVE only.

### API

The routes are under `/api/v1/promotions/branches/:branchId`, and every one needs `students.update`.

| Method | Path | Body or query |
| --- | --- | --- |
| GET | `/plan` | `?fromYearId=&toYearId=`. Every class with students last year, lowest class first |
| POST | `/preview` | `{ fromYearId, toYearId, classId, targetClassId?, promoteAllReason?, decisions? }`. One class's plan with these choices, nothing saved |
| POST | `/run` | Same body. Saves the class |
| POST | `/undo` | `{ fromYearId, toYearId, classId, reason }` |

### Screen

The page is **Students → Year-end promotion** (`/promotions`).

- **Choices:** the branch, last year (current by default) and next year (the first active year after it).
- **Class table:** next class, annual result state, and the plan counts (promote, repeat, graduate, skip, to decide, done). **Confirm all ready classes** moves every class with nothing left to decide, lowest first.
- **Open (one class):**
  - choose the next class, or "last class";
  - give the promote-everyone reason;
  - for each student, choose (or skip) and see their next-year class, section and roll;
  - **Confirm: move this class**, and **Undo** with a reason.

### Tests

- **Backend (`tests/unit/promotions/promotion.service.test.ts`, 10 tests):**
  - the next class by setting and display order, with an inactive class passed over;
  - rolls skipping used ones;
  - the annual result deciding, merit rolls and automatic skips;
  - a missing decision refused, and then the saved moves;
  - promote everyone without a result, and graduating from the last class;
  - a chosen next class saved, and a bad one refused;
  - a draft result and nothing to do;
  - the year checks;
  - undo refused when in use, and then done;
  - route wiring.
- **Frontend (`promotion.types.test.ts`, 3 tests):** default years, when a class is ready, and the next-year text.
- **Real database (2026-11-29),** using a temporary year "TMP promotion 2099" and the dev class with the "1st Tutorial" exam (2 students), with a temporary test that was deleted afterwards:
  - **The plan:** next class by display order, no annual result, 2 to decide. Running without decisions was refused.
  - **Promote everyone:**
    - Both students went to the next class, section A, rolls 1 and 2. Section A was created in the temporary year.
    - The old enrollments became PROMOTED. One ended on 2026-12-31, and the other on its own later start date (dev data: an enrollment starting 2027-06-01 in a year ending 2026-12-31). The real DB caught this case, and it is now handled.
  - **Last year's lists:** the old exam still listed both students. A second run was refused.
  - **Undo:** the new enrollments were removed, and the old ones were ACTIVE again.
  - **Graduating** ("last class"): both students became GRADUATED with no new enrollment. Undo made them ACTIVE again.
  - **Clean-up:** the temporary year and section were deleted, and the enrollments were back to ACTIVE. The audit rows remain, with requestId `tmp-promotion`.

### Not done yet

- Moving between branches (a TC is needed, document workflow 11.7).
- Choosing the Class 9 group (stream) during the move.
- Balancing section sizes.
- Deleting sections that an undone move created.
