# Field Encryption (sensitive identifiers)

## Scope

Application-level encryption at rest for sensitive identifiers. It is used for the **birth registration number** of applicants and students, and (since 2026-12-02) the **NID and bank account number** of employees. Guardian and student NIDs are still not collected.

Code: `backend/src/utility/fieldEncryption.ts`.

## Design

| Concern | Decision |
|---|---|
| Algorithm | AES-256-GCM (authenticated). A fresh random 12-byte IV is used for every write, so the same number never produces the same ciphertext. |
| Stored format | `v1:<iv>:<tag>:<ciphertext>` (base64url parts). The version prefix allows a future key rotation. |
| Duplicate checks | A keyed HMAC-SHA256 "lookup hash" of the normalized value, scoped by purpose (`birth-registration`). Exact-match queries work without decrypting or storing the plain number. |
| Keys | One secret, `DATA_ENCRYPTION_KEY`. Separate encryption and lookup sub-keys are derived from it with HKDF-SHA256, so the two keys are never the same. |
| Failure | A wrong key or tampered value fails GCM authentication and returns `500 FIELD_DECRYPTION_FAILED`, never garbage data. |

## Configuration

`DATA_ENCRYPTION_KEY` is **required**. The backend refuses to start without a valid 32-byte base64 key. Generate one with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- Use a different key for each environment (development, staging, production).
- **Back the production key up securely** (for example in the hosting control panel's secret storage and an offline copy). If the key is lost, encrypted values cannot be recovered.
- **Never change the key once data exists.** Doing so makes every stored value unreadable. Rotation needs a planned re-encryption job, which the `v1` format prefix is designed for.
- The key is redacted from logs (`data_encryption_key`), as are `birthCertificateNo` fields.

## Employee NID and bank account number

Added on 2026-12-02 ([EMPLOYEES.md](EMPLOYEES.md#nid-and-bank-account)).

- `Employee.nationalId` and `Employee.bankAccountNo` hold ciphertext.
- `Employee.nationalIdHash` holds the NID lookup hash (purpose `employee-national-id`) with a unique index, so one NID belongs to one employee.
- The API shows the full numbers only to users who may change the employee; everyone else sees the last four digits (`maskIdentifier`).
- `nationalId` and `bankAccountNo` are also on the audit redaction list.

## Birth registration number

- Accepted as **17 digits**; spaces and dashes typed by users are removed. An empty value clears it.
- Columns:
  - `Admission.birthCertificateNo` and `Student.birthCertificateNo` hold the ciphertext.
  - `birthCertificateHash` holds the lookup hash.
  - `Student` has a unique `(branchId, birthCertificateHash)` index. `Admission` has a plain index on the same pair.
- Migration: `20261115170000_birth_certificate_encryption`.

| Where | What the API returns |
|---|---|
| Single application (`GET …/admissions/…/:admissionId`) and write responses | Full number |
| Application list | Masked, for example `•••••••••••••2345` |
| Student profile (`GET …/students/…/:studentId`) | Full number |
| Student list | Not included |
| Audit log | Never. Only the field name appears in `changedFields`. |

### Duplicate rules (within a branch)

| Situation | Error |
|---|---|
| A student already has the number | `409 ADMISSION_BIRTH_CERTIFICATE_ENROLLED` (includes the student ID), on application create, update, or enroll |
| Another submitted or approved application has the number | `409 ADMISSION_BIRTH_CERTIFICATE_PENDING` (includes the application number) |
| Editing a student to a number another student has | `409 STUDENT_BIRTH_CERTIFICATE_EXISTS` |

Checks are scoped to the branch, so a number used in another branch is not confirmed. A cross-branch check would belong to the approved transfer workflow (Task 5.7). When an application is enrolled, its ciphertext is copied to the student unchanged, and the database unique index catches a concurrent duplicate.

## Not covered

- Guardian and student NIDs: use the same utility with its own purpose label when those fields are approved.
- Key rotation tooling.
- Database-level encryption (Neon encrypts storage at rest). This feature protects values from anyone who can read the database or its backups but does not have the key.
