# Payroll

Phase 10 of the roadmap ([REPOSITORY_AUDIT.md](REPOSITORY_AUDIT.md)). It follows the client's payroll decisions of 2026-11-25 ([CLIENT_DECISIONS_2026-11-25.md](CLIENT_DECISIONS_2026-11-25.md), decisions 19–22):

- **19. Salary structure:** salaries are built from components per post or employee, and changes carry a date.
- **20. Deductions:**
  - An absence outside approved leave deducts basic salary ÷ 30.
  - 3 late days count as 1 absence.
  - Advances are deducted in instalments.
- **21. Bank file:** deferred.
- **22. Approval:** the branch admin prepares the payroll and Head Office approves it. After that it is locked.

The work is split into steps, agreed with the user on 2026-11-29:

| Step | Work | State |
| --- | --- | --- |
| 1 | Salary components and pay scales | Done (2026-11-29) |
| 2 | Giving employees a pay scale, from a date, with optional per-employee amounts | Done (2026-11-29) |
| 3 | Advances and instalments | Done (2026-11-29) |
| 4 | Monthly payroll calculation (attendance, late days, leave, advances) | Done (2026-11-30) |
| 5 | Branch admin submits, Head Office approves, then locked | Done (2026-11-30) |
| 6 | Payslips and salary payment records | Done (2026-11-30) |
| 7 | Payroll reports | Done (2026-11-30) |

## Step 1: salary components and pay scales

### Rules

- **One setup for every branch.** Components and pay scales are organization-wide (`branchId` NULL), like fee heads. Head Office approves the payroll, so one setup is used everywhere.
- **Salary components.** For example basic salary, house rent, medical and provident fund. Each component has:
  - a **code** of 2–20 capital letters, digits or underscores, which cannot change later;
  - a name;
  - an order on the list;
  - a status (active or inactive);
  - a **kind:** an **addition** is part of the salary, and a **deduction** is taken from it. A deduction can be marked as the provident fund (PF). PF cannot be an addition.
  - a **value type:** a **fixed amount in taka**, or a **percent of the basic salary**. A percent is turned into taka and **rounded to whole taka**.
- **Basic salary.** The migration makes the component `BASIC` ("Basic salary").
  - It is always an organization-wide, active, fixed addition. It cannot be deleted or made inactive (`SALARY_BASIC_LOCKED`). Only its name and order can change.
  - Percent components are a share of it, and the absence deduction (step 4) is basic ÷ 30.
- **Pay scales.** A pay scale is the salary of a post, for example "Assistant teacher", "Hafez teacher" or "Office assistant".
  - It has a name (unique, ignoring case and extra spaces) and an optional description.
  - It is **not** tied to a designation. Step 2 gives each employee a pay scale, and allows per-employee amounts (decision 19: "per post or employee").
- **Values from a date.** Values work like fee rates:
  - A pay scale has a value for each component **from a date**. It applies until the next value of the same scale and component.
  - A new value from a later date does not change the old one, which stays as history.
  - Saving the same value that is already in effect changes nothing.
  - To stop a component, set it to 0 from a date.
  - A wrong value can be deleted from the history.
  - Taka: 0 to 10,00,000, with up to 2 decimals. Percent: 0 to 100.
- **Inactive:**
  - An inactive component cannot get new values, and it is not counted. Its old values still show.
  - An inactive pay scale cannot get new values.
- **Changing a component's kind** (addition or deduction, taka or percent) is refused once a pay scale has values for it (`SALARY_COMPONENT_IN_USE`), because the values would change meaning.
- **Deleting:**
  - A component can be deleted only if no pay scale value or payroll line uses it.
  - A pay scale can be deleted only if no employee has it (`SALARY_PAY_SCALE_IN_USE`). Its own values are deleted with it and kept in the audit record.
  - Otherwise make it inactive.
- **The salary on a date** (pure helper `salaryOn`, used again in step 4):
  - Additions are added up into the gross salary.
  - Deductions are added up.
  - The net salary is gross minus deductions.
  - Absence, late days and advances are not part of the pay scale; they come in step 4.
- **Permissions:** the new module `payroll`, with these permissions:
  - `payroll.read` to see components and pay scales;
  - `payroll.create` to add them;
  - `payroll.update` to change them and set values;
  - `payroll.deactivate` to delete unused ones and values.

  Changing anything needs **access to all branches** (`GLOBAL_BRANCH_SCOPE_REQUIRED`). Salary data is private, so `employees.read` does not show it.
- **Audit (module `payroll`, no branch):**
  - `SALARY_COMPONENT_CREATED`, `SALARY_COMPONENT_UPDATED` and `SALARY_COMPONENT_DELETED`, with the component before and after;
  - `SALARY_PAY_SCALE_CREATED`, `SALARY_PAY_SCALE_UPDATED` and `SALARY_PAY_SCALE_DELETED` (with the deleted values);
  - `SALARY_VALUES_SET`, with the pay scale, the date and each change (component, value type, old value, new value);
  - `SALARY_VALUE_DELETED`.

### Database

Migration `20261129160000_salary_setup`. The tables already existed and had no rows.

- **New enum `SalaryCalculation`:** `FIXED`, `PERCENT_OF_BASIC`.
- **`SalaryComponent`:**
  - `branchId` is optional (NULL = organization-wide).
  - It adds `calculation`, `displayOrder`, `createdAt` and `updatedAt`.
  - Checks:
    - the code format;
    - the name length;
    - the order is 0–999;
    - PF is a deduction;
    - `BASIC` is an organization-wide, active, fixed addition.
  - Partial unique index `SalaryComponent_global_code_key` on the code of organization-wide rows.
  - Trigger `SalaryComponent_guard`:
    - The kind, value type, code and branch cannot change once a pay scale has values for the component.
    - `BASIC` cannot be deleted.
  - The migration adds the `BASIC` row.
- **`SalaryStructure` (pay scale):**
  - `branchId` is optional.
  - `isActive`, `effectiveFrom` and `effectiveTo` are replaced by `status`, `description`, `createdAt` and `updatedAt`. Dates now live on the values.
  - Checks:
    - the name length;
    - the description is at most 500 characters.
  - Partial unique index `SalaryStructure_global_name_key` on the trimmed, lower-case name of organization-wide rows.
- **`SalaryStructureItem` (a pay scale value):**
  - `amount` and the open `calculationRule` (Json) are replaced by `value`, `effectiveFrom`, `createdById`, `createdAt` and `updatedAt`.
  - Unique on (pay scale, component, date).
  - Check: the value is 0 to 1,000,000.
  - Trigger `SalaryStructureItem_fits_check`:
    - the pay scale and the component must be organization-wide;
    - a percent of basic is at most 100.
- **Branch links:** the branch links of components and pay scales are `Restrict`. Removing a branch never turns a branch's setup into an organization-wide one.

### API

The routes are under `/api/v1/salary-setup`.

| Method | Path | Permission | Body or query |
| --- | --- | --- | --- |
| GET | `/components` | `payroll.read` | Basic first, then additions, then deductions, each by order |
| POST | `/components` | `payroll.create` | `{ code, name, isAddition, isProvidentFund?, calculation?, displayOrder? }` |
| PATCH | `/components/:componentId` | `payroll.update` | Any of `{ name, isAddition, isProvidentFund, calculation, displayOrder, status }` |
| DELETE | `/components/:componentId` | `payroll.deactivate` | |
| GET | `/pay-scales` | `payroll.read` | By name, with the number of values and employees |
| POST | `/pay-scales` | `payroll.create` | `{ name, description? }` |
| GET | `/pay-scales/:structureId` | `payroll.read` | `?date=` (today in Dhaka by default). The lines on that date, the totals and the history |
| PATCH | `/pay-scales/:structureId` | `payroll.update` | Any of `{ name, description, status }` |
| DELETE | `/pay-scales/:structureId` | `payroll.deactivate` | |
| PUT | `/pay-scales/:structureId/values` | `payroll.update` | `{ effectiveFrom, values: [{ componentId, value }] }`. Returns `saved`, `skipped` and the pay scale on that date |
| DELETE | `/values/:valueId` | `payroll.deactivate` | |

All changing routes also need access to all branches.

The pay scale detail is `{ payScale, date, lines, totals, history }`:

- Each line is `{ component, cell, amount }`. `cell` is the value in effect (`{ valueId, value, effectiveFrom }`) or `null`, and `amount` is in taka.
- `totals` is `{ basic, additions, deductions, net }`.

**Error codes:**

- `SALARY_COMPONENT_NOT_FOUND` (404)
- `SALARY_COMPONENT_CODE_TAKEN` (409)
- `SALARY_COMPONENT_INVALID` (422): PF as an addition.
- `SALARY_COMPONENT_IN_USE` (409)
- `SALARY_BASIC_LOCKED` (409)
- `SALARY_PAY_SCALE_NOT_FOUND` (404)
- `SALARY_PAY_SCALE_NAME_TAKEN` (409)
- `SALARY_PAY_SCALE_IN_USE` (409)
- `SALARY_PAY_SCALE_INACTIVE` (409)
- `SALARY_VALUES_INVALID` (422): the details list each problem (unknown or inactive component, given twice, percent over 100).
- `SALARY_VALUE_NOT_FOUND` (404)

### Screen

The page is **Administration → Salary setup** (`/salary-setup`). It needs `payroll.read`.

- **Pay scales tab:**
  - The list shows each pay scale with its status and the number of values and employees.
  - Buttons: add, rename, make active or inactive, and delete (only when no employee has it).
  - **Open** shows the pay scale:
    - a date, "Values in effect on / save from";
    - one row per component: kind, a box for the value (taka or %), and the taka amount on that date;
    - gross, deductions and net at the bottom;
    - **Save changes from** the date, and **Undo changes**;
    - the history, where a wrong value can be deleted.
- **Components tab:**
  - The list shows code, name, kind (for example "Deduction · % of basic · PF"), status and the number of values.
  - Buttons: add, edit, make active or inactive, and delete (only when unused).
  - The kind and value type are locked for `BASIC`, and for a component that already has values.

### Tests

- **Backend (`tests/unit/salary-setup/salary-setup.service.test.ts`, 8 tests):**
  - the value in effect on a date, and rounding a percent of basic;
  - the order (basic, additions, deductions) and the totals, with an inactive component not counted;
  - creating, changing and deleting components, with a duplicate code and PF as an addition refused;
  - `BASIC` locked, and a used component's kind locked;
  - creating, renaming and deleting pay scales, with a duplicate name and a scale in use refused;
  - setting values from a date, skipping unchanged ones, the history, and the problems list;
  - deleting a wrong value;
  - route wiring.
- **Frontend (`salary-setup.types.test.ts`, 3 tests):** the labels, the changed boxes, and refusing a cleared value, a bad number and a percent over 100.
- **Real database (2026-11-29),** using temporary tests that were deleted afterwards:
  - The `payroll.*` permissions were added and granted to System Admin with a small script, not `db:seed`.
  - The migration's `BASIC` row was there.
  - A 50% house rent and a 10% PF on a basic of 12,345 gave gross 18,518, deductions 1,235 and net 17,283.
  - A raise from 2027-07-01 applied only from that date.
  - The database refused:
    - a percent of 120;
    - changing the kind of a component with values;
    - making `BASIC` inactive;
    - deleting `BASIC`;
    - PF as an addition;
    - a second pay scale with the same name.
  - The test data was deleted. Only `BASIC` is left, and the audit rows remain, with requestId `tmp-salary`.

### Not done yet

- The employer's PF share, if the client wants it.
- Per-branch components or pay scales. The tables allow a branch, but the screen and API use organization-wide ones only.

## Step 2: employee salaries

### Rules

- **Per branch.** Employees belong to a branch. Seeing salaries needs `payroll.read` for that branch, and changing them needs `payroll.update` for that branch, so a branch admin can be given their own branch (decision 22). There is no new permission.
- **An assignment** gives an employee a pay scale **from a date**.
  - It applies until the employee's next assignment. There is no end date; the next one ends it. Earlier ones stay as history.
  - Giving a salary on the same date again **replaces** that one, with its own values. The audit keeps what it was.
  - A pay scale is always needed. For a salary that is entirely the employee's own, make a pay scale such as "Special" and give own values over it.
  - An optional note (up to 300 characters), for example "Annual increment 2027".
- **Own values.** Any component can have the employee's own value (taka or percent), which replaces the pay scale's value for that component. A component the pay scale does not have can be added too.
- **The salary on a date** (pure helper `employeeSalaryOn`, used again in step 4):
  - It takes the pay scale's values on that date, and puts the employee's own values over them.
  - Percent components use the employee's own basic when one is given.
  - A later raise in the pay scale reaches the employee, except for components with an own value.
- **Checks:**
  - The employee must be in the branch (`SALARY_EMPLOYEE_NOT_FOUND`) and active (`SALARY_EMPLOYEE_INACTIVE`).
  - The date cannot be before the joining date (`SALARY_BEFORE_JOINING`).
  - The pay scale must be active (`SALARY_PAY_SCALE_INACTIVE`).
  - Own values: an active component, given once, and a percent of at most 100 (`SALARY_VALUES_INVALID`, with the list).
- **Many at once.** Several employees can be given one pay scale from one date, without own values.
  - Nobody is changed if one of them cannot take it (`SALARY_ASSIGN_INVALID`, with the names). An employee who already has a salary on that date must be changed on their own page.
  - It is saved in one statement.
- **Deleting.** A wrong assignment can be deleted. Step 4 will refuse it for a month that already has a payroll.
- **Pay scales.** A pay scale that any employee has cannot be deleted (step 1), and a component with an employee's own value keeps its kind.
- **Privacy.** Salaries show only to users with `payroll.read`. The Employees page does not show them.
- **Audit (module `payroll`, with the branch):**
  - `SALARY_ASSIGNED`: the employee number, pay scale, date, note and own values, and what an assignment on the same date was before. Giving many at once is one record (`bulk: true`) with every employee number.
  - `SALARY_ASSIGNMENT_DELETED`.

### Database

Migration `20261129180000_salary_assignments`. The table had no rows.

- **`SalaryAssignment`:**
  - `effectiveTo` is dropped.
  - It adds `note`, `createdById`, `createdAt` and `updatedAt`.
  - Unique on (employee, date).
  - Check: the note is at most 300 characters.
  - Trigger `SalaryAssignment_fits_check`:
    - the pay scale must be organization-wide;
    - the date cannot be before the employee's joining date.
- **New `SalaryAssignmentItem`** (an own value): the assignment, the component and `value`.
  - Unique on (assignment, component). Deleting the assignment deletes them.
  - Check: the value is 0 to 1,000,000.
  - Trigger `SalaryAssignmentItem_fits_check`:
    - the component must be organization-wide;
    - a percent is at most 100.
- **Function `guard_salary_component`** (step 1) is replaced, so a component with an employee's own value also keeps its kind.

### API

The routes are under `/api/v1/salary-assignments/branches/:branchId`. Every route needs access to the branch.

| Method | Path | Permission | Body or query |
| --- | --- | --- | --- |
| GET | `/` | `payroll.read` | `?date=`. Active employees (and inactive ones with a salary) with the salary in effect, the next change, a summary and the pay scales |
| GET | `/employees/:employeeId` | `payroll.read` | `?date=`. The salary on that date, its lines, the history, the pay scales and components |
| POST | `/employees/:employeeId/preview` | `payroll.read` | Same body as below. The lines and totals on that date, nothing saved |
| POST | `/employees/:employeeId` | `payroll.update` | `{ structureId, effectiveFrom, note?, values?: [{ componentId, value }] }`. Returns the employee's salary on that date |
| POST | `/bulk` | `payroll.update` | `{ employeeIds, structureId, effectiveFrom, note? }`. Returns `saved` and the overview |
| DELETE | `/assignments/:assignmentId` | `payroll.update` | |

Each salary line now has `ownValue` (null on a pay scale's own page).

**Error codes:** `SALARY_EMPLOYEE_NOT_FOUND` (404), `SALARY_EMPLOYEE_INACTIVE` (409), `SALARY_BEFORE_JOINING` (422), `SALARY_PAY_SCALE_NOT_FOUND` (404), `SALARY_PAY_SCALE_INACTIVE` (409), `SALARY_VALUES_INVALID` (422), `SALARY_ASSIGN_INVALID` (422), `SALARY_ASSIGNMENT_NOT_FOUND` (404).

### Screen

The page is **Administration → Employee salaries** (`/employee-salaries`). It needs `payroll.read`.

- **Choices:** the branch, the date ("Salary on"), a filter (everyone, no salary yet, with a salary) and a search by number, name or post.
- **Summary:** how many employees have a salary or not, and the total net on that date.
- **Table:** each employee with post, pay scale (from which date, how many own values, and a coming change), gross and net.
- **Many at once:** tick employees (or all shown), then choose a pay scale, the date and a note.
- **Open (one employee):**
  - the salary on the date, line by line: pay scale value, own value and taka;
  - **Give a pay scale:** pay scale, from date, note, own values (empty boxes use the pay scale), **Preview** and **Save**;
  - the history, where a wrong one can be deleted.

### Tests

- **Backend (`tests/unit/salary-assignments/salary-assignment.service.test.ts`, 7 tests):**
  - the assignment in effect, own values over the pay scale, percents following the own basic, and a pay scale raise reaching only components without an own value;
  - the overview (inactive employees without a salary and other branches left out, the next change, the summary);
  - preview, assign with own values, and replacing the same date with the audit before;
  - every refusal, with nothing saved;
  - many at once: refused as a whole, an inactive pay scale, and then saved in one statement with one audit record;
  - deleting only within the branch;
  - route wiring.
- **Frontend (`employee-salary.types.test.ts`, 2 tests):** the filter and search, and reading the own-value boxes.
- **Real database (2026-11-29),** using a temporary test that was deleted afterwards, with temporary components and a pay scale and the dev branch's one active employee, from 2099:
  - A preview with an own basic of 12,500 and a special allowance of 300 over a 10,000 + 40% pay scale gave 17,800.
  - Replacing the same date without own values gave 14,000, with one history row.
  - The database refused:
    - a 150% own value;
    - changing the kind of a component that has an own value;
    - a salary before the joining date.
  - Many at once worked, and doing it again on the same date was refused.
  - Deleting the pay scale was refused while assigned.
  - Clean-up: no assignments, own values or pay scales are left, only `BASIC`. The audit rows remain, with requestId `tmp-salary-2`.

### Not done yet (step 2)

- Refusing to delete or change a salary for a month that has a payroll (step 4).
- Moving an employee between branches.

## Step 3: salary advances

### Rules

- **Per branch,** like employee salaries: `payroll.read` to see and `payroll.update` to change, for the employee's branch.
  - There is no separate approval. Head Office approves the monthly payroll (step 5), where the deductions show.
  - No new permission.
- **Giving an advance:**
  - the employee, the amount (1 to 10,00,000 taka) and the date given;
  - how it was paid (cash, bank and so on), with an optional reference of up to 100 characters;
  - a reason of 3–500 characters;
  - the **number of monthly instalments** (1–36);
  - the **first instalment month**: the month after the date by default, and not before the month it is given.
- **Instalments:**
  - The amounts are equal and in whole taka; the last one takes what is left. For example, 10,000.50 in 3 instalments is 3,333, 3,333 and 3,334.50.
  - An amount too small for that many instalments is refused.
  - The preview shows every instalment.
- **Checks:**
  - The employee must be in the branch and active, and the date cannot be before joining.
  - The employee must have a salary on that date (`SALARY_ADVANCE_NO_SALARY`, step 2).
  - **No instalment may be more than the net salary** on that date (`SALARY_ADVANCE_TOO_HIGH`), so the salary never goes below zero. Above half of the net salary, the screen warns but allows it.
  - **One running advance per employee** (`SALARY_ADVANCE_OPEN_EXISTS`).
- **Number:** `ADV-2027-0001`, per branch and per year of the date given (number sequence `SALARY_ADVANCE`).
- **Postponing:** a pending instalment can be postponed with a reason, for example in the Eid month. It and every later instalment move one month later.
- **Paying back at once:**
  - The employee pays everything still pending (cash, bank and so on).
  - Those instalments become REPAID and the advance is CLOSED.
  - There is no partial repayment.
- **Cancelling:** a wrong entry can be cancelled with a reason, while nothing has been deducted or paid back (`SALARY_ADVANCE_RECOVERED`).
- **States:**
  - Advance: ACTIVE (running), CLOSED (paid back), CANCELLED.
  - Instalment: PENDING, DEDUCTED (taken by the payroll, step 4), REPAID.
  - A deducted or repaid instalment cannot change.
- **Step 4** will deduct the PENDING instalments of the payroll month from running advances and mark them DEDUCTED. An advance whose instalments are all deducted then becomes CLOSED.
- **Audit (module `payroll`, with the branch, entity `SalaryAdvance`):**
  - `SALARY_ADVANCE_GIVEN`: the number, employee, amount, date, method, reason and instalments;
  - `SALARY_ADVANCE_RESCHEDULED`: the months before and after, and the reason;
  - `SALARY_ADVANCE_REPAID`: the date, amount, method, reference, note and months;
  - `SALARY_ADVANCE_CANCELLED`: the reason.

### Database

Migration `20261129200000_salary_advances`:

- **New enums:**
  - `SalaryAdvanceStatus`: `ACTIVE`, `CLOSED`, `CANCELLED`;
  - `SalaryAdvanceInstalmentStatus`: `PENDING`, `DEDUCTED`, `REPAID`.
- **`SalaryAdvance`:**
  - Fields:
    - the branch, employee, number, amount, date given, method, reference, reason and status;
    - the repayment: date, amount, method, reference, who and when;
    - the cancellation: reason, who and when;
    - who gave it and when.
  - Unique on (branch, number).
  - Partial unique index `SalaryAdvance_one_active_per_employee_key`: one ACTIVE advance per employee.
  - Checks:
    - The amount is above 0 and at most 1,000,000.
    - The reason is 3–500 characters.
    - References are at most 100 characters.
    - A repayment is either complete or absent, and only on a CLOSED advance.
    - The status is CANCELLED exactly when the advance has a cancel time, and then the reason is 3–500 characters.
  - Trigger `SalaryAdvance_fits_check`: the employee is in the advance's branch.
- **`SalaryAdvanceInstalment`:**
  - Fields: the advance, the number (1–36), `month` (the first day of the month), the amount and the status.
  - Unique on (advance, number) and on (advance, month).
  - Checks: the amount is above 0, and the month is on the 1st.
  - Constraint triggers `SalaryAdvance_total_check` and `SalaryAdvanceInstalment_total_check`, checked at commit: the instalments add up to the advance.
  - Trigger `SalaryAdvanceInstalment_guard`: a DEDUCTED or REPAID instalment keeps its month and amount, and is never deleted.

### API

The routes are under `/api/v1/salary-advances/branches/:branchId`. Every route needs access to the branch.

| Method | Path | Permission | Body or query |
| --- | --- | --- | --- |
| GET | `/` | `payroll.read` | Query `status` (`ACTIVE`, `CLOSED` or `CANCELLED`) and `search`. Newest first, with recovered, left and the next instalment |
| POST | `/preview` | `payroll.read` | Same body as below. The instalments, the net salary and the largest instalment's share, nothing saved |
| POST | `/` | `payroll.update` | `{ employeeId, amount, givenOn, method, reference?, reason, instalmentCount, firstMonth: "YYYY-MM" }` |
| GET | `/:advanceId` | `payroll.read` | The advance with its instalments, repayment and cancellation |
| POST | `/:advanceId/postpone` | `payroll.update` | `{ month: "YYYY-MM", reason }` |
| POST | `/:advanceId/repay` | `payroll.update` | `{ repaidOn, method, reference?, note? }` |
| POST | `/:advanceId/cancel` | `payroll.update` | `{ reason }` |

**Error codes:**

- `SALARY_EMPLOYEE_NOT_FOUND` (404)
- `SALARY_EMPLOYEE_INACTIVE` (409)
- `SALARY_BEFORE_JOINING` (422)
- `SALARY_ADVANCE_INVALID` (422)
- `SALARY_ADVANCE_NO_SALARY` (409)
- `SALARY_ADVANCE_TOO_HIGH` (422)
- `SALARY_ADVANCE_OPEN_EXISTS` (409)
- `SALARY_ADVANCE_NOT_FOUND` (404)
- `SALARY_ADVANCE_NOT_ACTIVE` (409)
- `SALARY_ADVANCE_RECOVERED` (409)
- `SALARY_ADVANCE_CHANGED` (409)

### Screen

The page is **Payroll → Advances** (`/salary-advances`). It needs `payroll.read`.

- **Choices:**
  - the branch;
  - what to show: running (the default), paid back, cancelled or all;
  - a search by advance number, employee number or name.

  The line above the table shows how much is still to recover.
- **Table:** number and date, employee, amount, recovered, left, next instalment and state.
- **Give an advance:**
  - The fields are the employee, amount, date, how paid, reference, number of instalments, first month and reason.
  - Each employee shows with their net salary. An employee without a salary cannot be chosen.
  - **Preview** shows every instalment and the share of the net salary, with a warning above half.
- **Open (one advance):**
  - the details and the instalments;
  - **Postpone** on each pending instalment;
  - **Paid back at once**;
  - **Cancel advance**, while nothing is recovered.

  Each action opens its own form.

### Tests

- **Backend (`tests/unit/salary-advances/salary-advance.service.test.ts`, 7 tests):**
  - splitting into whole-taka instalments, and an amount too small;
  - preview and give, with the number, trimming and the audit;
  - every refusal:
    - another branch;
    - an inactive employee;
    - a date before joining;
    - a first month that is too early;
    - an amount too small;
    - no salary;
    - an instalment above the net salary;
    - a second running advance;
  - postponing: a deducted month stays and the later ones move; a deducted month and another branch are refused;
  - paying back the rest, after which a new advance is allowed;
  - cancelling, refused once something was recovered; the list, the filter and the search;
  - route wiring.
- **Frontend (`salary-advance.types.test.ts`, 2 tests):** the month labels, the month after a date, the warning level and the form checks.
- **Real database (2026-11-29).** The setup: a temporary pay scale (basic 20,000), given from 2099 to the dev branch's active employee, and a temporary test that was deleted afterwards. Results:
  - The preview of 10,000.50 in 3 gave 3,333 + 3,333 + 3,334.50, which is 16.7% of the net salary. An instalment above the net salary was refused.
  - `ADV-2099-0001` was given, and a second one for the same employee was refused.
  - The database refused:
    - a second ACTIVE advance;
    - instalments that do not add up;
    - a month not on the 1st;
    - changing a DEDUCTED instalment.
  - Cancelling after a deduction was refused.
  - Postponing April moved the April and May instalments to May and June.
  - Paying back the rest (6,667.50) closed the advance.
  - `ADV-2099-0002` was given and then cancelled.
  - Clean-up: no advances, instalments, assignments, pay scales or 2099 number sequence are left. The audit rows remain, with requestId `tmp-salary-3`.

### Not done yet (step 3)

- Deducting instalments in the monthly payroll (step 4).
- An accounting voucher for the money given and paid back. The accounting module is not built.
- Printing an advance receipt.

## Step 4: monthly payroll

The defaults were agreed with the user on 2026-11-30.

### Rules

- **Who and when:**
  - `payroll.update` for the branch calculates a month; `payroll.read` sees it.
  - Only a month that **has ended** can be calculated (`PAYROLL_MONTH_NOT_ENDED`), so its attendance is complete.
  - There is one payroll per branch and month.
- **Who is paid:**
  - Employees of the branch who were employed on at least one day of the month (joining and leaving dates), and who are active or left during or after the month.
  - Employees with no salary in the month (step 2) are left out and listed, so they can be given a pay scale and the month recalculated.
- **Pay by days:**
  - The salary is worked out for every employed day.
  - Each run of days with the same salary pays salary × days ÷ days in the month.
  - This covers joining or leaving mid-month, and a salary or pay scale value that changes mid-month.
  - A full month on one salary pays the full salary.
  - Days without a salary are not paid, with a warning.
- **Absence (decision 20):**
  - Each absence deducts **the month's full basic ÷ 30**: the basic before paying by days, from the last salary of the month.
  - Absences are working days marked Absent, plus working days of **approved unpaid leave**. A day that is both counts once (`absentOnUnpaidLeave` from staff attendance).
  - Paid leave, Fridays and holidays are not absences.
- **Late days:** every **3 late days count as 1 absence**. The rest (1 or 2) are dropped and do not carry over.
- **No attendance:** working days with no attendance and no approved leave are **not deducted**; they count as present. The employee gets a warning so the attendance can be fixed and the month recalculated. An employee with no attendance at all for the month also gets a warning.
- **Advances (step 3):**
  - The month's PENDING instalments of running advances are deducted.
  - They are marked DEDUCTED on **approval** (step 5), not here, so recalculating loses nothing.
- **Order and limits:**
  - Salary component deductions (PF and so on) come first, then the absence, then advance instalments.
  - The net never goes below 0:
    - a component deduction or the absence is cut, with a warning;
    - an instalment is deducted whole or not at all; one that does not fit stays pending, with a warning.
  - Every amount is whole taka. An instalment keeps its own amount.
- **Saved as a snapshot:**
  - Each employee gets a `PayrollItem` with the basic paid, gross, deductions and net.
  - Its lines (`PayrollItemComponent`) are each component, the absence ("Absence (3 days)") and each advance instalment.
  - `calculationSnapshot` keeps what it was worked out from:
    - the employed days;
    - the runs of days with their pay scale and amounts;
    - the attendance counts;
    - the absence working;
    - the advances, and whether each was deducted;
    - the warnings.

  Later changes to pay scales do not change a calculated payroll.
- **States:**
  - The first calculation makes the run **CALCULATED**.
  - Until approval (step 5) it can be **recalculated** (every employee anew) or **deleted** (`PAYROLL_RUN_LOCKED` after that).
- **Audit (module `payroll`, with the branch, entity `PayrollRun`):**
  - `PAYROLL_CALCULATED`: the month, employees, gross, deductions, net, the warning count and who was left out without a salary;
  - `PAYROLL_RECALCULATED`: the same, with the totals before;
  - `PAYROLL_DELETED`.

### Database

Migration `20261130100000_payroll_runs`. The payroll tables had no rows.

- **New enum `PayrollLineType`:** `COMPONENT`, `ABSENCE`, `ADVANCE`.
- **`PayrollRun`:** adds `employeeCount`, `warningCount`, `calculatedById` and `updatedAt`.
  - Checks:
    - `PayrollRun_totals_check`: net = gross − deductions, all 0 or more. It replaces `PayrollRun_amounts_check` from `20261104120000_integrity_hardening`; the period check stays.
    - The counts are 0 or more.
- **`PayrollItem`:** the amounts check now also needs net = gross − deductions.
- **`PayrollItemComponent`:** adds `lineType` and `advanceInstalmentId` (unique, so an instalment is on one line at most).
  - Checks:
    - The amount is 0 or more.
    - A component line names its component.
    - Absence and advance lines are deductions.
    - An advance line names its instalment.
- **Constraint triggers, checked at commit:**
  - `PayrollItem_total_check` and `PayrollItemComponent_total_check`: an item's gross and deductions are the sum of its lines.
  - `PayrollRun_total_check` and `PayrollItem_run_total_check`: a run's totals and employee count are the sum of its items.
- **Trigger `PayrollItemComponent_fits_check`:** an advance line's instalment belongs to the item's employee, in the run's month, for the same amount. The run, branch and employee of an item are already matched by `PayrollItem_branch_refs_check`.
- **Triggers `PayrollItem_open_check` and `PayrollItemComponent_open_check`:** only a DRAFT or CALCULATED run's items can change. This is the lock for step 5.
- **On the dev database,** the first try of this migration stopped at a check name that already existed. The statements that had run were undone by hand, the migration was marked rolled back, fixed and applied again. `migrate status` is up to date.

### API

The routes are under `/api/v1/payroll-runs/branches/:branchId`. Every route needs access to the branch.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/` | `payroll.read` | The branch's payrolls, newest first |
| GET | `/months/:month` | `payroll.read` | `month` is `YYYY-MM`. Returns the heading, whether the month has ended, the run (or null), each employee's item with lines and snapshot, and who has no salary |
| POST | `/months/:month/calculate` | `payroll.update` | Calculates the month, or recalculates an open run. Returns the same as the GET |
| DELETE | `/months/:month` | `payroll.update` | Deletes an open run |

**Error codes:**

- `BRANCH_NOT_FOUND` (404)
- `PAYROLL_MONTH_NOT_ENDED` (409)
- `PAYROLL_NOTHING_TO_PAY` (422): nobody had a salary.
- `PAYROLL_RUN_LOCKED` (409)
- `PAYROLL_RUN_NOT_FOUND` (404)

**Staff attendance:** the monthly summary has a new field, `absentOnUnpaidLeave` ([STAFF_ATTENDANCE.md](STAFF_ATTENDANCE.md)).

### Screen

The page is **Payroll → Monthly payroll** (`/payroll-runs`). It needs `payroll.read`.

- **Choices:** the branch and the month (last month by default). The payrolls already made are buttons to jump to.
- **The run:**
  - its state, employees, gross, deductions, net, and who calculated it and when;
  - **Calculate** or **Recalculate**, and **Delete payroll**, while it is open and the month has ended;
  - **Download CSV** and **Print salary sheet**: A4 landscape, with a total row and signature lines for "Prepared by", "Branch admin" and "Head Office".
- **Left out:** the employees left out for having no salary are listed.
- **Table:** each employee with days, absence days, gross, PF and other, absence, advance, net and a warning count.
- **Open (one employee):**
  - the warnings;
  - the lines with gross, deductions and net;
  - the attendance and how the absence was worked out;
  - the salary by runs of days;
  - the advances.

### Tests

- **Backend (`tests/unit/payroll-runs/payroll-run.service.test.ts`, 9 tests):**
  - **A full month:**
    - 2 absences, 7 late days (= 2 absences) and 1 unpaid leave day make 5 days, so 2,000 is deducted from a basic of 12,000;
    - with PF 1,200 and an advance of 3,000, the net is 11,800.
  - An Absent mark on an unpaid leave day counts once.
  - **Joining on the 17th:** basic 5,806, house rent 2,903, PF 581.
  - **A new own basic from the 16th:** basic 13,548, house rent 6,774, PF 1,355; the absence uses the new basic.
  - **Too many absences:** the net stops at 0, the advance stays pending, with warnings.
  - **No attendance, no salary:** a warning when there is no attendance; days without a salary are not paid; someone with no salary, or who left before the month, is left out.
  - **The service:**
    - calculate;
    - the people with no salary;
    - the warning count;
    - recalculate, with the audit before;
    - the list;
    - refusing a month not ended, a locked run and an unknown branch;
    - delete;
    - route wiring.
- **Frontend (`payroll-run.types.test.ts`, 2 tests):** the previous month, when a run is open, and the salary sheet with deductions by kind and a total row.
- **Real database (2026-11-30),** using a temporary test that was deleted afterwards. The setup:
  - a temporary employee (joined 2026-01-01);
  - basic 12,000 and a 10% PF;
  - an advance of 2,000 in 2 instalments from October 2026;
  - in October: 2 Absent and 3 Late marks.

  Results:
  - October 2026 gave basic 12,000 − PF 1,200 − absence 1,200 (3 days) − advance 1,000, so the net is 8,600. The 21 working days without attendance were counted as present, with a warning.
  - The database refused:
    - lines not adding up;
    - an instalment of another month;
    - changing the items of an APPROVED run.

    Recalculating an APPROVED run was refused.
  - After one Absent mark was removed, the recalculation gave 9,000. The instalment was still PENDING.
  - The run was deleted.
  - Clean-up: no runs, items, advances, assignments, pay scales or the temporary employee are left, only `BASIC`. The audit rows remain, with requestId `tmp-payroll-4`.

### Not done yet (step 4)

- Submitting and approving, locking, and marking instalments DEDUCTED (step 5).
- Payslips and salary payments (step 6).
- Bonuses and one-off additions or deductions (such as an Eid bonus).
- Refusing changes to salaries, advances or attendance of a month with an approved payroll (step 5).

## Step 5: submitting and approving

This step follows decision 22: the branch admin prepares the payroll, Head Office approves it, and then it is locked. The defaults were agreed with the user on 2026-11-30.

### Rules

- **States:** CALCULATED → (submit) → **SUBMITTED** → (approve) → **APPROVED**.
  - Withdrawing or returning a payroll puts it back to CALCULATED.
  - Revoking an approval puts an APPROVED payroll back to CALCULATED.
  - FINALIZED and PAID are for step 6 (paying salaries).
- **Submit:**
  - Needs `payroll.update` for the branch, with an optional note of up to 500 characters.
  - A submitted payroll cannot be recalculated or deleted (`PAYROLL_RUN_LOCKED`).
  - Submitting clears an earlier return reason.
- **Withdraw:** before Head Office decides, the branch can take a submission back with a reason (3–500 characters), for example to fix a mistake.
- **Head Office:**
  - Approving, returning and revoking need the new permission **`payroll.approve`** with **access to all branches** (`GLOBAL_BRANCH_SCOPE_REQUIRED`).
  - System Admin has it. It was added to the database with a small script, not `db:seed`.
  - The approver may be the same person who calculated or submitted the payroll, because one person may do both in a small institution. The audit keeps every name.
- **Return:** Head Office sends a submitted payroll back with a reason. The branch sees the reason, fixes the data, recalculates and submits again.
- **Approve:** one transaction does all of this:
  - The payroll becomes APPROVED, with who approved it and when.
  - Every advance instalment it deducts becomes **DEDUCTED**.
  - An advance with no PENDING instalment left becomes **CLOSED**.
  - If an instalment changed after the calculation (it is no longer pending, its advance is not running, it was postponed past the month, or its amount differs), approval is refused with `PAYROLL_CHANGED`. Head Office returns the payroll so the branch can recalculate.
- **Revoke:**
  - Head Office can undo an approval with a reason, as long as no salary of the payroll has been paid (`PAYROLL_ALREADY_PAID`, step 6).
  - The payroll goes back to CALCULATED and its instalments become PENDING again.
  - Advances that this approval closed (not ones paid back at once) open again. This is refused if the employee has another advance running by then (`PAYROLL_REVOKE_BLOCKED`).
  - The reason shows as the return reason.
- **Lock on the payroll:** the items and lines of a SUBMITTED or APPROVED payroll cannot change (the step 4 trigger).
- **Lock on what the payroll was worked out from** (`PAYROLL_MONTH_LOCKED`, 409). While a month's payroll is submitted, approved, finalized or paid:
  - **Staff attendance** of a date in that month cannot be saved.
  - **Employee salaries** cannot be given, replaced or deleted from a date in or before that month. A salary from a date changes every month from then on, so a back-dated change is refused, while a salary from a later date is allowed.
  - **Leave** that touches that month cannot be approved, and an approved leave touching it cannot be cancelled. Approved unpaid leave changes the payroll.
  - **Advances** with a PENDING instalment on a submitted payroll cannot be postponed, paid back or cancelled until that payroll is approved or returned.
  - Pay scale values are organization-wide and are not locked; a calculated payroll keeps its own snapshot.
  - The lookups are in `src/utility/payrollLock.ts`. A service built with an injected test repository skips them.
- **Overdue instalments (a change to step 4):** a month's payroll now also deducts PENDING instalments of **earlier** months, for example one that did not fit in an earlier payroll or was never in a payroll. Before, such an instalment stayed pending for ever. An instalment already on another month's payroll is not taken twice.
- **Audit (module `payroll`, with the branch, entity `PayrollRun`):**
  - `PAYROLL_SUBMITTED`: the totals and the note;
  - `PAYROLL_SUBMISSION_WITHDRAWN`: the reason;
  - `PAYROLL_RETURNED`: the reason;
  - `PAYROLL_APPROVED`: the totals, the instalments deducted and the advances closed;
  - `PAYROLL_APPROVAL_REVOKED`: the reason, the instalments pending again and the advances reopened.

### Database

Migration `20261130140000_payroll_approval`. Before writing it, the older migrations were searched for the new constraint names.

- **`PayrollStatus`** gets `SUBMITTED`. The migration compares the status as text, so it does not use the new enum value right after adding it.
- **`PayrollRun`** adds:
  - `submittedAt`, `submittedById` and `submitNote`;
  - `returnedAt`, `returnedById` and `returnReason`.
- **Check `PayrollRun_workflow_check`:**
  - A SUBMITTED run has its submit time.
  - An APPROVED, FINALIZED or PAID run has its approval time.
  - The note is at most 500 characters, and the return reason is 3–500 characters.
- **Constraint triggers, checked at commit:**
  - `PayrollRun_deducted_check`: an approved (or later) run's advance instalments are all DEDUCTED.
  - `SalaryAdvanceInstalment_deducted_check`: a DEDUCTED instalment is on a line of an approved (or later) run.
- **Function `assert_payroll_line_fits` (step 4) is replaced:** an advance line may take an instalment due **by** the run's month, not only in it.

### API

These routes are added under `/api/v1/payroll-runs`:

| Method | Path | Permission | Body |
| --- | --- | --- | --- |
| GET | `/submitted` | `payroll.approve`, all branches | Every branch's submitted payrolls, oldest month first |
| POST | `/branches/:branchId/months/:month/submit` | `payroll.update` (branch) | `{ note? }` |
| POST | `/branches/:branchId/months/:month/withdraw` | `payroll.update` (branch) | `{ reason }` |
| POST | `/branches/:branchId/months/:month/approve` | `payroll.approve`, all branches | — |
| POST | `/branches/:branchId/months/:month/return` | `payroll.approve`, all branches | `{ reason }` |
| POST | `/branches/:branchId/months/:month/revoke` | `payroll.approve`, all branches | `{ reason }` |

- Each route returns the month's payroll, as `GET /months/:month` does.
- The run summary now has:
  - `submittedAt`, `submittedByName` and `submitNote`;
  - `returnedAt`, `returnedByName` and `returnReason`;
  - `approvedAt` and `approvedByName`.

**Error codes:**

- `PAYROLL_RUN_NOT_FOUND` (404)
- `PAYROLL_WRONG_STATE` (409): the payroll is not in the state the action needs.
- `PAYROLL_CHANGED` (409)
- `PAYROLL_ALREADY_PAID` (409)
- `PAYROLL_REVOKE_BLOCKED` (409)
- `PAYROLL_MONTH_LOCKED` (409): from staff attendance, employee salaries, leave and advances.

### Screen

The page is **Payroll → Monthly payroll** (`/payroll-runs`).

- **Buttons:** each user sees only the buttons of the payroll's state and their rights.
  - The branch (`payroll.update`): **Submit to Head Office** (with a note), and **Withdraw submission** (with a reason).
  - Head Office (`payroll.approve` with access to all branches): **Approve**, **Return to branch** (with a reason), and **Revoke approval** (with a reason).

  Each action asks for confirmation and explains what it does.
- **Who did what:** the payroll shows who submitted it and when, with the note, and who approved it. A returned payroll shows the reason in a highlighted box.
- **Head Office list:** a list on top, **Waiting for Head Office approval**, shows every branch's submitted payroll. Choosing one opens that branch and month.

### Tests

- **Backend:**
  - **`payroll-run.service.test.ts`** (11 tests; 2 new and the route wiring extended):
    - the first new test: submit with a note, the Head Office list, and refusing recalculate, delete and a second submit; withdraw; return with a reason, after which approve is refused; recalculate and submit again (which clears the reason); approve, with the instalments deducted and the audit; and refusing recalculate and return after approval;
    - the second new test: approval refused when an advance changed; revoke refused after payment, then done; revoke refused a second time.
  - **`salary-assignment.service.test.ts`:** assign, assign many and delete are refused over a locked month.
  - **`salary-advance.service.test.ts`:** postpone, pay back and cancel are refused while a submitted payroll deducts the advance.
- **Frontend (`payroll-run.types.test.ts`, 3 tests):** when a run is open, and which actions each user gets in each state.
- **Real database (2026-11-30).** The setup: a temporary employee (basic 10,000), an advance of 3,000 in 3 instalments from September 2026, and October 2026. A temporary test was deleted afterwards. Results:
  - October took both the overdue September instalment and the October one.
  - After submitting, these were refused:
    - saving staff attendance;
    - a back-dated salary;
    - postponing the advance;
    - approving an October leave;
    - recalculating.
  - The database refused marking an instalment DEDUCTED that no approved payroll deducts.
  - Approving marked the two instalments DEDUCTED; the advance stayed running with one pending.
  - The database refused clearing an approved run's approval time.
  - Revoking put the run back to CALCULATED and both instalments back to PENDING.
  - The payroll was submitted again, returned with a reason, and deleted.
  - Clean-up: no runs, advances, assignments, pay scales, the leave or the temporary employee are left. The audit rows remain, with requestId `tmp-payroll-5`.

### Not done yet (step 5)

- Paying salaries, payslips, FINALIZED and PAID (step 6).
- Notifying Head Office or the branch when a payroll is submitted or returned (SMS and notifications are deferred).

## Step 6: payslips and salary payments

The defaults were agreed with the user on 2026-11-30. The bank file (decision 21) and accounting vouchers are deferred.

### Rules

- **Payslips:**
  - A payslip is a **printable page in the browser**, made from the approved payroll's snapshot. No PDF file is stored (PDF 11.5 is deferred; `PayrollItem.payslipFileId` stays unused).
  - It is available for APPROVED, FINALIZED and PAID payrolls.
  - It shows:
    - the organization, branch and month;
    - the employee and post;
    - the days employed;
    - the attendance (absent, late, unpaid leave, absence days);
    - the earnings and deductions side by side, with gross and total deductions;
    - the net in figures and in words;
    - when and how it was paid (or "Not paid yet" / "Nothing to pay");
    - what the employee's advances still owe;
    - signature lines for Accounts, Branch admin and Employee.
  - One employee's payslip or all of a month's payslips can be printed, two to an A4 page.
- **Paying:**
  - Each employee is paid the **whole net at once**; there is no partial payment.
  - The payment has a method (cash, bank, bKash and so on), an optional reference (up to 100 characters) and the date paid.
  - The date cannot be before the approval date (in Dhaka) nor in the future.
  - A line with a net of 0 has nothing to pay.
  - It needs `payroll.update` for the branch. No new permission.
- **Many at once:** the ticked employees, or everyone still unpaid, can be paid with one method, date and reference (for example one bank transfer batch). It is saved in one statement with one audit record.
- **Payroll state:**
  - The first payment makes the payroll **FINALIZED** ("Approved, being paid"), with who and when.
  - When every line above 0 is paid, it becomes **PAID**.
  - The state is worked out from the payments each time.
- **Reversing a wrong payment:**
  - A payment can be reversed with a reason (3–500 characters).
  - The record is kept as REVERSED (who, when, why), and the salary shows as unpaid again, so it can be paid again.
  - The payroll goes back to FINALIZED, or to APPROVED when nothing is paid any more.
- **Revoking an approval** (step 5) is refused once any payment was ever recorded on the payroll, even a reversed one (`PAYROLL_ALREADY_PAID`). Recalculating would remove lines that payments point to.
- **Payslips per employee:** opening an employee on **Employee salaries** shows their payslips from approved payrolls (the last 24): the month, the payroll state, the net, whether it is paid, and a Print button.
- **The salary sheet** (print and CSV) has a new **Paid** column, such as "2027-04-05 · Bank deposit (TX-1)" or "nothing to pay".
- **Audit (module `payroll`, with the branch):**
  - `SALARY_PAID` (entity `PayrollRun`): the month, method, date, reference, each employee and amount, the total, and the payroll state before and after;
  - `SALARY_PAYMENT_REVERSED` (entity `SalaryPayment`): the payment before, the reason, and the payroll state.

### Database

Migration `20261130180000_salary_payments`. The table had no rows, and the new names were checked against older migrations first.

- **`SalaryPayment`:**
  - It adds `paidOn` (the day paid; `paidAt` is when it was recorded), `reversedAt`, `reversedById` and `reverseReason`.
  - The unique index on `payrollItemId` is replaced by a plain index, plus the partial unique index `SalaryPayment_one_completed_per_item_key`: **one COMPLETED payment per line**. Reversed payments stay.
  - `PayrollItem.payment` becomes `payments`.
- **Check `SalaryPayment_state_check`:**
  - A COMPLETED payment has `paidOn` and `paidAt`.
  - A REVERSED payment has `reversedAt` and a reason of 3–500 characters.
  - The reference is at most 100 characters.
- **Trigger `SalaryPayment_fits_check`:** the amount equals the line's net salary, and a new payment needs an APPROVED, FINALIZED or PAID payroll.
- **Trigger `SalaryPayment_guard`:** a payment is **never deleted**, and it can only go from COMPLETED to REVERSED; nothing else on it changes.
- **Check `PayrollRun_finalized_check`:** a FINALIZED or PAID run has its finalize time.
- **Constraint triggers, checked at commit:** `PayrollRun_paid_check` and `SalaryPayment_run_paid_check`. A PAID run has a COMPLETED payment on every line with a net above 0.

### API

| Method | Path | Permission | Body |
| --- | --- | --- | --- |
| POST | `/api/v1/salary-payments/branches/:branchId/months/:month/pay` | `payroll.update` | `{ itemIds?: [...] \| null, method, paidOn, reference? }`. Null or no `itemIds` pays everyone still unpaid. Returns `{ paid, total, runStatus }` |
| POST | `/api/v1/salary-payments/branches/:branchId/payments/:paymentId/reverse` | `payroll.update` | `{ reason }`. Returns `{ runStatus }` |
| GET | `/api/v1/salary-payments/branches/:branchId/employees/:employeeId/payslips` | `payroll.read` | The employee's payslips (month, heading, payroll state, line with payment), newest first |
| GET | `/api/v1/salary-payments/branches/:branchId` | `payroll.read` | The branch's approved, finalized and paid payrolls with `paidCount`, `unpaidCount` and `unpaidTotal`: the months still owing first (oldest first), then the paid ones (newest first) |

Every route needs access to the branch. The payroll month (`GET /payroll-runs/.../months/:month`) now gives each employee `payment` (the COMPLETED one, or null) and `advanceLeft`.

**Error codes:**

- `PAYROLL_RUN_NOT_FOUND` (404)
- `PAYROLL_NOT_APPROVED` (409)
- `SALARY_PAY_INVALID` (422): a date before approval or in the future, or a line that is not on the payroll, already paid or has nothing to pay. The details list each one.
- `SALARY_PAY_NOTHING` (422)
- `PAYROLL_CHANGED` (409): paid meanwhile.
- `SALARY_PAYMENT_NOT_FOUND` (404)
- `SALARY_PAYMENT_NOT_COMPLETED` (409)

### Screen

- **Payroll → Monthly payroll**, once the payroll is approved, has a **Payments** part:
  - how many are paid;
  - **Print all payslips**;
  - **Pay everyone unpaid**, or **Pay ticked**, which opens a form with the method, date, reference and total;
  - a table with a tick for each unpaid line, the net, how and when it was paid and by whom, a **Payslip** button, and **Reverse** (with a reason) for a paid line.
- **Payroll → Employee salaries:** opening an employee shows their **Payslips**.
- **Payroll → Salary payments** (`/salary-payments`, added 2026-11-30 at the user's request): a separate page for the accounts or cash desk.
  - It lists every approved payroll of the branch, with the months still owing first. Each row shows the state, the net total, how many are paid and how much is still to pay.
  - **Open** shows the same Payments part as above, so a cashier does not need the Monthly payroll page.
  - It uses `GET /api/v1/salary-payments/branches/:branchId` (`payroll.read`).
- **Payroll → Payslips** (`/payslips`, added the same day):
  - **By month:** the branch and month, then every payslip of an approved payroll, with Print and Print all.
  - **By employee:** search and choose an employee to see their payslips over the months.

### Tests

- **Backend (`tests/unit/salary-payments/salary-payment.service.test.ts`, 6 tests):**
  - the payroll state from what is paid;
  - paying the ticked employee (FINALIZED), then the rest (PAID), with a net-0 line skipped, and refusing when nothing is left;
  - refusing:
    - an unapproved payroll;
    - an unknown month;
    - a date before approval or in the future;
    - lines already paid, with nothing to pay, or unknown;
  - reversing (FINALIZED, then APPROVED), a second reversal and another branch refused, then paying again;
  - the approved-payroll list, with the months still owing first;
  - route wiring.

  `payroll-run.service.test.ts` covers the new fields.
- **Frontend (`payroll-run.types.test.ts`, 4 tests):** the Paid column, which lines are unpaid, and the payslip HTML (paid line, advance owed, "Not paid yet", two payslips).
- **Real database (2026-11-30).** The setup: a temporary employee (basic 9,000), with the October 2026 payroll calculated, submitted and approved through the services. A temporary test was deleted afterwards. Results:
  - Paying before approval was refused.
  - Paying 9,000 made the payroll PAID, and the month showed the reference.
  - The database refused:
    - a payment not equal to the net;
    - a second COMPLETED payment for the same line;
    - deleting or changing a payment.
  - Revoking the paid payroll was refused.
  - Reversing put the payroll back to APPROVED. Paying again made it PAID, with one REVERSED and one COMPLETED record kept.
  - The payslip list showed October as paid by cash.
  - **Clean-up:** payments cannot be deleted by design. To remove the temporary rows, the test turned off only `SalaryPayment_guard`, inside one transaction, and turned it back on in the same transaction; the trigger was checked to be on afterwards. No runs, payments, assignments, pay scales or the temporary employee are left. The audit rows remain, with requestId `tmp-payroll-6`.

### Not done yet (step 6)

- The bank file (decision 21), and paying by bank from the employee's bank account details.
- Accounting vouchers for salaries paid.
- Stored PDF payslips (PDF 11.5).

## Step 7: payroll reports

The defaults were agreed with the user on 2026-11-30. There is no migration and no new permission.

### Rules

- **Source:**
  - Reports read **approved** payrolls only (APPROVED, FINALIZED, PAID): their snapshots and the salary payments. Drafts are never read, so a report always shows the approved figures.
  - The advance report shows **today's** state.
  - The all-branch summary also shows the state of branches whose payroll is not approved, but counts amounts of approved ones only.
- **Permission:** `payroll.read` for the branch. The all-branch summary needs access to all branches (`GLOBAL_BRANCH_SCOPE_REQUIRED`).
- **Output:** each report comes from the server ready to show, with a summary line, tables, a file name and signature lines ("Prepared by", "Accounts", "Head of institution"). The page shows it, saves it as **CSV** and **prints** it (A4 landscape), like the fee reports.

| Report | Choices | What it shows |
| --- | --- | --- |
| **Monthly summary** | branch, month | Earnings and deductions by component (with the number of employees), the absence deduction, advance instalments, gross, total deductions and net; payments by method and what is not paid yet |
| **Salary register** | branch, year | Each employee's net salary for each month (January–December), with row and month totals |
| **Component register** | branch, year, component | One component (for example PF), or the absence deduction, or advance instalments, by employee and month, with totals |
| **Employee statement** | branch, employee, year | Month by month: days, gross, PF and other, absence, advance, net, and when, how and with what reference it was paid; a total row. Useful for a salary certificate or a tax return |
| **Payments** | branch, from–to (at most 366 days) | Every salary paid in the dates (date, month, employee, method, reference, taka, recorded by) with a total; totals by method; reversed records apart, with the reason, not counted |
| **Advances** | branch, year | Running advances today (amount, recovered, left, next instalment) with totals; every advance given in the year with its state |
| **All branches** | month | Each branch's payroll state ("Not made", "Calculated", "Submitted", "Being paid" and so on), employees, gross, deductions, net, paid and still to pay; totals of approved payrolls |

- A month or year with no approved payroll gives a summary line saying so, and no tables.

### API

The routes are under `/api/v1/payroll-reports`. Every route needs `payroll.read`.

| Path | Query |
| --- | --- |
| `GET /branches/:branchId/monthly` | `month=YYYY-MM` |
| `GET /branches/:branchId/yearly` | `year` |
| `GET /branches/:branchId/component` | `year`, `component` (a salary component's id, or `ABSENCE` or `ADVANCE`) |
| `GET /branches/:branchId/employees/:employeeId` | `year` |
| `GET /branches/:branchId/payments` | `from`, `to` (`YYYY-MM-DD`) |
| `GET /branches/:branchId/advances` | `year` (optional, this year by default) |
| `GET /all/monthly` | `month`. Needs access to all branches |

Each returns `{ heading, summary, tables: [{ title, columns, rows, note? }], fileName, signatures }`.

**Error codes:**

- `BRANCH_NOT_FOUND` (404)
- `SALARY_COMPONENT_NOT_FOUND` (404)
- `SALARY_EMPLOYEE_NOT_FOUND` (404): including an employee of another branch.
- `PAYROLL_REPORT_RANGE_INVALID` (422): the end is before the start, or the range is over 366 days.

### Screen

The page is **Payroll → Reports** (`/payroll-reports`). It needs `payroll.read`.

- One tab for each report. The **All branches** tab shows only to users with access to all branches.
- The choices depend on the report: branch, month, year, component (including the absence and advances), employee, or dates.
- Below the choices are the summary line, **Download CSV (Excel)**, **Print** and the tables.

### Tests

- **Backend (`tests/unit/payroll-reports/payroll-report.service.test.ts`, 7 tests).** Each test uses known figures:
  - **Monthly summary:**
    - earnings and deductions by component: basic 24,000, house rent 12,000, PF 2,400, absence 400 and advance 1,000, which make gross 36,000, deductions 3,800 and net 32,200;
    - payments: by bank 15,400, not paid 16,800;
    - an empty month, and an unknown branch.
  - **Year and component registers:** the year register (March and April with a total of 32,200; all employees 49,000), the PF register (3,600) and the absence register; an unknown component is refused.
  - **Employee statement:** two months and the total; an employee of another branch is refused.
  - **Payments:**
    - paid 15,400 + 9,000 = 24,400, by method;
    - a reversed record listed apart;
    - a backwards range and a range over 366 days refused.
  - **Advances:** the running advance (3,000, with 1,000 recovered and 2,000 left, next April); advances given in 2027 and in 2026.
  - **All branches:** a branch being paid, a submitted one and one not made, with the approved totals.
  - Route wiring.
- **Frontend (`payroll-report-api.test.ts`, 1 test):** the API path of each report.
- **Real database (2026-11-30).** The setup: a temporary employee with basic 10,000 and a 10% PF, and an advance of 2,000 in 2 instalments. The October 2026 payroll was calculated, submitted, approved and paid by bank. A temporary test was deleted afterwards. Results:
  - **Monthly:** paid, 1 employee, gross 10,000, deductions 2,000, net 8,000; the PF line was 1,000.
  - **Salary register:** October was 8,000.
  - **PF register:** 1,000.
  - **Employee statement:** 31 days, 10,000, PF 1,000, absence 0, advance 1,000, net 8,000.
  - **Payments for today:** 8,000.
  - **Advances:** 1,000 still to recover.
  - **All branches:** 1 of 5 branches approved, 4 not made yet.
  - **Clean-up:** the payment guard trigger was off only inside one transaction, and was on again afterwards. No runs, payments, advances, assignments, pay scales, the temporary component or the temporary employee are left.

### Not done yet (step 7)

- Charts.
- A Head Office report across months and branches together. The all-branch summary is for one month.
- Reports that need deferred decisions: the bank file and accounting.
