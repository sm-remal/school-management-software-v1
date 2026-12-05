# Report cards

This is part 5 of Phase 7 step 7, the last part. It follows the client decisions of 2026-11-25 ([CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md)):

- The report card is in English.
- It shows the organization logo.
- It is signed by the class teacher, the exam controller and the head of institution.

The browser prints the cards. There is no PDF file yet (PDF foundation 11.5).

## What a card shows

One A4 portrait page per student:

1. **Header:**
   - the logo ([ORGANIZATION.md](ORGANIZATION.md));
   - the organization name;
   - the branch, its address, phone and e-mail;
   - "Annual Report Card — *year*".
2. **Student:**
   - name, student ID, father's and mother's name, date of birth;
   - class, section, roll and class teacher.
   - The parents come from the student's guardians whose relation is Father or Mother.
3. **Subjects:** one row per subject.
   - The percentage in each of the three Semester Finals, with each semester's weight ("Abs" means absent).
   - The weighted marks, the grade and the grade point.
   - The 4th subject is marked, and a failed subject is printed in bold.
4. **Summary:**
   - total marks, GPA and grade, and the result;
   - class merit ("3rd of 45") and section merit;
   - attendance ("95% (5 out of 5)");
   - the promotion status ([PROMOTION.md](PROMOTION.md)). An approved promotion also prints the head of institution's reason.
5. **Conduct:** each semester's grade (for example "A — Excellent") and the class teacher's remark ([CONDUCT.md](CONDUCT.md)).
6. **Grading scale:** the bands of the scale the annual result used.
7. **Note:**
   - how the weighted marks are made;
   - the 33% pass mark;
   - that attendance and conduct are not in the GPA;
   - the publish date.
8. **Signatures:** Class teacher (with their name), Exam controller and Head of institution.

## Rules

- **Published only:** cards are given only when the annual result of the class is **published** (`REPORT_CARD_NOT_PUBLISHED`, 409). A draft cannot be printed as a card. Use the annual result screen to check a draft.
- **What is printed:**
  - All the numbers come from the saved annual result ([ANNUAL_RESULTS.md](ANNUAL_RESULTS.md)). Nothing is recalculated.
  - The parents, the class teacher and the conduct remarks are read when the cards are printed.
- **Merit:** merit positions are out of the whole class, and the whole section. This holds even when the cards of one section, or one student, are printed.
- **Permission:** printing needs only `results.read`. There is no new permission.

## API

`GET /api/v1/report-cards/branches/:branchId/years/:academicYearId/classes/:classId`

- **Permission:** `results.read`, with branch access.
- **Query:** optional `sectionId` or `studentId`. With neither, it returns every card of the class.
- **Returns:**
  - the header, which includes the branch phone and e-mail;
  - the class and year;
  - the three terms (semester, weight, exam);
  - the publish date, the scale name and its bands;
  - the subjects;
  - one card per student.
- **Error codes:**
  - `REPORT_CARD_NOT_PUBLISHED` (409)
  - `REPORT_CARD_STUDENT_NOT_FOUND` (404): the student has no annual result in that class, year and section.
  - The annual result's own errors, such as `ANNUAL_CLASS_NOT_FOUND`.

## Screen

The screen is **Exams → Annual results** (`/annual-results`). Once the result is published:

- **Print report cards:** prints every card of the class, or only the chosen section's cards.
- **Card** on a student's row: prints that one student's card.

How printing works:

- The print window opens at once. The cards and the logo are then loaded into it, and the browser's print dialog opens.
- The logo is embedded in the page, so the print page needs no further request. With no logo uploaded, the card prints without one.
- If the browser blocks pop-ups, the page asks the user to allow them.

## Code

- **Backend:** module `backend/src/modules/report-cards`, with controller, interface, routes, service and validation files.
  - It reads the annual sheet through `annualResultService.getSheet`.
  - It adds the student details, the class teachers, the conduct remarks, the branch contact and the scale bands.
- **Frontend:** `features/report-cards`.
  - `reportCardHtml` builds the print page.
  - `printReportCards` loads the cards and the logo and prints them.
  - The buttons are in `features/annual-results`.

## Not done yet

- **PDF files and bulk download:** these need the PDF foundation (11.5) and hosting answers.
- **Withholding cards for unpaid fees:** done in Phase 8 step 7 ([FEES.md](FEES.md#step-7-dues-and-exams)). A withheld student gets no card, and the response lists them under `withheld`.
- **Admit cards:** Phase 7 step 8.
- **Student photo:** the card does not print the student photo. It can be added if the client wants it.

## Tests

- **Backend (`tests/unit/report-cards/report-card.service.test.ts`, 4 tests):**
  - refused for a draft;
  - the section cards, covering:
    - parents and date of birth;
    - the class teacher;
    - conduct remarks per semester;
    - merit "out of" the class and section counts;
    - the order of the scale bands;
    - the branch phone;
  - one student's card, and refusing a student outside the section;
  - route wiring.
- **Frontend (`report-card.types.test.ts`, 3 tests):**
  - merit wording (1st, 2nd, 11th, 21st…);
  - the approved-promotion text;
  - the print page:
    - A4 portrait, one card per student;
    - HTML escaping;
    - the logo, semester percentages, conduct, attendance and the three signatures;
    - no image when there is no logo.
- **Real database (2026-11-25),** using a temporary test that was deleted afterwards. Results:
  - Each repository query ran: parents, class teacher, conduct remarks, branch contact and scale bands.
  - With a temporary published annual row, the service built a card from the real annual sheet. It had the section, the class teacher, the father's name, the GPA, the promotion, 3 terms and 7 grade bands.
  - The test data was removed.
  - The call took about 6 s on the development database (Neon us-east-2 round trips). This is the same database latency described in [PERFORMANCE_REVIEW.md](PERFORMANCE_REVIEW.md).
