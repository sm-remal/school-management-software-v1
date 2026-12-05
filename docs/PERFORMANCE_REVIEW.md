# Performance review (13.5), 2026-11-25

## How it was measured

- **Setup:** temporary tests, deleted afterwards. They ran on the development database and counted every SQL query with Prisma query events.
- **Service timings:** each service was called twice, and the second (warm) call was timed.
- **Request timings:** whole HTTP requests through the real app, taking the median of 3.
- **Correctness check:** the outputs of all 17 measured calls were saved before and after the changes and compared byte for byte. **They were identical.**
- **Database:** Neon in `us-east-2`. The simplest query takes **about 260 ms** from here. Response time is therefore mostly *number of sequential round trips × 260 ms*, not work done by the database.
- **Data size:** the database holds very little data (2 students). The numbers show query counts and round trips, not behaviour with large data. Code that queries inside loops was found by reading the code (below).

## Changes

1. **Relation joins (`previewFeatures = ["relationJoins"]` in `schema.prisma`):**
   - Prisma loaded each nested relation, such as exam → class → subject, with its own query.
   - With joins, a nested `select` is one SQL query.
   - This is a Prisma 7 preview feature. Outputs were compared with and without it and were identical.
2. **One grants query per request (`middlewares/request-grants.ts`):**
   - Before, every API request ran `authenticate` (session), then `authorize` (roles), then `requireBranchAccess` (roles again, plus branch assignments). That was 3–4 sequential round trips.
   - Now `authenticate` loads the user's grants in one query, **at the same time** as the session check. `authorize` and `requireBranchAccess` read that result, using the same rules as before.
   - Injected test repositories still work as before.
3. **List pages:** students, employees, admissions and users ran `count` and the page inside a batch transaction (BEGIN, count, page, COMMIT, one after another). They now run both at once.
4. **Marks:** the marks are read alongside the exam instead of after it.
5. **Results:** calculate and publish build their response from the data they already loaded instead of reading everything again.
6. **Dashboard:** the branch list and the viewer's scopes load together.
7. **Saving in bulk instead of row by row:**
   - Student attendance and staff attendance use one `INSERT … ON CONFLICT DO UPDATE` for the whole sheet.
   - Changed marks use one `UPDATE … FROM (VALUES …)`.
   - All values are bound parameters.
   - Row triggers (branch checks, marks split, lock) still run for each row.
   - These were checked on the real database: insert, then update; staff check-in times kept in UTC; the marks-split trigger still refused bad marks.
   - **Effect:** before, saving a section of 50 students took 50 round trips (about 13 seconds here). Now it takes one.

## Results

### Services (warm call)

| Call | Before | After | Queries before → after |
| --- | --- | --- | --- |
| Dashboard, all branches | 3 912 ms | 1 886 ms | 105 → 59 |
| Dashboard, one branch | 2 341 ms | 1 109 ms | 37 → 23 |
| Students list | 2 872 ms | 289 ms | 10 → 2 |
| Employees list | 2 091 ms | 292 ms | 7 → 2 |
| Users list | 2 880 ms | 576 ms | 10 → 3 |
| Attendance sheet | 1 571 ms | 874 ms | 9 → 5 |
| Attendance monthly report | 1 312 ms | 873 ms | 10 → 5 |
| Class routines | 774 ms | 290 ms | 7 → 1 |
| Notices list | 1 049 ms | 291 ms | 8 → 2 |
| Exams list | 782 ms | 576 ms | 6 → 2 |
| Marks overview / sheet | 2 085 ms | 568 ms | 19 → 8 |
| Results calculate | 4 193 ms | 2 312 ms | 41 → 13 |
| Results view | 1 311 ms | 580 ms | 18 → 8 |
| Tabulation | 1 828 ms | 867 ms | 21 → 10 |

### Whole API requests

These timings include the middleware. The "before" column already has relation joins, so it shows the effect of changes 2 and 3 alone.

| Request | Before | After |
| --- | --- | --- |
| Exams list | 1 391 ms | 764 ms |
| Grading scales | 832 ms | 514 ms |
| Students list | 1 940 ms | 513 ms |
| Class routines | 1 109 ms | 511 ms |
| Dashboard (one branch) | 2 221 ms | 1 379 ms |

## The biggest remaining factor: where the database is

- Almost all remaining time is round trips of about 260 ms to `us-east-2`.
- **Production:** put the database **in the same region or data centre as the API server.** For example, use the hosting provider's own PostgreSQL, or choose a Neon region close to the server.
- With a 1–5 ms round trip, every call above drops to roughly 20–150 ms with no further code changes.

## Not changed (with reasons)

- **Writes that loop over a few rows:** creating exams per class, exam subjects, admission guardians, and role permission upserts. They loop over few rows and run rarely.
- **Results calculate:** about 13 queries, mostly the save transaction and the audit write. That is acceptable for an action run a few times per exam.
- **Connection pool size:** the pg default is 10. It matters only for the all-branches dashboard with a remote database. Revisit after the hosting decision.
- **Large-data behaviour:** list endpoints are paged, at most 100 rows. Note and syllabus lists stop at 500. Reports are per section or per month. Repeat the measurement once real data is loaded.

## Other finding

- The account `superadmin@gmail.com` still has a temporary password and has never signed in. It was created on 2026-11-17.
- The temporary-password rule from the security review allows 72 hours, so this password no longer works.
- An administrator should reset it, or remove the account if it is not needed.

## Tests

- **Backend:** `npm run check` passes, with 567 tests. That includes the new `tests/unit/security/request-grants.test.ts`, which checks that the per-request grants give the same scopes as the old repositories: organization-wide, assigned and active branches, and per permission.
