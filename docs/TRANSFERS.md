# Transfers and Transfer Certificates (TC)

This covers client decision 30: a TC for a student who leaves the organization, and moving a student from one branch to another with a TC. The defaults were approved on 2026-11-30.

## Two kinds of TC

| Kind | When | What happens |
| --- | --- | --- |
| Leaving | The student leaves the organization | The TC is issued at once. The student becomes `LEFT` and the current enrollment becomes `WITHDRAWN` (it ends on the leaving date). |
| Transfer | The student moves to another branch | The steps are below. The TC is issued when the old branch approves. |

## Branch transfer steps

1. **Request** (old branch, `students.update`): pick the student, the new branch, the date of the move and a reason. A student can have only one open transfer at a time.
2. **Approve** (old branch, `students.approve`): enter the conduct ("Good" by default). The TC is issued and the enrollment becomes `TRANSFER_PENDING`.
3. **Accept** (new branch, `students.approve`): choose the academic year, the class, and optionally the section and roll. A **new student record** is made in the new branch with a new student ID (`<BRANCH>-YY-NNNN`). The profile is copied. Guardians are reused when the new branch already has one with the same phone number and name; otherwise they are copied. The photo is not copied, so it must be uploaded again. The old student becomes `TRANSFERRED_WITHIN_ORG` and the old enrollment `TRANSFERRED`. Both records point to the transfer, so the history stays linked.
4. **Reject** (new branch, approved transfers only) or **Cancel** (old branch, before acceptance): a reason is required, the TC is cancelled, and the student stays active in the old branch.

## Unpaid fees

A TC is blocked while the student still owes fees: `TC_DUES_UNPAID` gives the amount due. Someone with `fees.approve` for the branch can waive this by entering a reason. The waiver is audited as `TC_DUES_WAIVED` and does not appear on the TC.

## The certificate

- Each branch numbers its TCs `TC-YYYY-NNNN`, through the `TRANSFER_CERTIFICATE` sequence.
- The TC is an English A4 page printed from the browser. It shows the particulars stored at issue (name, parents, date of birth, student ID, class, section, roll, academic year, admission and leaving dates, reason and conduct) and three signature lines: class teacher, prepared by, and head of the institution.
- The first print is the original. Every later print says **"Duplicate copy"** and is audited as `TC_REPRINTED`.
- Anyone can check a TC on the public page `/verify` with its number and the student ID (see [VERIFICATION.md](VERIFICATION.md)). Once `NEXT_PUBLIC_SITE_URL` is set, the TC also carries a QR code for this check.
- A **leaving** TC issued by mistake can be cancelled with a reason (`students.approve`). The student becomes `ACTIVE` again and the enrollment `ACTIVE`. A transfer's TC is cancelled only through its transfer.

## Data and database guards

- `StudentTransfer`: from- and to-branch, `effectiveDate`, `tcIssueId`, `toStudentId`, `toEnrollmentId`, and `closedAt`, `closedById` and `closedReason` for a rejected or cancelled transfer.
- `DocumentIssue.printCount` counts the prints.
- Check constraints:
  - `StudentTransfer_branches_check`: the two branches differ.
  - `StudentTransfer_state_check`: each status has the fields it needs.
  - `DocumentIssue_print_check` and `DocumentIssue_cancel_check` guard the certificate.
- The deferred trigger `StudentTransfer_fits_check` checks that:
  - the student belongs to the from-branch;
  - the new student belongs to the to-branch;
  - the enrollments belong to those students;
  - the TC is a `TRANSFER_CERTIFICATE` of the from-branch.
- Migration: `20261130200000_student_transfers`.

## Permissions

| Action | Permission |
| --- | --- |
| View, check a student | `students.read` |
| Request a transfer, print a TC | `students.update` |
| Issue a leaving TC, approve, cancel, accept or reject a transfer, cancel a leaving TC | `students.approve` (new) |
| Waive unpaid fees | `fees.approve` |

Every action is audited in the `students` module:

- `TC_ISSUED`, `STUDENT_LEFT` and `TC_DUES_WAIVED`;
- `TRANSFER_REQUESTED`, `TRANSFER_APPROVED`, `TRANSFER_CANCELLED`, `TRANSFER_REJECTED` and `TRANSFER_COMPLETED`;
- `TC_REPRINTED` and `TC_CANCELLED`.

## API

All routes are under `/api/v1/transfers/branches/:branchId`:

| Route | Permission | Body or query |
| --- | --- | --- |
| `GET /students/:studentId` | read | Returns the student, the amount due, any open transfer, and the other branches |
| `POST /leaving` | approve | `{ studentId, leavingDate, reason, conduct?, duesWaiverReason? }` |
| `GET /transfers?direction=out\|in` | read | |
| `POST /transfers` | update | `{ studentId, toBranchId, effectiveDate, reason }` |
| `POST /transfers/:id/approve` | approve | `{ conduct?, duesWaiverReason? }` |
| `POST /transfers/:id/cancel` | approve | `{ reason }` (old branch) |
| `POST /transfers/:id/reject` | approve | `{ reason }` (new branch) |
| `POST /transfers/:id/accept` | approve | `{ academicYearId, classId, sectionId?, rollNumber? }` (new branch) |
| `GET /certificates` | read | |
| `POST /certificates/:issueId/print` | update | Returns the TC snapshot and `duplicate` |
| `POST /certificates/:issueId/cancel` | approve | `{ reason }`, leaving TCs only |

## Screen

The page is **Students → Transfers & TC** (`/transfers`). It has a branch selector and four tabs:

- **Issue TC**: search a student, then give a leaving TC or request a transfer.
- **Outgoing transfers**: approve, cancel, print the TC.
- **Incoming transfers**: accept into a class, or reject.
- **TCs**: search, print or print a duplicate, cancel a leaving TC.
