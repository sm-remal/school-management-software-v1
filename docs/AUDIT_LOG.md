# Audit log viewer

The viewer shows who did what and when. It was approved on 2026-12-01. Modules have written audit records from the start, through `recordAuditEvent` in `backend/src/modules/audit-logs/audit-log.service.ts`. This page lets people read them.

## Who sees what

- Viewing needs `audit-logs.read`. Today only `SYSTEM_ADMIN` has it. Other roles can be given it on the **Roles** page.
- A grant for **some branches** shows only the records of those branches.
- An **organization-wide** grant shows every record. That includes records with no branch: changes to branches, users, roles and system settings.
- A branch filter outside the reader's scope is refused with `BRANCH_ACCESS_DENIED`. So is the "Organization (no branch)" filter without an organization-wide grant.
- The page only reads. The database already refuses any change or deletion of audit rows, because the table is append-only.
- Opening the page is not itself audited.

## Sensitive data

- When a record is written, fields named like passwords, tokens, secrets, cookies or API keys are replaced with `[REDACTED]`.
- On 2026-12-01 `nationalId`, `birthCertificateNo` and `bankAccountNo` were added to that list. Services already avoid copying these encrypted personal values into the audit log, and record only which fields changed. The list is a second guard.
- Records are cleaned again when they are read, so a field added to the list later is hidden in older rows too.

## Screen

The page is **Administration → Audit log** (`/audit-logs`).

| Part | What it does |
| --- | --- |
| Filters | From and to dates (Bangladesh days; at first the last 7 days; at most 366 days). Branch (all my branches, one branch, or "Organization (no branch)" for organization-wide readers). Module. User. Part of the action name (any case). Exact record ID. Exact request ID |
| List | Newest first, 50 a page. Columns: time (Bangladesh time), user ("System" when there is no user), branch ("Organization" when there is none), action in plain words with its module, and the first few fields of the record |
| Details | Click a row to see every field before and after. Changed fields are highlighted. The record type and ID, outcome, IP address, request ID and browser are shown too |

The user and module filters list only the users and modules that appear in the records the reader can see.

## History

Added on 2026-12-02.

- **Where:** a **Change history** card at the bottom of a student's profile (Students page) and below the employee edit form (Employees page). It loads only after **Show history** is pressed.
- **Who:** the card needs `audit-logs.read` and the record's own read permission (`students.read` or `employees.read`), both for the record's branch. Otherwise the request is refused with `BRANCH_ACCESS_DENIED`, and the screen hides the card without `audit-logs.read`.
- **What is listed:**
  - every audit record of the student or employee itself (`entityType` Student or Employee and its ID): profile, photo, enrollment and status changes;
  - every record of the same branch whose before or after data contains the student ID or employee number as a whole value. This covers admission, promotion, admit cards, fee receipts, refunds and discounts, conduct, leave, certificates and TCs.
- Newest first, 50 a page, with the same details view as the Audit log page.
- **Not listed:** ID card prints, because their records list only card numbers.
- The number search reads the JSON data as text. It is fine at today's size; with many years of records an index or a link table may be needed.

## CSV export

Added on 2026-12-02.

- **Download CSV** on the Audit log page saves the records of the applied filters, at most **5,000** rows. More than that is refused with `AUDIT_EXPORT_TOO_LARGE`, asking for fewer days or more filters.
- **Columns:** time (Asia/Dhaka), user ("System" without one), branch ("Organization" without one), module, action, record type, record ID, outcome, before and after (as JSON), IP address and request ID.
- **File format:**
  - UTF-8 with a byte-order mark, so Excel shows Bangla correctly;
  - fields with commas, quotes or line breaks are quoted;
  - a cell that would start a spreadsheet formula (`=`, `+`, `-`, `@`) gets a leading apostrophe.
- **The export is audited** as `AUDIT_LOG_EXPORTED` (module `audit-logs`), with the filters and the row count.

## API

| Route | Permission | Notes |
| --- | --- | --- |
| `GET /api/v1/audit-logs` | `audit-logs.read` | Query: `from`, `to` (YYYY-MM-DD, default the last 7 days), `branchId` (a branch ID or `none`), `module`, `action`, `actorId`, `entityId`, `requestId`, `page`, `pageSize` (at most 100, default 50). `meta` has `page`, `pageSize`, `total`, `totalPages`, `from` and `to` |
| `GET /api/v1/audit-logs/options` | `audit-logs.read` | The modules and users that appear in the reader's records |
| `GET /api/v1/audit-logs/export` | `audit-logs.read` | The same filters as the list; returns `text/csv` |
| `GET /api/v1/audit-logs/students/:studentId/history?page=` | `audit-logs.read` and `students.read` for the student's branch | 50 a page |
| `GET /api/v1/audit-logs/employees/:employeeId/history?page=` | `audit-logs.read` and `employees.read` for the employee's branch | 50 a page |

Each record has:

- `id`, `createdAt`;
- `branchId`, `branchName`;
- `actorId`, `actorName`;
- `action`, `module`, `entityType`, `entityId`, `outcome`;
- `requestId`, `ipAddress`, `userAgent`;
- `beforeData`, `afterData`.

## Test records

Temporary tests against the real database write audit rows that cannot be deleted. Their request IDs start with `tmp-`, for example `tmp-id-cards` or `tmp-verify`, and their user is empty ("System").

## Later

- History for other records, for example a class or a fee bill.
- Auditing sign-in attempts.
- How long to keep records. Everything is kept for now; the client will decide.
