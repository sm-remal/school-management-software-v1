# General accounting (Phase 9)

Double-entry books, kept **per branch**. Built in steps:

| Step | Contents | State |
| --- | --- | --- |
| **9a** | Chart of accounts, standard chart, fiscal years, opening balances | **Done 2026-12-02** |
| **9b** | Vouchers (receipt, payment, contra, journal, expense): draft → post → reverse; voucher print | **Done 2026-12-02** |
| **9c** | Reports: ledger, cash book, bank book, trial balance, income and expenditure, receipts and payments, balance sheet | **Done 2026-12-02** |
| 9.5 | Posting fees and salaries to the books automatically | Waits for the client to approve which account each kind of money goes to |

The old system (EximusEdu) kept single-entry income and expense records. The client's accountant should review the chart of accounts before go-live; it can be changed from the page at any time.

## Page

**Accounts → Chart of accounts** (`/accounts`), needs `accounting.read`. Choose the branch, then one of three tabs:

| Tab | What it does |
| --- | --- |
| Chart of accounts | The accounts as a tree. Add, edit, make inactive or active, delete unused ones. An empty branch gets a **Load the standard chart** button |
| Fiscal years | Add, edit, close, reopen, delete unused ones. A new year is suggested after the latest one |
| Opening balances | One row per asset, liability and fund ledger with debit and credit boxes. Shows the totals and the difference |

## Rules

### Chart of accounts

- **Code:** four digits. The first digit gives the **nature**: 1 asset, 2 liability, 3 fund (equity), 4 income, 5 expense. The code is unique within the branch.
- **Groups and ledgers:**
  - A **group** only holds other accounts.
  - A **ledger** takes entries and balances.
  - The tree is at most **three levels** deep.
  - An account sits under a group of the same nature that is active.
- **Ledger types:** the type decides how vouchers (step 9b) treat a ledger. **CASH** and **BANK** ledgers are the ones a payment or receipt goes through.

| Nature | Allowed types | Default |
| --- | --- | --- |
| Asset | Cash, Bank, Receivable, Other | Other |
| Liability | Payable, Other | Other |
| Fund | Other | Other |
| Income | Income | Income |
| Expense | Expense | Expense |

- **Accounts in use:** an account is in use when it has voucher lines, opening balances or a bank account record. Such an account:
  - keeps its nature (the code's first digit) and its ledger type;
  - can still change its name and the rest of its code;
  - cannot be deleted, only made inactive.
- **Groups with accounts under them** also keep the code's first digit.
- **Making a group inactive:** make the accounts under it inactive first. An account cannot be made active again under an inactive group.
- **Deleting:** only an account with no accounts under it and no use.

### Standard chart

31 accounts, loaded only into a branch with **no accounts**. After loading, add the bank ledgers under 1200 (for example 1210 "Sonali Bank, Mugda", type Bank).

| Code | Account | Kind |
| --- | --- | --- |
| 1000 | Assets | Group |
| 1100 | Cash in hand | Ledger, Cash |
| 1200 | Bank accounts | Group |
| 1300 | Fees receivable | Ledger, Receivable |
| 1400 | Salary advances to staff | Ledger, Receivable |
| 1500 | Furniture and equipment | Ledger |
| 2000 | Liabilities | Group |
| 2100 | Salaries payable | Ledger, Payable |
| 2200 | Other payables | Ledger, Payable |
| 2300 | Fees received in advance | Ledger |
| 3000 | Fund | Group |
| 3100 | General fund | Ledger |
| 3200 | Accumulated surplus | Ledger |
| 4000 | Income | Group |
| 4100–4600, 4900 | Tuition fee, Admission fee, Exam fee, Session fee, Late fine, Donations, Other income | Ledgers, Income |
| 5000 | Expenses | Group |
| 5100–5900 | Salaries and allowances, Rent, Utilities, Stationery and printing, Repairs and maintenance, Food and boarding, Transport, Exam expenses, Miscellaneous expenses | Ledgers, Expense |

The list is in `backend/src/modules/accounting/accounting.chart.ts` (`STANDARD_CHART`).

### Fiscal years

- **Length:** at most twelve months. The suggestion is January to December, like the academic year: a year starting on 1 January is named "2026", another start gives "2026-27".
- **Branch:** the years of a branch never overlap, and their names are unique within the branch.
- **Closing:** a **closed** year cannot be edited and takes no opening balances (and, from step 9b, no vouchers) until it is reopened. Closing and reopening are recorded in the audit log.
- **Changing the dates:** refused while vouchers of the year would fall outside the new dates.
- **Deleting:** only a year without vouchers or opening balances.

### Opening balances

- **Which ledgers:** only asset, liability and fund **ledgers**. Income and expense start each year at zero.
- **Amounts:** each row is a debit or a credit, never both, never negative, at most two decimals. A zero row is removed.
- **Saving:** only the changed rows are sent and saved. An inactive ledger can only be cleared.
- **Totals:** the page shows both totals and the difference. A difference is allowed, so balances can be entered over several sittings, and it shows in red. Usually the difference belongs in the general fund (3100).
- **Closed year:** opening balances cannot be changed while the year is closed.
- **Errors:** the server checks every row and returns all problems together (`OPENING_BALANCES_INVALID`, 422).

## API

All routes are under `/api/v1/accounting/branches/:branchId` and check the branch scope of the permission.

| Method and path | Permission | Purpose |
| --- | --- | --- |
| `GET /accounts` | `accounting.read` | The chart in tree order, with `depth`, `childCount`, `usageCount` |
| `POST /accounts` | `accounting.create` | Add an account `{ code, name, parentId, isGroup, accountType }` |
| `POST /accounts/standard` | `accounting.create` | Load the standard chart into an empty branch |
| `PATCH /accounts/:accountId` | `accounting.update` | Change `code`, `name`, `parentId`, `accountType` |
| `POST /accounts/:accountId/status` | `accounting.deactivate` | `{ isActive }` |
| `DELETE /accounts/:accountId` | `accounting.deactivate` | Delete an unused account |
| `GET /fiscal-years` | `accounting.read` | The years, latest first, with `voucherCount` and `openingCount` |
| `POST /fiscal-years` | `accounting.create` | `{ name, startDate, endDate }` |
| `PATCH /fiscal-years/:fiscalYearId` | `accounting.update` | Change `name`, dates, or `isClosed` |
| `DELETE /fiscal-years/:fiscalYearId` | `accounting.deactivate` | Delete an unused year |
| `GET /fiscal-years/:fiscalYearId/opening-balances` | `accounting.read` | Lines, totals and the difference |
| `PUT /fiscal-years/:fiscalYearId/opening-balances` | `accounting.update` | `{ entries: [{ accountId, debit, credit }] }`; returns `saved` and the new balances |

Error codes:

- **Accounts:**
  - `ACCOUNT_NOT_FOUND`, `ACCOUNT_CODE_INVALID`, `ACCOUNT_CODE_EXISTS`;
  - `ACCOUNT_PARENT_NOT_FOUND`, `ACCOUNT_PARENT_NOT_GROUP`, `ACCOUNT_PARENT_INACTIVE`, `ACCOUNT_PARENT_LOOP`;
  - `ACCOUNT_NATURE_MISMATCH`, `ACCOUNT_TYPE_MISMATCH`, `ACCOUNT_TOO_DEEP`;
  - `ACCOUNT_IN_USE`, `ACCOUNT_HAS_CHILDREN`, `ACCOUNT_HAS_ACTIVE_CHILDREN`, `ACCOUNTS_EXIST`.
- **Fiscal years:**
  - `FISCAL_YEAR_NOT_FOUND`, `FISCAL_YEAR_DATE_RANGE_INVALID`, `FISCAL_YEAR_TOO_LONG`, `FISCAL_YEAR_NAME_EXISTS`;
  - `FISCAL_YEAR_OVERLAP`, `FISCAL_YEAR_CLOSED`, `FISCAL_YEAR_HAS_VOUCHERS_OUTSIDE`, `FISCAL_YEAR_IN_USE`.
- **Opening balances:** `OPENING_BALANCES_INVALID`.

## Audit

Module `accounting`. Actions:

| Area | Actions |
| --- | --- |
| Accounts | `ACCOUNT_CREATED`, `ACCOUNT_UPDATED` (also for status changes), `ACCOUNT_DELETED`, `STANDARD_CHART_LOADED` |
| Fiscal years | `FISCAL_YEAR_CREATED`, `FISCAL_YEAR_UPDATED`, `FISCAL_YEAR_CLOSED`, `FISCAL_YEAR_REOPENED`, `FISCAL_YEAR_DELETED` |
| Opening balances | `OPENING_BALANCES_SAVED`, with the changed rows before and after, by account code |

## Database

- The tables `Account`, `FiscalYear`, `OpeningBalance`, `BankAccount`, `Voucher` and `VoucherLine` were in the first schema and were unused until now. A group is `Account.isControlAccount = true`.
- Migration `20261202120000_accounting_checks` adds these checks. Step 9b dropped the last two again, because `integrity_hardening` already had the same rules as `OpeningBalance_entry_check` and `VoucherLine_entry_check`:

| Constraint | Rule |
| --- | --- |
| `Account_code_check` | Four digits starting with 1–5 |
| `Account_group_type_check` | A group has no type |
| `FiscalYear_dates_check` | The start is on or before the end |
| `OpeningBalance_amount_check`, `VoucherLine_amount_check` | Debit or credit, never negative, never both |

### Carry forward to the next year

Added 2026-12-02. In **Fiscal years**, a **closed** year has a **Carry forward** button. The page first shows a preview, then **Confirm** writes it.

- **Target year:** the year that starts the day after this one ends. If it does not exist, it is added with the usual name and dates (for example "2027", 1 January to 31 December).
- **What moves:** the closing balance of every asset, liability and fund ledger (opening balance plus posted and reversed vouchers of the year), on its own side. Ledgers with no balance are left out; inactive ledgers with a balance are kept, so nothing is lost.
- **The year's result:** income less expenditure of the year is added to **3200 Accumulated surplus** (credit for a surplus, debit for a deficit). Another fund ledger can be chosen; without 3200 one must be chosen. Income and expense ledgers start the new year at zero.
- **It stops while:**
  - the year is still open;
  - the year has draft vouchers;
  - the next year is closed;
  - another year is in the way of the next year's dates;
  - there is nothing to carry.
- **The next year's opening balances are replaced as a whole**, so running it again (after reopening, fixing and closing the old year) never adds twice. The preview warns how many will be replaced.
- **A difference** between debit and credit in the old year's opening balances carries forward too, and the preview says so.
- **API:**
  - `GET /accounting/branches/:branchId/fiscal-years/:fiscalYearId/carry-forward?surplusAccountId=` (preview, `accounting.read`);
  - `POST` to the same path with `{ surplusAccountId? }` (`accounting.update`).
- **Errors:** `CARRY_FORWARD_BLOCKED` (409, the reasons in `details`), `CARRY_FORWARD_SURPLUS_ACCOUNT` (not a fund ledger).
- **Audit:** `OPENING_BALANCES_CARRIED_FORWARD` (from, to, number of accounts, totals, surplus and its account, how many opening balances were replaced). Adding the next year also writes `FISCAL_YEAR_CREATED`.

## Vouchers

Step 9b. Page **Accounts → Vouchers** (`/vouchers`), needs `accounting.read`.

### Types

| Type | Number | For | Rule |
| --- | --- | --- | --- |
| Receipt | `RV-2026-0001` | Money comes in | A cash or bank ledger is debited, and none is credited |
| Payment | `PV-…` | Money goes out | A cash or bank ledger is credited, and none is debited |
| Contra | `CV-…` | Cash ↔ bank, bank ↔ bank | Every line is a cash or bank ledger |
| Journal | `JV-…` | Adjustments | No cash or bank ledger |
| Expense | `EV-…` | An expense paid | Every debit is an expense ledger; every credit is a cash or bank ledger |

"Cash or bank ledger" means a ledger of type Cash or Bank in the chart of accounts.

### Rules

- **Lines:**
  - 2 to 100 lines, each an active ledger of the branch;
  - each line is either a debit or a credit above zero, at most two decimals;
  - the debit and credit totals must agree;
  - a line may have a short description.
- **Details:** the date; "paid to" or "received from" (`partyName`); a cheque or transaction number (`reference`); a narration. All but the date are optional.
- **Date:** never in the future (Dhaka day), and inside an **open** fiscal year of the branch, which the voucher then belongs to.
- **Numbers:**
  - format: prefix, fiscal year name, then a serial per branch, type and fiscal year (`NumberSequence` scope `VOUCHER_<TYPE>`);
  - the number is given when the draft is saved;
  - a cancelled draft keeps its number, so no number goes missing.
- **Draft:**
  - can be changed, except its type; the date must stay in the same fiscal year, because the number carries both;
  - can be cancelled with a reason;
  - can be posted.
- **Posting:** the server checks the date, the year and the lines again, because accounts may have changed since the draft was saved. The user who made a draft may post it.
- **Posted:** can no longer change. A mistake is corrected by **reversing**:
  - a reason and a date are given, the date not before the voucher's own;
  - a new voucher of the same type is posted at once with every debit and credit swapped, numbered in the fiscal year of the reversal date;
  - its narration reads "Reversal of PV-2026-0001. Reason: …";
  - the original becomes **Reversed** and keeps the reason;
  - a reversal cannot itself be reversed; enter a new voucher instead.
- **Save and post:** the form can save and post in one go for a user with `accounting.approve`. If posting fails, the draft stays saved and the message says so.
- **Print:** "Print" gives the voucher on the top half of an A4 page, with:
  - the logo, branch, type, number, date, party and cheque number;
  - the lines and totals, and the amount in words;
  - three signatures: Prepared by (with the maker's name), Checked by, Approved by (with the poster's name).

  Anything not posted prints with a large "Draft", "Cancelled" or "Reversed" mark.
- **List:**
  - filter by date range, type and status;
  - search over number, party, narration and cheque number;
  - 50 per page, latest first.

### API

All under `/api/v1/vouchers/branches/:branchId`:

| Method and path | Permission | Purpose |
| --- | --- | --- |
| `GET /` | `accounting.read` | List with `from`, `to`, `type`, `status`, `search`, `page`, `pageSize` (at most 100) |
| `POST /` | `accounting.create` | Save a draft `{ type, date, partyName, reference, narration, lines: [{ accountId, description, debit, credit }] }` |
| `GET /:voucherId` | `accounting.read` | The voucher with lines, who made, posted or cancelled it, and reversal links |
| `PATCH /:voucherId` | `accounting.create` | Change a draft (same body without `type`) |
| `POST /:voucherId/cancel` | `accounting.create` | `{ reason }` |
| `POST /:voucherId/post` | `accounting.approve` | Post a draft |
| `POST /:voucherId/reverse` | `accounting.approve` | `{ reason, date }`; returns the reversed voucher and the reversal |

Error codes:

- `VOUCHER_NOT_FOUND`;
- `VOUCHER_INVALID` (422, every problem listed in `details`);
- `VOUCHER_FUTURE_DATE`, `VOUCHER_NO_FISCAL_YEAR`, `FISCAL_YEAR_CLOSED`, `VOUCHER_FISCAL_YEAR_CHANGE`;
- `VOUCHER_NOT_DRAFT`, `VOUCHER_NOT_POSTED`, `VOUCHER_IS_REVERSAL`, `VOUCHER_REVERSAL_DATE`.

Audit (module `accounting`, entity `Voucher`):

- `VOUCHER_CREATED`, `VOUCHER_UPDATED`, `VOUCHER_CANCELLED`, `VOUCHER_POSTED`;
- `VOUCHER_REVERSED` on the original, and `VOUCHER_REVERSAL_POSTED` on the new voucher.

Each record carries the number, type, date, status, total, party, reference, narration and lines by account code.

### Database (migration `20261202140000_vouchers`)

**New:**
- `VoucherType` gained `EXPENSE`.
- `Voucher` gained `partyName`, `reference`, `cancelledAt`, `cancelledById`, `reason` and `createdAt`.

**Checks and triggers:**

| Name | Rule |
| --- | --- |
| `Voucher_workflow_check` | Posted and reversed vouchers have a posting time; a cancelled draft has its time and reason; a reversed voucher has its reason |
| `Voucher_guard` (trigger) | A draft may change or be deleted. Posting needs at least two lines whose debit and credit sums agree with each other and with the voucher's totals. A posted voucher may only become Reversed, with its reason. Cancelled and reversed vouchers never change. Deleting is refused for anything but a draft |
| `VoucherLine_guard` (trigger) | Lines are added, changed or removed only while their voucher is a draft |

**Older rules that still apply:** `Voucher_totals_check` (posted totals equal and above zero), `VoucherLine_entry_check`, and the branch triggers (accounts and fiscal year of the voucher's branch).

**Clean-up in temporary tests:**
1. Inside one transaction, disable `Voucher_guard` and `VoucherLine_guard`.
2. Delete the test vouchers.
3. Enable the triggers again.
4. Delete the test's `VOUCHER_*` number sequences.

## Reports

Step 9c. Page **Accounts → Reports** (`/accounting-reports`), needs `accounting.read` for the branch. No migration and no new permission.

### What counts

- **Vouchers:** only **posted** vouchers, plus **reversed** ones together with their reversals; the two cancel out. Drafts and cancelled vouchers never count.
- **One fiscal year:** a report stays inside one fiscal year: the one holding the start date (or the "as on" date). An end date after that year ends is refused.
- **Balances:** an account's balance at a date is its opening balance for the year plus every counted line from the year's start to that date. "Dr" or "Cr" says which side.
- **Default range:** the page starts each range on the first day of the fiscal year that holds today, and ends it today.

### The seven reports

| Report | Asks for | Shows |
| --- | --- | --- |
| Ledger | A ledger, from, to | Opening balance; each entry with date, voucher number, the account on the other side with the line's description (or the party or narration), debit, credit and running balance; totals; closing balance |
| Cash book | From, to, and one cash ledger or all | The same for cash ledgers, with Receipt and Payment columns; one table per ledger |
| Bank book | From, to, and one bank ledger or all | As the cash book, plus the cheque or transaction number |
| Trial balance | As on | Each ledger's balance as debit or credit, in chart order, with group subtotals (in capitals) and the totals. The summary says whether debit and credit agree |
| Income and expenditure | From, to | Income per income ledger and expenditure per expense ledger in the range, with the surplus or deficit |
| Receipts and payments | From, to | Opening cash and bank; money received and paid through cash and bank, by the account on the other side; closing cash and bank. Moves between cash and bank (contra) and journal vouchers are left out |
| Balance sheet | As on | Assets against liabilities, fund and this year's surplus (income less expenditure from the year's start), with the totals. The summary says whether they agree |

**Notes:**
- Ledgers with no balance are left out of the trial balance and the balance sheet.
- The two sides of a trial balance or balance sheet differ only when the opening balances do.
- **Output:** each report shows on the page and can be saved as CSV (Excel) or printed on A4 landscape. The printout has three signatures: Prepared by, Accountant, Head of institution.

### API

All `GET`, under `/api/v1/accounting-reports/branches/:branchId`. Dates are `YYYY-MM-DD`.

| Path | Query |
| --- | --- |
| `/ledger` | `accountId`, `from`, `to` |
| `/cash-book`, `/bank-book` | `from`, `to`, optional `accountId` |
| `/trial-balance`, `/balance-sheet` | `date` |
| `/income-expenditure`, `/receipts-payments` | `from`, `to` |

Each returns `{ heading, summary, tables, fileName, signatures }`, like the payroll reports.

Error codes: `REPORT_BRANCH_NOT_FOUND`, `REPORT_NO_FISCAL_YEAR`, `REPORT_RANGE_ACROSS_YEARS`, `REPORT_ACCOUNT_NOT_FOUND` (also for a group, or for a ledger that is not cash or bank in a book), `REPORT_NO_BOOK` (the branch has no cash or bank ledger).

### Not yet

- Reports across branches.

## Permissions

Added 2026-12-02:

- `accounting.read`, `accounting.create`, `accounting.update`, `accounting.deactivate` (step 9a);
- `accounting.approve` (step 9b): post and reverse vouchers.

They are in `bootstrap.json` and `bootstrap.example.json` for `SYSTEM_ADMIN`. They were added to the development database with one-off scripts, not a seed.
