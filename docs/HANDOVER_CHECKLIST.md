# Handover checklist

This is the state of the system on **2026-12-02**, after general accounting steps 9a (chart of accounts, fiscal years, opening balances), 9b (vouchers) and 9c (reports). The first version was written on 2026-12-01. It lists:

- what is built;
- what was checked;
- what to fill in before go-live;
- what waits on the client or on hosting;
- the questions for the client and their answers (2026-12-02).

Each module has its own document in `docs/`. **Every item that could be built without an outside decision is now built.**

## 1. What is built

| Area | Pages (sidebar group) | Documents |
| --- | --- | --- |
| Sign-in and accounts | Sign in, change password, Users, Roles, Branch management, Organization | AUTHENTICATION_*.md, USER_MANAGEMENT.md, ROLE_MANAGEMENT.md, ORGANIZATION.md, PERMISSION_CATALOGUE.md |
| Home | Dashboard (students, staff, attendance, approvals, absence alerts, holidays, notices, **fees, exams, payroll, accounts**), notice board | DASHBOARD.md, NOTICE_BOARD.md |
| My work (staff self-service) | **My leave, My routine**, for users linked to an employee | MY_WORK.md |
| Academics | Academic years, classes, sections, subjects, class subjects, teacher assignments, holidays, periods, class routine, substitutes, syllabus, class notes, shifts, groups, mediums | ACADEMIC_*.md, CLASS_ROUTINES.md, SUBSTITUTE_ROUTINE.md, HOLIDAY_CALENDAR.md |
| Exams | Exam setup, marks entry (with **mark sheet print and CSV**), conduct grades, results, annual results, report cards | EXAMS.md, MARKS.md, CONDUCT.md, RESULTS.md, ANNUAL_RESULTS.md, REPORT_CARDS.md |
| Students | Admissions, students (with **change history**), transfers and TC, certificates (studentship, testimonial, transcript), ID cards, subject choice, year-end promotion, attendance and its reports (with **monthly register print**), student leave | ADMISSIONS.md, TRANSFERS.md, CERTIFICATES.md, ID_CARDS.md, PROMOTION.md, ATTENDANCE.md, STUDENT_LEAVE.md |
| Fees | Fee setup, discounts, bills, collection, reports (dues list, **dues by age**, collection, student ledger, monthly summary) | FEES.md |
| Payroll | Salary setup, employee salaries, advances, monthly payroll, salary payments, payslips, reports | PAYROLL.md |
| Communication | **SMS settings** (seven automatic messages, all off; test SMS), **SMS log**, **Bulk SMS**; automatic messages on absence, payment, results, leave, notices ("Publish + SMS"), substitutes, and dues reminders from the dues list (steps 12a–12c) | SMS.md |
| Accounts | **Chart of accounts, fiscal years, opening balances** (step 9a); **vouchers**: receipt, payment, contra, journal, expense, with print (step 9b); **reports**: ledger, cash and bank books, trial balance, income and expenditure, receipts and payments, balance sheet (step 9c) | ACCOUNTING.md |
| Administration | Departments, designations, employees (photo, blood group, **NID and bank account**, change history), staff attendance, leave, audit log (with **CSV export**) | EMPLOYEES.md, STAFF_ATTENDANCE.md, LEAVE_MANAGEMENT.md, AUDIT_LOG.md |
| Public | `/verify`: checks certificates, TCs, transcripts and ID cards without sign-in, with the institution's **name and logo** | VERIFICATION.md |

There are **62 sidebar pages**, and every link opens a built page. `/account/password` is reached from the account menu. QR codes are ready but switched off until the domain is known (section 6).

### Added since the first version (2026-12-01)

| Step | What it gives | Document |
| --- | --- | --- |
| Small fixes | Sign-in no longer links to the placeholder password-reset and sign-up pages; stale document lines corrected | AUTHENTICATION_UI.md |
| My work | Staff apply for their own leave and see their weekly routine and this week's substitute classes | MY_WORK.md |
| Dashboard cards | Fees collected today and this month, dues and overdue; running exams, marks not locked, results to publish, exams in the next 14 days; payroll status and payments | DASHBOARD.md |
| Change history | Every audit record about a student or employee, on their page | AUDIT_LOG.md#history |
| Audit CSV | The filtered audit log as a CSV file (up to 5,000 rows), itself audited | AUDIT_LOG.md#csv-export |
| Verify page logo | The public check page shows the institution's name and logo | VERIFICATION.md |
| Register and mark sheet print | Monthly attendance register (A4 landscape) and mark sheets (A4, with CSV) | ATTENDANCE.md, MARKS.md |
| Dues by age | Dues in age bands (not due, 1–30, 31–60, 61–90, over 90 days), by class and by student, oldest first | FEES.md |
| Employee NID and bank account | Encrypted NID (one per employee) and account number; lists show only the last four digits | EMPLOYEES.md#nid-and-bank-account |
| Accounting step 9a | Per-branch chart of accounts with a 31-account standard chart, fiscal years (close and reopen), opening balances with totals and difference | ACCOUNTING.md |
| Accounting step 9b | Vouchers of five types: draft, post, cancel, reverse; numbers like PV-2026-0001; half-A4 print with the amount in words | ACCOUNTING.md#vouchers |
| Accounting step 9c | Seven reports per branch within a fiscal year, on screen, CSV and print | ACCOUNTING.md#reports |
| Year-end carry forward | A closed year's closing balances become the next year's opening balances; the surplus goes to 3200; preview first | ACCOUNTING.md#carry-forward-to-the-next-year |
| Dashboard accounts card | Cash, bank, this month's income and expense, draft vouchers; two new branch-comparison columns | DASHBOARD.md |
| SMS step 12a | Outbox with a background sender (quiet hours 21:00–08:00, three tries), test adapter, templates, test SMS, SMS log | SMS.md |
| SMS steps 12b–12c | The seven messages made from their events (absence after 30 minutes, cancelled if corrected); dues reminders; Bulk SMS with one message per number | SMS.md |

## 2. Checks run on 2026-12-02

| Check | Result |
| --- | --- |
| Backend `npm run check` (format, lint, typecheck, tests, build) | 86 test files, 815 tests pass |
| Frontend typecheck, lint, tests, `npm run build` | 61 test files, 236 tests pass; build OK |
| Sidebar against pages | Every link has a page |
| Permission catalogue | 91 codes (the five `accounting.*` and three `communication.*` codes added 2026-12-02). `SYSTEM_ADMIN` in `bootstrap.json` and `bootstrap.example.json` holds all of them, so a fresh seed gets every permission. The development database got the new codes from a one-off script |
| Database migrations | All applied, including `20261203100000_bulk_sms`, and the schema matches with no drift |
| Real-database checks | Every step since 2026-12-01 was tried against the development database with temporary tests, which cleaned up after themselves (audit rows stay; their request IDs start with `tmp-`) |

## 3. Small fixes found on 2026-12-01

All are closed.

| # | Finding | Outcome |
| --- | --- | --- |
| 3.1 | The sign-in page linked to placeholder **Forgot password** and **Create account** pages | **Fixed:** replaced by "Forgot your password or need an account? Ask an administrator." |
| 3.2 | An empty, misspelt folder `frontend/src/app/(auth-group)/forgate-password` | **Fixed:** deleted |
| 3.3 | Stale lines in EMPLOYEES.md, ROLE_MANAGEMENT.md and FRONTEND_ARCHITECTURE.md | **Fixed** |
| 3.4 | Some permission codes never appear in the frontend | **Not a problem:** those pages show buttons from flags the server sends |
| 3.5 | The Organization menu item needs `system-settings.read`, which the backend never checks | **Intended**, noted in PERMISSION_CATALOGUE.md |

## 4. Client decisions (2026-11-25) against the system

| # | Client decision | Today |
| --- | --- | --- |
| 4.1 | Staff apply for leave with their own accounts (27) | **Done:** My leave. The office can still enter leave for others. Needs each employee linked to a user (5.6) |
| 4.2 | Staff see their routine with their own account (27) | **Done:** My routine |
| 4.3 | Staff enter marks for their own subjects (27) | **Done:** limited to the subject teacher's assignments |
| 4.4 | The old system's certificates were signed by the **Chairman** | **Decided 2026-12-02:** keep "Head of institution", and "Exam controller" on transcripts, report cards and mark sheets, as printed now (answer 1) |
| 4.5 | Employee NID and bank account | **Done:** on the employee form, encrypted. The bank salary file waits for the bank format (question 6) |

## 5. Data to fill in before go-live

The development database still holds only test data: 2 students and 2 employees, all in Mugda. Checked again on 2026-12-02.

| # | Item | Where | State on 2026-12-02 | Why it matters |
| --- | --- | --- | --- | --- |
| 5.1 | Logo | Organization | **Missing** | Report cards, admit cards, ID cards, certificates, registers, mark sheets and the `/verify` page show it |
| 5.2 | Address and phone of every branch | Branch management | **All five empty** | Printed headers, ID card backs ("If found, please return to") and certificates |
| 5.3 | An academic year for every branch, named like "2026" | Academic years | **Three branches have none**; Mugda's and Banasree's are named after the branch | The year name prints on every certificate, card, register, result and report, and shows on `/verify` |
| 5.4 | Exactly three semesters per year, each with one Semester Final exam | Exam setup | The test data has **four** semesters | The annual result refuses any other shape |
| 5.5 | Roles for other staff (teacher, accountant, clerk …) | Roles | `SYSTEM_ADMIN` (seeded) and `BRANCH_ADMIN` (made by hand) only | Staff can sign in only with suitable roles. ROLE_MANAGEMENT.md has suggested starting roles |
| 5.6 | A user account linked to each employee who signs in | Users (employee record) | **None linked** | My work, the subject-teacher marks rule and the leave self-review check rely on it |
| 5.7 | Leave types and quotas | Leave | Two test types (casual, sick) | Leave applications and balances |
| 5.8 | Fee categories, rates per class, discounts | Fees | Test rates only; no bills yet | Bills, collection, dues reports and the dashboard fee card |
| 5.9 | Salary components, pay scales, employee salaries | Payroll | One test component; no payroll run yet | Monthly payroll and the dashboard payroll card |
| 5.10 | Grading scale (the board scale is seeded) | Exam setup | Seeded | Check it once |
| 5.11 | Employee NID and bank details | Employees | None entered | Optional; can be filled in any time |
| 5.12 | **Data from the old system (EximusEdu)** | — | **Postponed by decision (2026-12-01)** | Students, guardians, employees and opening dues are entered by hand until an import is decided. `Student.legacyStudentNo` keeps the old student ID |
| 5.13 | Chart of accounts, fiscal year and opening balances for every branch | Accounts | **None** | Load the standard chart, add bank ledgers under 1200, add the 2026 fiscal year and enter the opening balances; the accountant should review the chart |

## 6. Waiting on the client or on hosting

| Item | Waiting for | What is ready | Work once unblocked |
| --- | --- | --- | --- |
| Hosting, domain, staging, go-live (13.7–13.9) | **Decided 2026-12-02:** a separate VPS and a new domain of its own, both later. Waiting for the provider and the domain name | `.env.example` files list every setting; production refuses to start without `STORAGE_ROOT` | Install, migrate, seed, HTTPS, backup and restore drill |
| QR codes on certificates, TCs, transcripts and ID cards | The final domain | Built and switched off | Set `NEXT_PUBLIC_SITE_URL` and rebuild (VERIFICATION.md#qr-codes) |
| SMS: absences, dues, fee receipts, results, notices, leave decisions, substitute teachers (**all seven chosen** 2026-12-02) | The provider's name | Steps 12a–12c are built: templates, outbox, sender, log, test mode, the seven events, dues reminders, Bulk SMS (SMS.md) | The provider's adapter and `SMS_PROVIDER`; then switch the messages on |
| Password reset by e-mail or SMS | SMTP or SMS | Admins set temporary passwords; users change their own | Reset links and the reset page |
| Posting fees and salaries to the books (9.5) | The client's approval of which account each kind of money goes to | Steps 9a (chart, fiscal years, opening balances), 9b (vouchers) and 9c (reports) are built. The accountant should review the standard chart | Automatic posting |
| Bank salary file; account number on payslips | Salaries are paid **by hand and by bank** (2026-12-02). The bank's name and a sample file are still needed | Account numbers are stored, encrypted | The export file |
| PDF files (11.5) | Hosting tools | Everything prints from the browser, which can save as PDF | A server PDF renderer |
| ID card design | The client's own sample card (they will send it, 2026-12-02) | Green band `#0f5132` as a placeholder | Layout and colours |
| Guardian portal (26) | A later phase | Results can be withheld; the portal must respect that | Portal |
| Website / CMS (12.6–12.7) | Content and publishing approval | — | CMS |

## 7. Going live: operations

1. **Secrets:**
   - Generate new `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `DATA_ENCRYPTION_KEY` for production.
   - Keep `DATA_ENCRYPTION_KEY` in at least two safe places. **If it is lost, the encrypted birth registration numbers, employee NIDs and bank account numbers cannot be read again.**
2. **Database:**
   - Put PostgreSQL near the API server. The development database in Neon us-east-2 adds about 260 ms per query (PERFORMANCE_REVIEW.md).
   - Apply migrations with `prisma migrate deploy`, never `db push`.
   - Seed once from a reviewed `bootstrap.json` (BOOTSTRAP_RUNBOOK.md).
3. **Files:** set `STORAGE_ROOT` to a persistent folder outside the web root.
4. **Backups:**
   - Back up the database **and** `STORAGE_ROOT/uploads` together, so the files match the rows (FILE_STORAGE.md).
   - Try a restore once before go-live (13.8).
5. **Proxy and security:** set `TRUST_PROXY`, `CORS_ALLOWED_ORIGINS` and `APP_URL` for the real addresses (SECURITY_REVIEW.md).
6. **Frontend:** set `NEXT_PUBLIC_API_BASE_URL`, and `NEXT_PUBLIC_SITE_URL` once the domain is final. Then run `npm run build`.
7. **Test records:** the development database holds audit rows from temporary tests (request IDs starting with `tmp-`). A fresh production database will not have them.
8. **First admin:** after the seed, sign in as the bootstrap admin and change the password at once.
9. **Printing:** in the browser's print dialog, turn on **Background graphics** so shaded cells and colour bands print (ID cards, attendance register).

## 8. Questions for the client: answers of 2026-12-02

Asked with [Client_Decision_Questionnaire_2026-12-02](Client_Decision_Questionnaire_2026-12-02.pdf). "As built" means the system already works this way and needs no change.

| # | Question | Answer | Effect |
| --- | --- | --- | --- |
| 1 | Signature titles | "Head of institution"; "Exam controller" also signs report cards, transcripts and mark sheets | As built |
| 2 | Institution type inside each campus | Not needed; branches (campuses) are enough | As built; no schema change |
| 3 | Hosting and domain | A separate VPS and a new domain of its own, **later** | Still waiting (section 6) |
| 4 | SMS | All seven messages: absences, dues reminders, fee receipts, results, leave decisions, notices, substitute classes | Provider not named yet (section 6) |
| 5 | ID card | The client will send their own sample card | Waiting for the sample (section 6) |
| 6 | Salary payments | Paid **by hand and by bank**; no bKash or other mobile wallet | Bank name and file sample still needed (section 6). No mobile-banking field |
| 7 | Leave policy | No carry-forward, no half days, no second approval; Thursday is a full day | As built |
| 8 | Employee numbers | Typed by hand | As built |
| 9 | Part payments, refunds, advances | Whole bills, oldest first; no refunds or advances | As built |
| 10 | Audit records | Kept for ever | As built; no retention job |
| 11 | Attestation certificate | Not needed now | Nothing to build |
| 12 | Old data (EximusEdu) | Later | Postponed (5.12) |

### Still to ask

1. The SMS provider's name.
2. The hosting provider and the new domain name, with who looks after the server.
3. The bank's name and branch, and whether the bank wants a salary file (and a sample of it).
4. The sample ID card.
