# Student fees

Phase 8 follows the client decisions of 2026-11-25 ([CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md), fees items 12–18). It is built step by step.

| Step | Content | Status |
| --- | --- | --- |
| 1 (8.1) | Fee heads and the fee list | Done |
| 2 (8.2) | Discounts and scholarships, approved with a reason | Done |
| 3 (8.3) | Monthly and one-time bills (due on the 10th), with no duplicate month | Done |
| 4 (8.4, 8.5) | Payments, receipts (`MUGDA-26-000001`), fines entered by hand | Done |
| 5 (8.6) | Cancelling or reversing with a reason, without deleting | Done |
| 6 (8.7) | Dues list, collection reports and the student ledger | Done |
| 7 | Dues and exams: admit cards and held-back results, with a waiver by the head of institution | Done (admit cards print from the browser; no PDF needed) |

## Step 1: fee heads and the fee list

### Rules

- **One list for every branch.** The client decided that fee rates depend on the **class only** and are the same in every branch.
  - Classes belong to a branch, so the fee list is keyed by the **class name**. The name is matched without regard to case or extra spaces.
  - A rate for "Class 5" applies to the Class 5 of every branch.
  - If a branch renames a class, its rates must be entered again under the new name. The screen warns about rates whose class name no longer matches an active class.
- **Fee heads** are, for example, Tuition fee, Admission fee and Exam fee. Each head has:
  - a **code** of 2–20 capital letters, digits or underscores, which cannot change later;
  - a name and an optional description;
  - an order on the list;
  - a status (active or inactive);
  - **how it is billed:**
    - *Every month:* the head goes on every monthly bill (step 3).
    - *When billed (one time):* admission, session and exam fees are billed when the office chooses.
- **Rates:**
  - A rate is the amount of one head for one class **from a date**. It applies until the next rate of the same head and class.
  - A new amount from a later date does not change the old one, which stays as history. Bills already made keep their own amounts.
  - Saving the same amount that is already in effect changes nothing.
  - To stop charging a head for a class, set it to 0 from a date.
  - A wrong rate can be deleted from the class history.
  - Amounts are in taka, with up to 2 decimals, from 0 to 1,00,00,000.
- **Inactive heads:**
  - The list shows their rates, but they cannot be given new rates.
  - They do not count in the monthly total.
- **Deleting a head:** only a head with no rates, bills or student policies can be deleted. Otherwise make it inactive.
- **Permissions:** the new module `fees`, with these permissions:
  - `fees.read` to see heads and the list;
  - `fees.create` to add heads;
  - `fees.update` to change heads and set rates;
  - `fees.deactivate` to delete unused heads and rates.

  Changing anything needs **access to all branches** (`GLOBAL_BRANCH_SCOPE_REQUIRED`), because the list is the same for every branch.
- **Audit (module `fees`, no branch):**
  - `FEE_HEAD_CREATED`, `FEE_HEAD_UPDATED` and `FEE_HEAD_DELETED`, with the head before and after;
  - `FEE_RATES_SET`, with the date and each change (head, class, old amount, new amount);
  - `FEE_RATE_DELETED`.

### Database

Migration `20261126100000_fee_heads_rates`:

- **`FeeCategory` (fee head):**
  - The new enum `FeeFrequency` (`MONTHLY`, `ONE_TIME`) replaces the unused `isRecurring` column.
  - It adds `displayOrder`, `createdAt` and `updatedAt`.
  - Checks:
    - the code format;
    - the name length.
  - Heads made here are organization-wide (`branchId` NULL). The column stays for the branch checks of the later fee tables.
- **`FeeRate`** replaces the old unused `FeeStructure` table, which had no rows.
  - Fields: head, `classKey`, `className`, amount, `effectiveFrom`, who set it, and the created and updated times.
  - Unique on (head, class key, date).
  - Checks:
    - The amount is 0 or more.
    - The class name is 1–100 characters.
    - `classKey` must be the trimmed, lower-case name with single spaces.
  - Trigger `FeeRate_head_global_check`: a rate's head must be organization-wide.

### API

These routes are under `/api/v1/fees`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/heads` | `fees.read` |
| POST | `/heads` (`{ code, name, description?, frequency, displayOrder? }`) | `fees.create` + all branches |
| PATCH | `/heads/:headId` (`{ name?, description?, frequency?, displayOrder?, status? }`) | `fees.update` + all branches |
| DELETE | `/heads/:headId` | `fees.deactivate` + all branches |
| GET | `/list?date=YYYY-MM-DD` | `fees.read` |
| GET | `/rates?className=` (one class's history) | `fees.read` |
| PUT | `/rates` (`{ effectiveFrom, rates: [{ feeCategoryId, className, amount }] }`) | `fees.update` + all branches |
| DELETE | `/rates/:rateId` | `fees.deactivate` + all branches |

`GET /list` returns, for the chosen date (today in Dhaka if no date is given):

- the heads in order;
- one row per class name, with:
  - the branches that have that class;
  - the rate in effect for each head;
  - the monthly total of the active monthly heads;
- `unmatched`: class names that have rates but no active class.

**Error codes:**

- `FEE_HEAD_CODE_TAKEN` (409)
- `FEE_HEAD_NOT_FOUND` (404)
- `FEE_HEAD_IN_USE` (409)
- `FEE_RATES_INVALID` (422): `details` lists every problem, such as an unknown class name, an inactive head, or a head and class given twice. Nothing is saved when any entry is refused.
- `FEE_RATE_NOT_FOUND` (404)

### Screen

The page is **Fees → Fee setup** (`/fees`). It has no branch selector, because the list is the same for every branch.

- **Fee list tab:**
  - **Table:** a row for each class name, with the branches that have it, and a column for each fee head. It also shows the monthly total.
  - **Date:** the boxes show the amounts in effect on that date.
  - **Editing:** type new amounts; changed boxes are highlighted. **Save … from *date*** saves only the changed boxes, from that date.
  - **History:** click a class name to see its history. A wrong rate can be deleted from there.
- **Fee heads tab:** add, edit, make inactive or active, and delete an unused head.

### Code

- **Backend:** module `backend/src/modules/fees`, with controller, interface, routes, service and validation files.
  - `rateOn` finds the rate in effect on a date, and `classKeyOf` makes the class key. Step 3 will use both.
- **Frontend:**
  - `features/fees`: the management page, the heads panel and the list panel;
  - the page `app/(dashboard-group)/fees`;
  - a "Fees" group in the menu.

### Tests

- **Backend (`tests/unit/fees/fee.service.test.ts`, 6 tests):**
  - the class key and the rate in effect;
  - the fee list:
    - class order and joining branches by name;
    - the monthly total without one-time or inactive heads;
    - unmatched names;
  - heads:
    - code taken;
    - deleting a head in use;
    - audit;
  - rates:
    - setting from a date and keeping history;
    - skipping unchanged amounts;
    - refusing bad entries, with nothing saved;
  - deleting a rate;
  - route wiring.
- **Frontend (`fee.types.test.ts`, 2 tests):** finding the changed boxes, and refusing a cleared or badly written amount.
- **Real database (2026-11-26),** using a temporary test that was deleted afterwards. Results:
  - A head was created and two rates were set (1,500 from January, 1,750.50 from July). March showed 1,500 and July showed 1,750.50, and the history listed both.
  - A head with rates could not be deleted.
  - The database refused:
    - a negative amount;
    - a wrong class key;
    - a lower-case code;
    - a rate on a branch-only head.
  - No heads or rates were left behind.

## Step 2: discounts and scholarships

### Rules

The client decided that a discount, scholarship or sibling discount is a percentage or a fixed amount, that the branch admin approves it, and that it is kept on record.

- **A discount** belongs to one student of the branch. It has:
  - a **kind**: Discount, Scholarship, Sibling discount or Other;
  - **what it covers:** one fee head, or every fee head;
  - **how much**, as either:
    - a **percentage** of the fee (100% means free), for one head or every head;
    - a **fixed amount**: taka off each month for **one** head. It is never more than the fee itself.
  - **from** a date, and optionally **to** a date;
  - a **reason** of 3–500 characters, which is required.
- **Flow:**
  - A user with `fees.create` asks for it. It then waits for approval (`PENDING`).
  - A user with `fees.approve` (the branch admin) **approves** it, with an optional note, or **rejects** it, with a note.
  - A pending request can be **cancelled** with a note, by anyone with `fees.create`.
  - The person who asked cannot approve their own request (`FEE_DISCOUNT_SELF_APPROVAL`). The exception is a user with access to all branches, such as the System Admin, so that a single admin is not blocked.
- **Ending:**
  - An approved discount is ended with a **last day** and a reason. Its end date may move earlier, never later.
  - Nothing is deleted.
- **Only one at a time:** a student can have only one live (pending or approved) discount for a fee head over the same dates.
  - A discount for every head overlaps any other discount of the student (`FEE_DISCOUNT_OVERLAP`, 409).
  - The database checks this too.
- **Only approved discounts count:** only they reduce the monthly bills of step 3. The fee preview lists pending ones separately.
- **Fee preview:** shows what one month costs the student on a date.
  - It takes the monthly heads of the student's class in the branch's current academic year, from the fee list, and subtracts the approved discounts.
  - A head's own discount comes before an every-head discount.
- **Audit (module `fees`, entity `StudentFeePolicy`):** `FEE_DISCOUNT_REQUESTED`, `FEE_DISCOUNT_APPROVED`, `FEE_DISCOUNT_REJECTED`, `FEE_DISCOUNT_CANCELLED` and `FEE_DISCOUNT_ENDED`. Each record has the student number, the amount, the dates and the note.

### Database

Migration `20261126130000_fee_discounts` reshapes the unused `StudentFeePolicy` table, which had no rows.

- **New enums:** `FeeDiscountKind` and `FeeDiscountStatus` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`).
- **Required columns:** type, value, start date and reason.
- **New columns:**
  - who asked (`requestedById`);
  - who decided and when (`decidedById`, `decidedAt`), with the note (`decisionNote`);
  - who ended it, when and why (`endedById`, `endedAt`, `endReason`);
  - `updatedAt`.
- **Checks:**
  - The type is only a percentage or a fixed amount.
  - The value is above 0, and a percentage is at most 100.
  - A fixed amount needs a fee head.
  - The reason is 3–500 characters.
  - A decided row has a decision time, and a rejected or cancelled row has a note.
  - An ended row is approved and has an end date and a reason.
- **Trigger `StudentFeePolicy_no_overlap_check`:**
  - It refuses a live discount that overlaps another live one of the same student, for the same head or for every head.
  - A per-student lock stops two requests made at the same moment.

### API

These routes are under `/api/v1/fee-discounts/branches/:branchId`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/?status=&studentId=` | `fees.read` |
| GET | `/students?search=` (active students of the branch, at most 20) | `fees.read` |
| GET | `/students/:studentId/preview?date=` | `fees.read` |
| POST | `/` (`{ studentId, feeCategoryId, kind, type, value, validFrom, validTo, reason }`) | `fees.create` |
| POST | `/:discountId/approve` (`{ note? }`) | `fees.approve` |
| POST | `/:discountId/reject` (`{ note }`) | `fees.approve` |
| POST | `/:discountId/cancel` (`{ note }`) | `fees.create` |
| POST | `/:discountId/end` (`{ endDate, reason }`) | `fees.approve` |

Every route also needs access to the branch.

**Error codes:**

- `FEE_DISCOUNT_NOT_FOUND` (404)
- `FEE_DISCOUNT_STUDENT_NOT_FOUND` (404)
- `FEE_DISCOUNT_INVALID` (422, with the problems)
- `FEE_DISCOUNT_OVERLAP` (409)
- `FEE_DISCOUNT_SELF_APPROVAL` (403)
- `FEE_DISCOUNT_NOT_PENDING` (409)
- `FEE_DISCOUNT_NOT_APPROVED` (409)

### Screen

The page is **Fees → Discounts** (`/fee-discounts`).

- **Lists:** choose the branch, then a list: Waiting for approval, Approved, Rejected, Cancelled or All.
- **Each row shows:**
  - the student, the head, the amount and the period;
  - the state: in effect, starts later, over, or "Stopped discount (last day …)" once it has been stopped;
  - the reason, who asked, and who decided or ended it, with their notes.
- **Monthly fees:** clicking a student's name shows their monthly fees with the discounts taken off.
- **New discount:**
  1. Find the student by name, student ID or admission number. Their monthly fees appear.
  2. Choose the head, kind, type, amount, dates and reason.
  3. Press **Send for approval**.
- **Row buttons:**
  - **Approve**, **Reject** and **Cancel** on a waiting row;
  - **Stop discount** on an approved row that is not over and not stopped yet.

  Each one opens a small form for the note or the last day.

### Code

- **Backend:** module `backend/src/modules/fee-discounts`, with controller, interface, routes, service and validation files.
  - `discountFor` (the approved discount of a head on a date) and `discountAmount` (taka off a fee) are exported for step 3.
- **Frontend:**
  - `features/fee-discounts`: the management page, the form and the fee preview;
  - the page `app/(dashboard-group)/fee-discounts`.

### Tests

- **Backend (`tests/unit/fee-discounts/fee-discount.service.test.ts`, 8 tests):**
  - overlaps;
  - percentage and capped fixed amounts;
  - choosing the head's own discount first;
  - checking a request: another branch, the problems list, an inactive head, overlaps;
  - approval:
    - refused for the requester's own request;
    - allowed for an all-branch requester;
    - reject, cancel and audit;
  - ending within the dates;
  - the monthly preview, with a pending discount left out;
  - route wiring.
- **Frontend (`fee-discount.types.test.ts`, 2 tests):** the labels and the form checks.
- **Real database (2026-11-26),** using a temporary test that was deleted afterwards. Results:
  - **Search:** found the student with their class.
  - **Overlap:** a request overlapping a pending one was refused by the service, and also by the database trigger.
  - **Checks:** the database refused a fixed amount without a head, and a rejection without a note.
  - **Approval and preview:** a 40% scholarship was approved by another user. The preview showed 1,500 − 600 = 900.
  - **Ending:** ending it on 2026-10-31 made it "over", and the November preview had no discount.
  - **Clean-up:** the test data was removed.

## Step 3: monthly and one-time bills

### Rules

- **Monthly bills:**
  - Each active student of the branch's **current academic year**, in one class or in all classes, gets **one bill per month**.
  - The bill has a line for each active **monthly** fee head that has a rate for the student's class. Each line shows the amount, the discount and what is left to pay.
  - The rate and the approved discount are those **in effect on the 1st of the month**. A student who joined during the month pays the full month.
  - The bill is **due on the 10th** of the month.
  - The month must fall within the academic year.
- **One-time bills** are for admission, session or exam fees.
  - They have a **title**, such as "1st semester exam fee 2026", and one or more active **one-time** heads.
  - They are made for a class. On the preview, the office can untick students who should not get the bill.
  - The rates and discounts are those in effect on the day the bills are made. The due date is chosen.
- **Never twice:**
  - A student has one live (not cancelled) bill per month, and one per one-time title (not case-sensitive).
  - Running the same bills again only bills the students who were left out.
  - The database enforces this with partial unique indexes.
  - Only one bill run per branch happens at a time (an advisory lock).
- **Preview first:** the preview lists every student as **Will be billed**, **Already billed** (with the bill number) or **No fee set for the class**, with the totals. Nothing is saved until **Make … bills** is pressed.
- **A 0-taka bill**, for example one with a 100% discount, is made as **Paid**, so it stays on record.
- **Bill number:** `MUGDA-INV-26-000001`. That is the branch code, `INV`, the year the bill was made, and a serial per branch and year (`NumberSequence`, scope `FEE_INVOICE`). Payment receipts get their own numbers in step 4.
- **Status shown:**
  - **Unpaid** or **Partly paid**;
  - **Overdue**: unpaid or partly paid, and past the due date;
  - **Paid**;
  - **Cancelled**.

  Overdue is worked out when the bill is read; it is not stored. There is **no automatic fine**: the office adds a fine by hand (step 4).
- **Cancelling:**
  - Only a bill with **no payment** can be cancelled. It needs a reason (3–500 characters) and `fees.approve`.
  - Nothing is deleted, and the bill keeps its number.
  - After cancelling, the student can be billed for that month or title again.
- **Permissions:**
  - `fees.read` to see bills;
  - `fees.create` to preview and make bills;
  - `fees.approve` to cancel.

  All of them need access to the branch.
- **Audit (module `fees`):**
  - `FEE_BILLS_CREATED` and `FEE_ONE_TIME_BILLS_CREATED`, one record per run, with the title, the year, how many bills were made and skipped, the total, and the first and last numbers;
  - `FEE_BILL_CANCELLED`.

### Database

Migration `20261126160000_fee_invoices` changes the existing, unused `FeeInvoice` table.

- **New columns:**
  - `kind`, using the new enum `FeeInvoiceKind` (`MONTHLY` or `ONE_TIME`);
  - `billingMonth` (the 1st of the month);
  - `title`;
  - `classId` and `sectionId`: the student's class and section when the bill was made;
  - `createdById`.
- **`FeeInvoiceItem`** gets `discountId`, the approved discount that reduced the line.
- **Checks:**
  - A monthly bill has a billing month that falls on the 1st, and a one-time bill has none.
  - The title is 1–120 characters.
  - A cancelled bill, and only a cancelled one, has a cancel time, and it has a reason.
  - The older checks still apply: total = subtotal − discount + fine, and balance = total − paid.
- **Indexes and triggers:**
  - Partial unique index `FeeInvoice_monthly_live_key`: one live bill per student and month.
  - Partial unique index `FeeInvoice_one_time_live_key`: one live bill per student and title.
  - Trigger `FeeInvoice_class_refs_check`: the class and section belong to the bill's branch.
  - Trigger `FeeInvoiceItem_discount_check`: a line's discount belongs to the same student.

### API

These routes are under `/api/v1/fee-invoices/branches/:branchId`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/setup` (current year, classes, one-time heads) | `fees.read` |
| GET | `/?kind=&month=YYYY-MM&classId=&state=&search=` (at most 1000) | `fees.read` |
| GET | `/:invoiceId` (with the lines and the branch header) | `fees.read` |
| POST | `/monthly/preview`, `/monthly` (`{ month, classId? }`) | `fees.create` |
| POST | `/one-time/preview`, `/one-time` (`{ title, headIds, dueDate, classId?, studentIds? }`) | `fees.create` |
| POST | `/:invoiceId/cancel` (`{ reason }`) | `fees.approve` |

**Error codes:**

- `FEE_BILL_BRANCH_NOT_FOUND` (404)
- `FEE_BILL_NO_YEAR` (422): the branch has no current academic year.
- `FEE_BILL_INVALID` (422): the month is outside the year, or a head is wrong (with the problems).
- `FEE_BILL_NOTHING_TO_BILL` (409)
- `FEE_BILL_NOT_FOUND` (404)
- `FEE_BILL_CANCELLED` (409)
- `FEE_BILL_HAS_PAYMENTS` (409)

### Screen

The page is **Fees → Bills** (`/fee-bills`). Choose the branch; the current academic year is shown.

- **Bills tab:**
  - **Filters:** kind, month, class, status, and a search by bill number, name or student ID.
  - **Totals:** billed, paid and due. Cancelled bills are not counted.
  - **Opening a bill:** click its number to see the lines, **Print bill** (A4) and **Cancel bill**.
- **Monthly bills tab:** choose the month and a class (or all), then **Preview bills** and **Make N bills for *month***.
- **One-time bills tab:**
  1. Enter the title, the due date and the class, and tick the heads.
  2. Press **Preview bills**, and untick any student who should not get the bill.
  3. Press **Make N bills**.

### Code

- **Backend:** module `backend/src/modules/fee-invoices`, with controller, interface, routes, service and validation files.
  - It uses `rateOn` and `classKeyOf` (step 1), and `discountFor` and `discountAmount` (step 2).
  - `reserveSequenceValues` (in `utility/numberSequence.ts`) takes a block of bill numbers in one statement.
- **Frontend:**
  - `features/fee-invoices`: the management page, the bill list and detail, the billing panels, the preview table, and the print page `billHtml`;
  - the page `app/(dashboard-group)/fee-bills`.

### Tests

- **Backend (`tests/unit/fee-invoices/fee-invoice.service.test.ts`, 7 tests):**
  - the monthly plan:
    - the rate of the 1st of the month;
    - inactive and one-time heads left out;
    - 50% and 100% discounts;
    - a class with no rates;
    - the due date on the 10th;
  - making bills once, and running again with nobody to bill;
  - the line descriptions and the discount link;
  - refusing a month outside the year, and an unknown branch;
  - one-time bills:
    - head checks;
    - chosen students;
    - one bill per title;
  - cancelling:
    - refused for a bill with a payment, for a bill already cancelled, and for another branch;
    - billing again after a cancel;
  - the status labels;
  - route wiring.
- **Frontend (`fee-invoice.types.test.ts`, 2 tests):** the month name, and the printed bill (escaping, discount, total, balance, the cancelled banner).
- **Real database (2026-11-26),** using a temporary test that was deleted afterwards. The bill counter was put back. Results:
  - **Making bills:** the setup and the preview worked. Two monthly bills were made, `MUGDA-INV-26-000001` and `MUGDA-INV-26-000002`, in about 2.8 s on the development database.
  - **Duplicates:** running again had nobody to bill. The unique index refused a second bill for the same month, and the check refused a "monthly" bill dated the 2nd.
  - **One-time bills:** two were made.
  - **Reading:** the list showed the bills as overdue (a past month). The detail showed the lines.
  - **Cancelling:** a cancel was recorded with its user, and the student could then be billed again. A search by bill number found the bill.
  - **Clean-up:** everything was removed.

## Step 4: payments, receipts and fines

### Rules

- **A payment** is money from one student, for one or more of the student's bills in the branch.
  - The money goes to the chosen bills **oldest due date first**.
  - It cannot be more than what those bills owe (`FEE_PAYMENT_TOO_MUCH`). Advance payment is not supported yet.
  - Each bill becomes **Partly paid** or **Paid**.
- **How it was paid:** Cash, Bank deposit, Cheque, bKash, Nagad, Rocket, Card or Other.
  - Anything but cash needs the slip, cheque or transaction number. The database checks this too.
  - The office records the money by hand; an online gateway comes later.
- **Date received:** today (saved with the time) or up to **90 days back** (saved at noon in Dhaka). It cannot be in the future.
- **Receipt number:** `MUGDA-26-000001`. That is the branch code, the year of the payment, and a serial per branch and year (`NumberSequence`, scope `FEE_RECEIPT`).
- **Saved once:**
  - Each payment form carries an **idempotency key**. Pressing Save twice, or a retry after a network error, gives back the same receipt (`duplicate: true`) and takes nothing more.
  - The database has a unique index on (branch, key).
- **Two counters at once:**
  - The bills are **locked** (`SELECT … FOR UPDATE`) while a payment is saved.
  - When two counters take money for the same bill together, the second waits and is then checked against the new balance.
- **Late fine** (client decision: no automatic fine):
  - A user with `fees.approve` adds a fine by hand to any bill that is not cancelled, with a reason.
  - It raises the bill's fine, total and balance. A paid bill becomes partly paid again.
  - A fine can be **waived**, with a reason, while the money received does not already cover it. Otherwise the payment must be reversed first (step 5, `FEE_FINE_PAID`).
  - A waived fine stays on record.
- **A bill's status follows its amounts:** unpaid (nothing paid, balance due), partly paid, or paid (balance 0). The database checks this.
- **Permissions:**
  - `fees.read` to see dues, payments and receipts;
  - `fees.create` to take money;
  - `fees.approve` to add or waive a fine.

  All of them need access to the branch.
- **Audit (module `fees`):**
  - `FEE_PAYMENT_RECEIVED`, with the receipt number, student, amount, method, reference, date and the amount paid on each bill;
  - `FEE_FINE_ADDED` and `FEE_FINE_WAIVED`.

### Database

Migration `20261126190000_fee_payments`:

- **`FeePayment`:**
  - It gets `createdAt`, the time the payment was entered. `paidAt` is the day the money came in.
  - A check requires a reference for every method except cash.
  - A check makes a reversed payment carry its time and reason (step 5).
- **New table `FeeFine`:**
  - Fields: bill, amount, reason, who added it and when, and who waived it, when and why.
  - Checks: the amount is above 0, the reason is 3–500 characters, and a waived fine has a waive reason.
  - Branch trigger: the fine belongs to the bill's branch.
- **`FeeInvoice`:** check `FeeInvoice_status_amounts_check` ties the status to the paid amount and the balance.
- **Trigger `FeePaymentAllocation_live_check`:** money goes only to a bill that is not cancelled, and only from a completed payment.

### API

These routes are under `/api/v1/fee-payments/branches/:branchId`.

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/students/:studentId/dues` (the bills with money due, oldest first) | `fees.read` |
| POST | `/` (`{ studentId, invoiceIds, amount, method, reference?, paidOn?, notes?, idempotencyKey }`) | `fees.create` |
| GET | `/?from=&to=&method=&studentId=&search=` (at most 1000) | `fees.read` |
| GET | `/:paymentId` (the receipt, with the branch header and the student's class) | `fees.read` |
| POST | `/bills/:invoiceId/fines` (`{ amount, reason }`) | `fees.approve` |
| POST | `/fines/:fineId/waive` (`{ reason }`) | `fees.approve` |

The bill detail (`GET /fee-invoices/branches/:branchId/:invoiceId`) now also lists the bill's fines and payments.

**Error codes:**

- `FEE_PAYMENT_STUDENT_NOT_FOUND` (404)
- `FEE_PAYMENT_INVALID` (422): a missing reference, a bad date, a bill chosen twice, or a bill that is not the student's, is cancelled or is paid (with the problems).
- `FEE_PAYMENT_TOO_MUCH` (422)
- `FEE_PAYMENT_NOT_FOUND` (404)
- `FEE_PAYMENT_BILL_NOT_FOUND` (404)
- `FEE_FINE_NOT_FOUND` (404)
- `FEE_FINE_INVALID` (409)
- `FEE_FINE_PAID` (409)

### Screen

The page is **Fees → Collection** (`/fee-collection`).

- **Receive money:**
  1. Find the student. Their bills with money due are listed oldest first, and overdue ones are marked.
  2. Untick any bill that is not being paid. The amount starts at what the ticked bills owe and can be changed.
  3. Each row shows how much of this payment goes to it, and the amount is also shown in words.
  4. Choose how it was paid, the reference and the date, then press **Receive … taka**.
  5. The receipt appears with **Print receipt**. It prints on one A4 page with an office copy and a student copy, the bills paid, what is still due on each, and the amount in words.
- **Fine:** a user with `fees.approve` sees **Fine** on each bill row, for adding a fine with its reason.
- **Payments tab:**
  - Money received in a date range (today by default), with totals by method.
  - Search by receipt number, reference, name or student ID.
  - **Receipt** reprints a receipt.
- **Bills page:** a bill's detail lists its fines (with **Waive**) and the payments made on it.

### Code

- **Backend:** module `backend/src/modules/fee-payments`, with controller, interface, routes, service and validation files.
  - `allocateOldestFirst` spreads the money over the bills.
  - The fee-invoices detail now includes fines and payments.
- **Frontend:**
  - `features/fee-payments`: the management page, the collection panel, the payments panel, `receiptHtml`, `amountInWords`, and `printLater` (opens the print window inside the click, so pop-up blockers allow it);
  - the page `app/(dashboard-group)/fee-collection`.

### Tests

- **Backend (`tests/unit/fee-payments/fee-payment.service.test.ts`, 6 tests):**
  - oldest-first spreading;
  - dues;
  - payment:
    - the receipt and the bill statuses;
    - a second press giving the same receipt;
    - refusing too much money, wrong bills, a missing reference, and future or very old dates;
    - a back-dated bank payment saved at noon;
  - fines:
    - adding one, refused on a cancelled bill or in another branch;
    - waiving one;
    - refusing to waive a fine already covered by money;
  - route wiring.
- **Frontend (`fee-payment.types.test.ts`, 3 tests):**
  - amounts in words (lakh and crore);
  - the same spreading as the server;
  - the two-copy receipt.
- **Real database (2026-11-26),** using a temporary test that was deleted afterwards. The counters were put back. Results:
  - **Payments:** a 50-taka fine raised the balance to 1,050. Paying 600 gave `MUGDA-26-000001`, and pressing again gave the same receipt.
  - **Too much:** 500 against the 450 due was refused.
  - **Two counters:** two counters paying 300 each at the same moment ended with one accepted (`MUGDA-26-000002`) and one refused as too much. The bill ended partly paid (paid 900, balance 150).
  - **Refused:**
    - cancelling a bill with money on it;
    - a bank payment without a reference (database check);
    - marking a bill with a balance as paid (database check).
  - **Reading:** the bill detail showed the fine and both payments. The day's payments and the receipt read back correctly.
  - **Clean-up:** everything was removed.

## Step 5: reversing and refunding a payment

The client decisions of 2026-11-25 say nothing about refunds. These standard-school defaults were agreed with the user on 2026-11-29.

### Rules

- **Two actions on a receipt:**
  - **Reverse:** cancel a wrong entry, such as the wrong student, the wrong amount or the wrong method. The money never changed hands.
  - **Refund:** give money that was received back to the payer.
- **Always the whole receipt.**
  - Partial refunds are not supported.
  - To correct an amount, reverse the receipt and take the right amount again with a new receipt.
- **Effect on the bills:**
  - Each bill the receipt paid gets that money back: `paidTotal` goes down and `balance` goes up.
  - The bill's status is worked out again (Paid → Partly paid or Unpaid).
  - The payment row is locked first, then its bills in id order, inside one transaction.
- **Nothing is deleted:**
  - The payment and its allocations stay.
  - The payment gets the status `REVERSED` or `REFUNDED`, with the time, who did it and the reason (3–500 characters).
  - The receipt number is never used again.
- **Refund details:**
  - How the money went back (Cash, bKash, Bank and so on). Any method except cash needs a slip, cheque or transaction number.
  - The day it went back: today, or up to 90 days back (as in step 4). It cannot be in the future or before the day the money was paid.
- **Who:**
  - It needs `fees.approve` and access to the branch.
  - The person who took the money cannot reverse or refund it themselves (`FEE_PAYMENT_SELF_REVERSAL`), unless they have access to all branches. This is the same rule as approving discounts.
- **No time limit.**
- **What becomes possible afterwards:**
  - With no money left on it, the bill can be cancelled through the step 3 cancel flow.
  - A fine that the money had covered can now be waived (before, this gave `FEE_FINE_PAID`).
- **Concurrency:** when two approvers act on the same receipt at once, the second waits and is then refused with `FEE_PAYMENT_NOT_REVERSIBLE`.
- **Audit (module `fees`):** `FEE_PAYMENT_REVERSED` and `FEE_PAYMENT_REFUNDED`. Each records the receipt, student, amount, reason, the refund method, reference and date, and how much went back to each bill with its new balance.

### Database

Migration `20261129100000_fee_reversals`:

- **`FeePayment` gains `refundMethod`, `refundReference` and `refundedAt`.**
  - `reversedAt`, `reversedById` and `reversalReason`, which already existed, record who did it and why for both actions.
- **`FeePayment_reversal_check` is replaced:** a `REVERSED` or `REFUNDED` payment needs its time and reason.
- **New `FeePayment_refund_check`:**
  - only a `REFUNDED` payment has a refund method and date;
  - a refund reference appears only on a refund;
  - any method except cash needs a reference.
- **Trigger `FeePayment_immutable_check`:**
  - The branch, student, receipt number, amount, method, reference and date of a payment never change.
  - A completed payment can only become reversed or refunded.
  - A reversed or refunded payment never changes again.
- **Trigger `FeePaymentAllocation_kept_check`:** an allocation's payment, bill and amount never change.
  - The application never deletes allocations either, but a delete is still possible so test clean-up can remove its own rows.

### API

| Method | Path (under `/api/v1/fee-payments/branches/:branchId`) | Permission |
| --- | --- | --- |
| POST | `/:paymentId/reverse` (`{ reason }`) | `fees.approve` |
| POST | `/:paymentId/refund` (`{ reason, method, reference?, refundedOn? }`) | `fees.approve` |

Both return the receipt. The payment list and the receipt now include `reversal`: `{ kind, at, byName, reason, refundMethod, refundReference, refundedOn }`, or `null`.

**Error codes:**

- `FEE_PAYMENT_NOT_FOUND` (404)
- `FEE_PAYMENT_SELF_REVERSAL` (403)
- `FEE_PAYMENT_NOT_REVERSIBLE` (409): already reversed or refunded.
- `FEE_PAYMENT_REVERSAL_INVALID` (422): a refund with no reference, or a refund date in the future, more than 90 days back, or before the payment.

### Screen

These changes are on **Fees → Collection → Payments**.

- **Buttons:** a user with `fees.approve` sees **Reverse** and **Refund** on each completed receipt.
- **The form:**
  - It lists how much each bill gets back.
  - It asks for the reason.
  - For a refund, it also asks how the money went back, the reference and the date.
- **Undone receipts in the list:**
  - The receipt number and amount are struck through, with "Reversed …" or "Refunded …" and who did it and why.
  - The totals count only completed receipts. A second line shows the reversed and refunded receipts and their amounts.
- **Reprinting an undone receipt:** both copies carry **"REVERSED — NOT VALID AS A RECEIPT"** or **"REFUNDED — …"**, with the refund details and the reason.
- **Bills page:** the bill detail marks such payments as Reversed or Refunded.

### Code

- **Backend:**
  - `fee-payments` module: `reverse`, `refund` and the repository's `reversePayment`.
  - The lock order is payment first, then bills in id order. New payments now also lock bills in id order.
- **Frontend:**
  - `features/fee-payments`: `UndoForm` in `payments-panel.tsx`, `paymentTotals` and the receipt stamp (`voidNote`) in `fee-payment.types.ts`, and the API calls `reversePayment` and `refundPayment`.

### Tests

- **Backend (`tests/unit/fee-payments/fee-payment.service.test.ts`, 3 new tests, 9 in all):**
  - Reversal:
    - the bills get the money back;
    - the cashier cannot undo their own receipt, unless they have access to all branches;
    - another branch gets 404;
    - a second reversal is refused;
    - the audit records how much went back to each bill.
  - Refund:
    - a missing reference is refused;
    - a future date, or a date before the payment, is refused;
    - the bKash method, reference and date are saved.
  - A fine covered by money can be waived once its payment is reversed.
  - Route wiring.
- **Frontend (`fee-payment.types.test.ts`, 4 tests):**
  - the refunded stamp on both copies, with the text escaped;
  - totals that count only completed receipts.
- **Real database (2026-11-29),** using a temporary 100-taka one-time bill and a temporary test that was deleted afterwards:
  - **Reversal:**
    - 10 taka paid (`MUGDA-26-000001`) left a balance of 90.
    - The cashier's own reversal was refused.
    - After another user reversed it, the bill was back at paid 0, balance 100, Unpaid.
    - The payment and its allocation were kept.
  - **Two approvers at once:** of two reversals of `MUGDA-26-000002`, 1 succeeded and 1 was refused (`FEE_PAYMENT_NOT_REVERSIBLE`). The money went back only once.
  - **Refused by the database:**
    - changing a payment's amount;
    - "refunded" with no method;
    - a bKash refund with no reference;
    - changing an allocation's amount;
    - changing a reversed payment;
    - putting a reversed payment back to completed.
  - **Refund:** a bKash refund of `MUGDA-26-000003` (TMP-TX-1, 2026-11-29) set the balance back to 100.
  - **Reading back:** the list showed REFUNDED, REVERSED, REVERSED.
  - **Clean-up:**
    - The test payments, the bill and the new receipt counter were removed.
    - The audit rows remain (the audit log is append-only), with requestId `tmp-fee-reversal`.

### Deferred

- Partial refunds, and an advance or credit balance for a student.
- A cash book showing refunds on the day the money went back. This is now the step 6 collection report. The Payments tab still lists receipts by the day they were paid.
- Posting to accounting (Phase 9).

## Step 6: fee reports

The client gave no report layouts. These standard-school defaults were agreed with the user on 2026-11-29. There is no migration and no new permission.

### Rules

- **Who:**
  - Every report needs `fees.read` and access to the branch.
  - Users with all-branch access can also see the collection report and the monthly summary for **all branches together**.
- **Days are days in Dhaka (UTC+6).**
  - The same rule now applies to the payment day on receipts, the Payments tab and the bill detail. A payment taken at 01:30 in Dhaka used to show the day before.
- **Dues list:**
  - One line per student with money due on live bills (unpaid or partly paid), with:
    - the class, section and roll this year;
    - the first guardian (the primary one first) and their phone;
    - the number of bills, the oldest month, the total due, and the overdue part (bills whose due date has passed).
  - Filters:
    - class (this year);
    - **bills up to a month**: the billing month, or for a one-time bill the month it is due;
    - only students with overdue money;
    - at least an amount.
  - Order: class display order, section, roll. Totals by class and overall.
  - The amounts are today's balances.
  - The proposal said "dues up to a date". This became "bills up to a month", which also suits step 7 (all dues up to the exam month).
- **Dues by age** (added 2026-12-02):
  - The same live bills as the dues list (unpaid or partly paid, today's balances), grouped by how long each bill is past its **due date**. A bill without a due date counts from the day it was issued. Days are days in Dhaka.
  - Bands: **Not due yet** (the due date is today or later), **1–30 days**, **31–60 days**, **61–90 days** and **Over 90 days**.
  - **By class:** students with dues, the amount in each band, and the total.
  - **Students with dues:**
    - class, section, roll, name, student ID and guardian phone;
    - the amount in each band and the total;
    - **Oldest (days):** how far the oldest overdue bill is past its due date.
  - **Order:** oldest dues first by default (then the larger total), or by class, section and roll.
  - **Filters:** class and section (this year), only students with overdue money, and at least an amount.
  - Its totals always equal the dues list's.
- **Collection report** (a date range of at most 366 days):
  - **Received:** receipts that were not reversed, on the day the money came in. A receipt that was refunded later still counts as received on its day.
  - **Refunded:** on the day the money went back, by the refund method.
  - **Net** = received − refunded.
  - A reversed receipt (a wrong entry) is not counted anywhere.
  - Tables:
    - a summary with each method;
    - by branch (all branches only);
    - by day, with a column for each method;
    - by class (the bill's class);
    - by the person who took the money.
- **Student ledger:**
  - Every line by date, with a running balance:
    - a bill, after its discount;
    - a fine;
    - a waived fine (credit);
    - a payment (credit);
    - a refund (charged again);
    - a cancelled bill (credit of what it still charged).
  - A reversed payment is shown as "(reversed, not counted)" and has no balance.
  - The closing balance always equals what the student's live bills owe.
  - An academic year can be chosen. Earlier lines then become "Brought forward".
- **Monthly summary:**
  - It covers the monthly bills of the month and the one-time bills due in it.
  - Figures by class:
    - bills;
    - cancelled bills (counted, with no money);
    - fee, discount, fine and net;
    - paid so far, due, and Paid %.
  - Classes are joined by name across branches, because classes are per branch and the fee list is by class name.
  - It also shows what was **billed** under each fee head. Money is paid against whole bills, so it is not split by head.
- **Output:**
  - The tables on screen.
  - A CSV file for Excel. It uses the same safe CSV as the results, with formula-like cells neutralised.
  - An A4 page printed from the browser, with "Prepared by", "Accounts" and "Head of institution" signature boxes.

### API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/fee-reports/branches/:branchId/dues?classId=&sectionId=&upToMonth=&overdueOnly=true&minDue=` | |
| GET | `/api/v1/fee-reports/branches/:branchId/dues-aging?classId=&sectionId=&overdueOnly=true&minDue=&sort=oldest\|class` | Dues by age; `sort` defaults to `oldest` |
| GET | `/api/v1/fee-reports/branches/:branchId/collection?from=&to=` | `FEE_REPORT_INVALID` if from > to or more than 366 days |
| GET | `/api/v1/fee-reports/all/collection?from=&to=` | all-branch access |
| GET | `/api/v1/fee-reports/branches/:branchId/students/:studentId/ledger?academicYearId=` | `FEE_REPORT_STUDENT_NOT_FOUND`, `FEE_REPORT_YEAR_NOT_FOUND` |
| GET | `/api/v1/fee-reports/branches/:branchId/monthly?month=YYYY-MM` | |
| GET | `/api/v1/fee-reports/all/monthly?month=YYYY-MM` | all-branch access |

### Screen

The page is **Fees → Reports** (`/fee-reports`). It has five tabs: Dues list, Dues by age, Collection, Student ledger and Monthly summary.

- **Branch choice:**
  - The Collection and Monthly summary tabs offer "All branches" to users with all-branch `fees.read`.
  - The Dues list, Dues by age and Student ledger are always for one branch.
- **Buttons:** each report has **Download CSV (Excel)** and **Print**.

### Code

- **Backend:**
  - `backend/src/modules/fee-reports`, with controller, interface, routes, service and validation files.
  - The pure builders `buildDues`, `buildCollection`, `ledgerEntries` + `buildLedger` and `buildMonthly` are tested without a database.
  - `fee-payments` and `fee-invoices` now show the payment day in Dhaka.
- **Frontend:**
  - `features/fee-reports`: the management page with four panels, and `fee-report.types.ts`, which turns each report into tables.
  - It reuses `ReportTable`, `reportCsv`, `reportHtml` (which now takes the signature boxes), `printReport` and `saveBlob`.
  - The page `app/(dashboard-group)/fee-reports` and the menu item Fees → Reports.

### Tests

- **Backend (`tests/unit/fee-reports/fee-report.service.test.ts`, 10 tests):**
  - Dhaka days.
  - Dues list:
    - one line per student, the order, overdue amounts, class totals and "No class";
    - the month, class, overdue and minimum filters.
  - Collection:
    - a payment at 01:00 in Dhaka counted on the right day;
    - a refund on its own day, by its method;
    - a receipt paid and refunded in the range counted both ways;
    - by class, person and branch;
    - the date and 366-day checks.
  - Ledger:
    - the running balance through a discount, fine, waiver, cancelled bill, reversed payment, payment and refund, closing at what the live bills owe;
    - a year with the balance brought forward;
    - not found errors.
  - Monthly summary:
    - class, head and branch totals, Paid % and cancelled bills;
    - classes joined by name across branches.
  - Route wiring.
- **Payments:** a new test shows a payment at 01:30 in Dhaka on the right day (10 tests in that file).
- **Frontend (`fee-report.types.test.ts`, 4 tests):**
  - the dues table, total line, file name and accounts signatures; the phone number stays text in the CSV;
  - collection columns by method, and the branch table only for all branches;
  - the ledger with the balance brought forward and an uncounted reversed line;
  - the monthly tables.
- **Real database (2026-11-29),** using a temporary 100-taka one-time bill due today and a temporary test that was deleted afterwards. Payments: 60 in cash, and 25 by bKash that was then refunded in cash.
  - **Dues:** the student's due rose by 40. Overdue did not change, because the bill was due today.
  - **Collection today:** received +85 (cash 60, bKash 25), refunded +25 (cash), net +60. The five rows of the all-branch report add up to the total.
  - **Monthly summary:** bills +1, paid +60, due +40.
  - **Ledger:** BILL 100, PAYMENT 60, PAYMENT 25, REFUND 25. The closing balance was 40.
  - **Every student:** the check that each student's ledger closes at what their bills owe found no other bills in the dev database, so only the temporary bill was checked.
  - **Clean-up:** the payments, the bill and the receipt counter were removed. The audit rows remain, with requestId `tmp-fee-reports`.
  - **Speed (dev DB on Neon us-east-2, about 265 ms per round trip):** each report took about 0.5–0.8 s. The first ledger after start-up took longer while the database connections opened.

### Deferred

- **Collection by fee head.** This needs a client rule for how a payment is split over the heads of a bill, for example fine first and then heads in display order.
- Grouping dues by age: done on 2026-12-02 as the Dues by age report.
- ~~Dues reminders by SMS (Phase 12).~~ Done 2026-12-03: "Send reminder SMS…" on the dues list ([SMS.md](SMS.md#when-messages-are-made)). A payment also sends a "fee received" SMS when that message is on.
- PDF output (11.5).
- Finding students who have left. Ledger search finds active students only.

## Step 7: dues and exams

This step follows client decisions 10 (admit card layout), 17 (no admit card while fees up to the exam month are unpaid, unless the head of institution waives it) and 18 (results withheld for unpaid fees, unless waived). The details are defaults agreed with the user on 2026-11-29.

### Rules

- **Exam month:** the month of the exam's start date, or of its first routine date when it has no start date.
- **Dues:**
  - The money due on the student's live bills in the exam's branch, for bills of the exam month or earlier. This is the same "bills up to a month" rule as the step 6 dues list.
  - **Any amount holds the student back.** There is no minimum.
- **Worked out each time, never stored:**
  - Paying releases the student at once, and reversing that payment holds them back again.
  - The stored `StudentResult.status = WITHHELD` is not used.
- **Waivers (table `ExamDueWaiver`):**
  - **Kinds:**
    - `ADMIT_CARD` for one exam;
    - `EXAM_RESULT` for one exam's result;
    - `ANNUAL_RESULT` for one academic year's report card.
  - Each kind is separate. An admit-card waiver does not release the result.
  - A waiver needs `results.approve` (the head of institution) **or** `fees.approve` (the branch admin) for that branch, for all three kinds (user decision 2026-11-29, which extends client decision 17). It also needs a reason of 3–500 characters. The student must have money due (`EXAM_DUES_NOTHING_TO_WAIVE`) and be in that exam's class, or in the branch that year.
  - **One live waiver** per kind, target and student (`EXAM_DUES_ALREADY_WAIVED`).
  - A waiver can be **withdrawn** with a reason. It stays on record, and a new waiver can be given later.
- **Admit cards:**
  - **To see the list:** `exams.read`. It shows the exam's active students with section, roll, their dues ("Clear", "Withheld (X taka due)" or "Waived") and card number.
  - **To print:** `exams.update`. The exam must be SCHEDULED or ONGOING (`EXAM_DUES_NOT_SCHEDULED`), and the routine must have at least one date (`EXAM_DUES_NO_ROUTINE`).
  - Only students with no dues or a waiver are printed. The others are listed as left out.
  - **Card number:** given on the first print, for example `MUGDA-AC-26-000001` (NumberSequence `ADMIT_CARD`, per branch and year). A reprint keeps the number.
  - **The card:** two cards on each A4 page, printed from the browser, so no PDF is needed. Each card has:
    - the logo, the institution and branch, "ADMIT CARD" and the card number;
    - the exam, semester and year;
    - the student's photo (or an empty photo box), name, student ID, class, section and roll;
    - the routine: date, day, time, subject and room;
    - signatures of the exam controller and the head of institution.
- **Single exam results:**
  - The tabulation and merit sheets still show every result. A **Fees** column, which appears only when someone is withheld or waived, marks "Withheld (X taka due)" or "Waived".
  - Merit order does not change.
  - These are staff sheets. The student and guardian portal, which is not built yet, must hide withheld results.
- **Annual results and report cards:**
  - The annual month is the latest month among the class's published exams of the year.
  - A withheld student gets **no report card**. The print says who was left out.
  - The annual sheet shows the Fees column and the withheld list with Waive and Withdraw.
- **Audit (module `exams`):**
  - `ADMIT_CARDS_ISSUED`, with the card numbers, whether each was waived, and who was left out with how much due;
  - `EXAM_DUES_WAIVED`, with the due amount and month;
  - `EXAM_DUES_WAIVER_WITHDRAWN`.

### Database

Migration `20261129140000_exam_due_waivers`:

- Enum `ExamDueWaiverKind` and table `ExamDueWaiver`.
  - Fields: branch, student, kind, exam or academic year, reason, who waived it and when, and who withdrew it, when and why.
  - The exam and year links are RESTRICT. Users are SET NULL.
- **Checks:**
  - an exam waiver names an exam and no year, and an annual waiver the reverse;
  - the reason is 3–500 characters;
  - a withdrawn waiver has its withdraw reason.
- **Partial unique indexes:** one live waiver per (kind, exam, student) and per (kind, year, student).
- **Trigger `ExamDueWaiver_branch_refs_check`:** the student, exam and year belong to the waiver's branch.
- **Trigger `ExamDueWaiver_kept_check`:** a waiver can only be withdrawn, once. Nothing else about it changes.
- The existing `AdmitCard` table holds the card numbers.

### API

The routes are listed in [API_DOCUMENTATION.md](API_DOCUMENTATION.md#exam-dues-endpoints-admit-cards-and-waivers).

**Error codes:**

- `EXAM_DUES_EXAM_NOT_FOUND`
- `EXAM_DUES_YEAR_NOT_FOUND`
- `EXAM_DUES_STUDENT_NOT_FOUND`
- `EXAM_DUES_NOT_SCHEDULED`
- `EXAM_DUES_NO_ROUTINE`
- `EXAM_DUES_NO_STUDENTS`
- `EXAM_DUES_NOTHING_TO_WAIVE`
- `EXAM_DUES_ALREADY_WAIVED`
- `EXAM_DUES_WAIVER_NOT_FOUND`
- `EXAM_DUES_WAIVER_WITHDRAWN`
- `EXAM_DUES_INVALID`

### Screens

- **Exams → Admit cards** (a new tab on /exams):
  - Choose the exam, and optionally a section.
  - The counts show clear, waived, withheld and issued students.
  - The withheld list has Waive and Withdraw.
  - The student table has a **Card** button on each row, and **Print admit cards** prints the whole list or section.
- **Results** (Tabulation, Merit and Summary tabs): the Fees column, and the "Results withheld for unpaid fees" list with Waive and Withdraw.
- **Annual results:**
  - The Fees column, and the "Report cards held back for unpaid fees" list.
  - When report cards are printed, the page says who was left out.

### Code

- **Backend:**
  - Module `backend/src/modules/exam-dues`, with controller, interface, routes, service and validation files.
  - `withTabulationDues` and `withAnnualDues` add `dues` to the rows. The results and annual-results controllers call them, so those services and their tests are unchanged.
  - The report-card service filters out withheld rows.
  - `billMonth` is shared with the fee reports.
- **Frontend:**
  - `features/exam-dues`: `AdmitCardPanel`, `DuesWaiverList` (used by exams, results and annual results), `admitCardsHtml`, `duesLabel` and `printAdmitCards`. Printing opens the window inside the click, then loads the logo and photos as data URLs.

### Tests

- **Backend (`tests/unit/exam-dues/exam-due.service.test.ts`, 10 tests):**
  - the exam month and the dues up to it;
  - the admit card list order and counts;
  - printing:
    - only clear or waived students;
    - numbers kept on a reprint;
    - a student who pays is added;
    - the audit records who was left out;
  - schedule, routine and choice checks;
  - waivers:
    - only real dues, once;
    - kinds kept separate;
    - withdrawn and given again;
    - annual waivers up to the latest exam month;
  - tabulation and annual rows marked;
  - route wiring.
- **Report cards:** a new test where a withheld student gets no card and is listed. Positions still count the whole class.
- **Frontend (`exam-due.types.test.ts`, 3 tests):**
  - the labels;
  - the Fees column only when needed, on the tabulation and merit sheets;
  - two escaped admit cards with the routine, the day name, the photo or an empty photo box, and the signatures.
- **Real database (2026-11-29),** using the dev exam "1st Tutorial" (SCHEDULED, routine on 2026-11-30, 2 students) and a temporary test that was deleted afterwards:
  - **Dues:** a 100-taka bill due in November held student A back. A 700-taka bill due in 2099 did not count.
  - **First print:** B got `MUGDA-AC-26-000001`, and A was left out.
  - **Refused by the database:**
    - an exam waiver naming a year;
    - a 2-letter reason;
    - a second live waiver;
    - changing a waiver's reason;
    - changing a withdrawn waiver.
  - **Waiver:** after A's admit card was waived, the reprint gave A `MUGDA-AC-26-000002`, and B kept his number. A's result was still withheld, because the admit-card waiver does not cover it.
  - **Withdrawn:** after the waiver was withdrawn, A was withheld again.
  - **Payment:** A paid 100 and was released. When the payment was reversed, A was withheld again.
  - **Clean-up:** the cards, waivers, bills, payment and counters were removed. The audit rows remain, with requestId `tmp-exam-dues`.

### Deferred

- Seat plans (the client says not needed now).
- PDF output (11.5).
- The student and guardian portal, which must apply the same hold.
