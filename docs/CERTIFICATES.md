# Testimonial, studentship and transcript certificates

This covers roadmap task 11.7 (document workflows), one type at a time. The defaults were approved on 2026-12-01. TCs are covered in [TRANSFERS.md](TRANSFERS.md). Transcripts were added later the same day (see [Transcript](#transcript)).

## The two certificates

| Certificate | Who can get it | What it says |
| --- | --- | --- |
| Studentship certificate (`STUDENTSHIP`) | Only an `ACTIVE` student with an `ACTIVE` enrollment | The student is a regular student of their class, section and roll in the current academic year, and has studied here since the admission date |
| Testimonial (`TESTIMONIAL`) | Any student with at least one enrollment, whether active, left, transferred or graduated | The study period (from admission to the end of the last enrollment, or "since" for an active student), the last class, and an optional public examination |

Both certificates also print:

- the student's name;
- the father's and mother's names (as "son of" or "daughter of", by gender);
- the student ID and the date of birth;
- the conduct and character ("Good" by default);
- an optional purpose ("issued on request for a passport");
- the closing line "I wish him / her every success".

When the gender is not recorded, the text says "the student".

**Public examination (testimonial only, optional):** the examination, year, board, roll, registration number and result are typed in by hand, because board results are not stored in the system.

## Transcript

A transcript is the student's academic record. It lists **published** annual results ([ANNUAL_RESULTS.md](ANNUAL_RESULTS.md)) in one document. The one-year report card ([REPORT_CARDS.md](REPORT_CARDS.md)) is separate and also shows the semester marks, attendance and conduct.

- **Who:** any student with at least one published annual result, whether active, left or graduated. Draft and withheld results are never shown.
- **Years:** every published year, oldest first. On the issue screen, years can be left out by unticking them (`academicYearIds`).
- **Each year shows:**
  - the academic year, class, section and roll;
  - a table of subjects, with code, name, weighted marks out of 100, grade and grade point (the 4th subject is marked and a failed subject is bold);
  - the total marks, GPA, grade, result and class merit ("2nd of 45").
- **Student:** name (with the Bangla name when recorded), student ID, father's and mother's names, date of birth and "studying since".
- **End of the transcript:**
  - the grading scale of the latest year shown;
  - a note on the 25/25/50 weights, the 33 pass mark and the 4th subject rule;
  - the purpose, if one was given;
  - three signatures: **Prepared by**, **Exam controller** and **Head of institution**;
  - the verification code, and the QR code when one is set up.
- The conduct field and the public examination are not used for transcripts.
- The numbers are copied into the snapshot when the transcript is issued, so recalculating a result later does not change a transcript already issued. To show new numbers, cancel it and issue a new one.
- Numbers are `TRN-YYYY-NNNN` per branch, from the `TRANSCRIPT` sequence.

## Numbers, printing and checking

- Each branch numbers its own certificates: `STD-YYYY-NNNN` for studentship, `TST-YYYY-NNNN` for testimonials and `TRN-YYYY-NNNN` for transcripts. They use the `STUDENTSHIP`, `TESTIMONIAL` and `TRANSCRIPT` sequences.
- Each certificate gets an 8-letter **verification code**, taken from letters and digits other than the easily confused 0/O and 1/I. The code is printed at the bottom. A database check (`DocumentIssue_verification_check`) requires it for these three types.
- Anyone can check a code on the public page `/verify` (see [VERIFICATION.md](VERIFICATION.md)). Once `NEXT_PUBLIC_SITE_URL` is set, the certificate also carries a QR code for this check.
- Certificates are English A4 pages printed from the browser. The first print is the original; every later print says **"Duplicate copy"**.
- The signature lines are **Prepared by** and **Head of institution**. A transcript also has **Exam controller**.
- Each certificate keeps a snapshot of what it printed, so later edits to the student's record do not change a certificate already issued.
- A student can get several certificates, for example for different purposes. Each one gets a new number.

## Unpaid fees

Unpaid fees do not block a certificate. The issue screen only shows the amount due.

## Cancelling

A certificate issued by mistake can be cancelled with a reason (`students.approve`). A cancelled certificate cannot be printed, but its row and number stay. Issue a new certificate if one is needed.

## Data

- The certificates reuse `DocumentRequest` (status `ISSUED`, or `CANCELLED` after a cancel) and `DocumentIssue` (number, code, snapshot, print count, cancellation).
- Migration `20261201100000_certificates` adds the enum value `CertificateType.STUDENTSHIP` and the verification-code check.
- Migration `20261201160000_transcripts` extends that check to `TRANSCRIPT`. The enum value already existed.

## Permissions and audit

| Action | Permission |
| --- | --- |
| Check a student, list certificates | `students.read` |
| Issue, print | `students.update` |
| Cancel | `students.approve` |

The audit actions are `CERTIFICATE_ISSUED`, `CERTIFICATE_REPRINTED` and `CERTIFICATE_CANCELLED`, all in the `students` module.

## API

The routes are under `/api/v1/certificates/branches/:branchId`:

| Route | Permission | Body |
| --- | --- | --- |
| `GET /students/:studentId` | read | Returns the student, the amount due, `transcriptYears` (the years with a published annual result) and `blocked` (why each kind cannot be issued, or null) |
| `GET /certificates` | read | |
| `POST /certificates` | update | `{ kind, studentId, conduct?, purpose?, exam?, academicYearIds? }`. `kind` is `STUDENTSHIP`, `TESTIMONIAL` or `TRANSCRIPT`. `exam` is `{ name, year, board?, roll?, registrationNo?, result? }`. `academicYearIds` applies to transcripts only, and null means every published year |
| `POST /certificates/:issueId/print` | update | Returns the certificate and `duplicate` |
| `POST /certificates/:issueId/cancel` | approve | `{ reason }` |

## Screen

The page is **Students → Certificates** (`/certificates`). It has a branch selector and two tabs:

- **Issue certificate**: search for any student, choose the kind (studentship for an active student, otherwise testimonial; or transcript, where the years are ticked), fill in the form, issue it, then **Print now**.
- **Issued certificates**: search by number, verification code, student ID or name, filter by kind, print or print a duplicate, and cancel.
