# Client decisions (2026-11-25)

These are the client's answers to `docs/Client_Decision_Questionnaire.docx`, which has 39 questions with proposed defaults, plus follow-up clarifications given the same day.

- **"Yes"** means the client accepted the proposed default.
- **No signed approval copy is needed** (the client's decision).

## A. Exams and results: all defaults accepted

1. **Annual result weights:** 1st semester final 25%, 2nd semester final 25%, final semester 50%. Tutorials do not count in the annual result.
2. **Annual pass rule:** each subject passes with a weighted total of at least 33%. Failing any subject other than the 4th subject fails the annual result.
3. **Attendance marks:** out of 5, by attendance rate:

   | Attendance | Marks |
   | --- | --- |
   | 90% or more | 5 |
   | 80–89% | 4 |
   | 70–79% | 3 |
   | 60–69% | 2 |
   | Below 60% | 1 |

   They do not affect the GPA. They are shown on a separate line of the report card.
4. **Conduct:** the class teacher gives a grade of A, B, C or D each semester. It does not affect the GPA and is shown on the report card.
5. **Annual merit:** by annual GPA, then total marks, then roll. Failed students get no position.
6. **Promotion:** a student who fails the annual result is not promoted. The head of institution may allow it with a written reason, which is kept on record.
7. **Report card layout:**
   - A4, in English.
   - At the top: the logo and institution name.
   - The student's details.
   - For each subject: marks, grade and grade point.
   - GPA, merit, attendance, conduct and remarks.
   - Signatures at the bottom.
8. **Signatories:** the class teacher, the exam controller and the head of institution.
9. **Logo and branch addresses:** there must be a screen where an admin uploads the logo and enters each branch's address and phone number.
10. **Admit card:**
    - The student's photo, name, roll, class and section.
    - The exam name and the routine for each subject.
    - Two cards on one A4 page.
11. **Unlocking marks:** only an admin may unlock, and must give a reason. This is already built that way.

## B. Fees

12. **Fee rates:**
    - Rates differ **by class only and are the same in every branch**.
    - An admin enters the current fee list, so it is not supplied up front.
13. **Due date and late fine:**
    - Monthly fees are due on the **10th**.
    - There is **no automatic fine**. When a payment is late, the admin enters a fine by hand.
14. **Discounts:** a discount, scholarship or sibling discount is a percentage or a fixed amount. The branch admin approves it, and it is kept on record.
15. **Payment:**
    - First phase: the office records cash and bank receipts.
    - An online payment gateway comes later.
16. **Receipt number:** branch code, year and serial, for example `MUGDA-26-000001`.
17. **Admit card and dues:**
    - The admit card is given only when all dues up to the exam month are paid.
    - The head of institution may waive this with a reason.
18. **Results and dues:**
    - Results are still calculated.
    - If there are dues, the results are held back (`WITHHELD`) from the student and guardian view and from printing.
    - An admin may waive this.

## C. Payroll

19. **Salary structure:** salaries are built from components per post or employee, and changes carry a date.
20. **Deductions:**
    - An absence outside approved leave deducts basic salary ÷ 30.
    - 3 late days count as 1 absence.
    - Advances are deducted in instalments.
21. **Bank file format:** later (deferred).
22. **Approval:** the branch admin prepares the payroll and Head Office approves it. After that it is locked.

## D. SMS

23. **SMS provider:** later (deferred).
24. **When SMS is sent:**
    - a student's absence, to the guardian;
    - fee due reminders;
    - result publication;
    - important notices.
25. **Language:** SMS messages are sent in **English**.

## E. Portal and other rules

26. **Guardian portal:** in a later phase, and view only: results, attendance, fees and notices.
27. **Staff accounts:** staff use their own accounts for leave applications, their routine, and entering marks for their own subjects.
28. **Leave approval:** one step, by the branch admin.
29. **Thursday half-day:** later (deferred).
30. **Moving a student between branches:** a **Transfer Certificate (TC)** is required. The approval of both branches is assumed from the proposed default.

## F. Server and hosting (31–39)

All deferred: "Server and Hosting eta pore kora hobe". This covers:

- hosting, the Node.js version and where PostgreSQL runs;
- domain, disk, PDF tools, backups and SMTP;
- staging.

## What this unblocks

| Work | Status |
| --- | --- |
| Exams step 7: annual result | Ready to start |
| Fees (Phase 8) | Ready to start; the admin enters the rates |
| Branch details (logo, address, phone) screen | Ready to start |
| Report card and admit card | Ready once the branch details screen exists. Uses the browser's print until PDF (11.5) is available |
| Payroll (Phase 10) | Ready, except the bank file |
| SMS, Thursday rule, hosting, PDF | Deferred |
| TC for transfers | Needs the TC layout and numbering (document workflow 11.7) |
