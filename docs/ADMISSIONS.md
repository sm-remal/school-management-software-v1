# Admissions, Students, Guardians and Enrollment

## Phase 5 scope (Tasks 5.2–5.5)

This slice covers the offline admission workflow, student and guardian profiles, enrollment with section and roll, and the student list. It follows the defaults the project owner approved on 2026-11-15 (see "Approved defaults" below). Promotion (5.6) and cross-branch transfer (5.7) are not part of this slice.

Migration `20261115140000_admission_student_profile` is additive only. It adds:
- the `ResidentialStatus` enum;
- on `Student`: `fullNameBn`, `residentialStatus`, `isHifz`, and `legacyStudentNo` (unique per branch);
- on `Admission`: `applicantNameBn`, `fatherPhone`, `motherPhone`, `guardianRelation`, `residentialStatus`, `isHifz`, and `documentChecklist`.

## Permissions

New catalogue modules are `admissions` and `students`, plus a new `approve` action.

| Code | Allows |
|---|---|
| `admissions.read` | View applications |
| `admissions.create` | Record a new application |
| `admissions.update` | Edit a submitted application, cancel an application |
| `admissions.approve` | Approve or reject an application |
| `students.read` | View the student list and profiles |
| `students.create` | Enroll an approved applicant (creates the student) |
| `students.update` | Edit profile, guardians, section and roll |

The bootstrap manifest grants these permissions to roles that already hold `employees.read`. Run `npm run db:seed` after pulling. Users of these pages also need `academic-setup.read` to load years, classes and sections.

## Workflow

```
SUBMITTED ──approve──▶ APPROVED ──enroll──▶ ENROLLED
    │                      │
    ├──reject / cancel─────┴──▶ REJECTED / CANCELLED
```

- An application is created as `SUBMITTED` and numbered `APP-YY-NNNN`, per branch and per academic-year start year.
- Only a `SUBMITTED` application can be edited.
- Rejecting requires remarks.
- Enrolling an approved application happens in **one transaction**:
  1. The application is claimed (`APPROVED` → `ENROLLED`), so two clerks cannot enroll it twice.
  2. A student number `BRANCHCODE-YY-NNNN` is generated, for example `MUGDA-26-0001`. It is also used as the admission number.
  3. The student record is created.
  4. Guardians are created or reused (see below).
  5. An `ACTIVE` enrollment is created with an optional section and roll.
- Numbers come from `NumberSequence` through an atomic upsert, so concurrent requests never receive the same number.

### Enrollment rules

- The academic year and class must still be active, and the section must belong to that class and year and be active.
- A roll number requires a section and is unique within the section and year (`409 ENROLLMENT_ROLL_TAKEN`).
- **A full section only warns.** The response includes `warnings: ["SECTION_CAPACITY_EXCEEDED"]`; the enrollment is still created.
- **Mid-year admission is allowed.** The enrollment starts on the admission date (default today, Asia/Dhaka), or on the first day of the year for an early admission. A date after the year ends is rejected (`422 ADMISSION_DATE_OUTSIDE_YEAR`).
- The database index `Enrollment_one_active_per_student_key` still guarantees one active enrollment per student.

### Birth registration number

Optional, 17 digits, and stored **encrypted**. Within a branch, a number already used by a student or by another open application is rejected. See [FIELD_ENCRYPTION.md](FIELD_ENCRYPTION.md) for storage, masking, and the required `DATA_ENCRYPTION_KEY`.

### Applicant photo

Optional. On enrollment it becomes the student's photo (same file, not copied). On rejection or cancellation it is deleted. See [FILE_STORAGE.md](FILE_STORAGE.md#applicant-photo-admission-applications).

### Guardians

- The application records father, mother, and one **primary guardian** (relation, name and phone; required). The primary guardian is the SMS contact.
- If the primary guardian is the father or mother, it is merged into that entry instead of being stored twice.
- A guardian with the **same phone and name in the branch** is reused rather than duplicated. This lets siblings share one guardian record, which is useful for sibling discounts later.
- Every student keeps at least one primary guardian. Making another guardian primary moves the flag (`409 STUDENT_PRIMARY_GUARDIAN_REQUIRED` otherwise).
- Editing a guardian's name or contact also changes it for that guardian's other children. The form says so.

## API

| Endpoint | Permission | Purpose |
|---|---|---|
| `GET /api/v1/admissions/branches/:branchId` | `admissions.read` | Paginated list. Query: `page`, `pageSize`, `search` (name, application no., phone), `status`, `academicYearId`, `appliedClassId`. |
| `GET /api/v1/admissions/branches/:branchId/:admissionId` | `admissions.read` | One application. |
| `POST /api/v1/admissions/branches/:branchId` | `admissions.create` | Create. Required: `applicantName`, `dateOfBirth`, `gender`, `guardianName`, `guardianPhone`, `academicYearId`, `appliedClassId`. |
| `PATCH /api/v1/admissions/branches/:branchId/:admissionId` | `admissions.update` | Edit a submitted application. |
| `POST …/:admissionId/approve` | `admissions.approve` | Body `{ remarks? }`. |
| `POST …/:admissionId/reject` | `admissions.approve` | Body `{ remarks }` (required). |
| `POST …/:admissionId/cancel` | `admissions.update` | Body `{ remarks? }`. |
| `POST …/:admissionId/enroll` | `students.create` | Body `{ sectionId?, rollNumber?, admissionDate? }`. Returns `{ admission, student, warnings }`. |
| `GET …/:admissionId/photo` | `admissions.read` | Applicant photo |
| `PUT …/:admissionId/photo` | `admissions.create` | Multipart field `photo`; only while submitted or approved |
| `DELETE …/:admissionId/photo` | `admissions.update` | Remove the applicant photo; only while submitted or approved |
| `GET /api/v1/students/branches/:branchId` | `students.read` | Paginated list. Query: `search` (name, Bangla name, student ID, previous ID, student or guardian phone), `status`, `gender`, `residentialStatus`, `isHifz`, `academicYearId`, `classId`, `sectionId`. The year, class and section filters use the active enrollment. |
| `GET /api/v1/students/branches/:branchId/:studentId` | `students.read` | Profile with guardians and enrollment history. |
| `PATCH /api/v1/students/branches/:branchId/:studentId` | `students.update` | Update the profile. `fullName` is a single name field. |
| `POST …/:studentId/guardians` | `students.update` | Add a guardian `{ name, phone, relation, email?, occupation?, address?, isPrimary? }`. |
| `PATCH …/:studentId/guardians/:guardianId` | `students.update` | Update guardian details, relation, or primary flag. |
| `PATCH …/:studentId/enrollment` | `students.update` | `{ sectionId?, rollNumber? }` on the active enrollment. Moving to another section clears the old roll unless a new one is given. Returns `{ student, warnings }`. |

Every endpoint authenticates the user, checks the permission, and validates the branch against the server-derived scope. Records from another branch return `404` (`ADMISSION_NOT_FOUND`, `STUDENT_NOT_FOUND`).

### Errors

| Code | Meaning |
|---|---|
| `422 ADMISSION_REFERENCE_INVALID` | Year, class, group, medium, or section is missing, inactive, or from another branch (`details.fields`) |
| `409 ADMISSION_STATUS_INVALID` | Action not allowed in the current status (includes concurrent double approval or enrollment) |
| `409 ENROLLMENT_ROLL_TAKEN` | Roll already used in the section |
| `422 ENROLLMENT_SECTION_INVALID` / `ENROLLMENT_ROLL_REQUIRES_SECTION` | Invalid section, or roll without a section |
| `409 STUDENT_NO_ACTIVE_ENROLLMENT` | No active enrollment to change |
| `409 STUDENT_LEGACY_NO_EXISTS` | Previous-system ID already used in the branch |
| `409 STUDENT_GUARDIAN_EXISTS` / `404 STUDENT_GUARDIAN_NOT_FOUND` | Guardian already linked, or not linked to this student |

### Audit

- Under `admissions`: `ADMISSION_CREATED`, `ADMISSION_UPDATED`, `ADMISSION_APPROVED`, `ADMISSION_REJECTED`, `ADMISSION_CANCELLED`, `ADMISSION_ENROLLED`.
- Under `students`: `STUDENT_ADMITTED`, `STUDENT_UPDATED`, `STUDENT_GUARDIAN_ADDED`, `STUDENT_GUARDIAN_UPDATED`, `STUDENT_ENROLLMENT_UPDATED`.

Profile and guardian updates record **which fields changed**, not the personal values.

## Frontend

The sidebar has a **Students** group.
- **Admissions** (`/admissions`): filters and search, a paginated list, a "New application" form, and an application panel. The panel has Edit, Approve, Reject (with remarks), Cancel, and **Enroll student** (section, roll, admission date). Enrolling shows the new student ID and any capacity warning.
- **Students** (`/students`): filters for year, class, section, status, residential status, Hifz, and search. Opening a student shows:
  - the current enrollment, where section and roll can be set;
  - the profile, which can be edited;
  - guardians, which can be added or edited, including which one is primary;
  - the enrollment history.

## Approved defaults (2026-11-15)

| # | Decision |
|---|---|
| 1 | Offline admission only; online admission later |
| 2 | Application → Approve → Enroll (no separate review step) |
| 3 | Approver: Branch Admin (`admissions.approve`) |
| 4 | Test or interview result in remarks only |
| 5 | Admission fee does not block enrollment until the fee module |
| 6–8 | Student ID `BRANCHCODE-YY-NNNN`, also the admission number; application `APP-YY-NNNN` |
| 9 | Previous-system student ID stored (`legacyStudentNo`) |
| 10 | Mandatory: name, date of birth, gender, class, guardian name and phone |
| 11 | Bangla name stored |
| 12 | Birth registration number stored encrypted; NID later |
| 14 | Documents as a checklist only |
| 16 | Residential status stored |
| 17 | Only "Hifz student" (yes/no) for now |
| 18–19 | Father, mother, primary guardian; siblings share guardian records |
| 20–23 | Manual roll, unique per section; section can be assigned later; full section warns; mid-year admission allowed |

The branch codes are full names (`MUGDA`, `NARAYANGANJ`, …), so IDs look like `MUGDA-26-0001`. Shorter IDs such as `MUG-26-0001` need shorter branch codes.

## Deferred

| Item | Reason |
|---|---|
| NID | Not yet requested for students; can use the field-encryption utility |
| Guardian photos, scanned documents | Student photos are done (see [FILE_STORAGE.md](FILE_STORAGE.md)); guardians and documents reuse that foundation later |
| Online admission form | Approved as a later step |
| Student status changes (TC, left) | Done, see [TRANSFERS.md](TRANSFERS.md); "inactive" is not requested |
| Removing a guardian link | Not requested; add if needed |
| Institution type (Madrasah Boys / VIP / Girls / School …) | Waiting for client confirmation. The proposed design links it to `Class`, so student data does not change when it is added. |
| Promotion (5.6), cross-branch transfer (5.7) | Done, see [PROMOTION.md](PROMOTION.md) and [TRANSFERS.md](TRANSFERS.md) |
