# Teacher Profiles and Teaching Assignments

## Phase 4, Task 4.6 scope

- **Teacher profile:** qualification and specialization for employees of type `TEACHER`, stored in `TeacherProfile` and edited through the Employee API/form. See [EMPLOYEES.md](EMPLOYEES.md).
- **Teaching assignment:** which teacher teaches which subject in which section for an academic year (`TeacherAssignment`). This is the base for class routines, marks entry, and teacher-wise reports.

No schema or migration change was needed.

## Teaching assignment API

| Endpoint | Required permission | Purpose |
|---|---|---|
| `GET /api/v1/teacher-assignments/branches/:branchId?sectionId=&employeeId=&academicYearId=` | `academic-setup.read` | List assignments. `sectionId` or `employeeId` is required (section view or teacher-wise view). |
| `GET /api/v1/teacher-assignments/branches/:branchId/teachers` | `academic-setup.read` | Active `TEACHER` employees for assignment dropdowns (id, employee number, name only), so assigners do not need full `employees.read`. |
| `POST /api/v1/teacher-assignments/branches/:branchId` | `academic-setup.create` | Body `{ sectionId, subjectId, employeeId }`. |
| `DELETE /api/v1/teacher-assignments/branches/:branchId/:assignmentId` | `academic-setup.update` | Remove an assignment. |

Every endpoint authenticates the user, checks the permission, and validates the branch against the server-derived branch scope. Changes write audit events under `academic-setup` (`TEACHER_ASSIGNED`, `TEACHER_ASSIGNMENT_REMOVED`) with readable snapshots (year, class, section, subject code, teacher).

## Rules

- The **academic year is derived from the section** on the server and is never accepted from the client.
- The section must belong to the branch and be active, and its academic year must be active.
- The subject must belong to the branch, be active, and be **assigned to the section's class for that academic year** (Class subject assignment).
- The employee must belong to the branch, be active, and have type `TEACHER`.
- A reference from another branch is reported the same as a missing one (`NOT_FOUND`) so IDs from other branches are not confirmed.
- The same teacher cannot be assigned twice to the same subject in the same section and year.

| Situation | Error |
|---|---|
| Invalid section, subject, or teacher | `422 TEACHER_ASSIGNMENT_CONTEXT_INVALID`, `details.fields: [{ field, reason }]` with reasons `NOT_FOUND`, `INACTIVE`, `NOT_ASSIGNED_TO_CLASS`, `NOT_A_TEACHER` |
| Same teacher already assigned | `409 TEACHER_ASSIGNMENT_EXISTS` |
| Assignment from another branch (IDOR) | `404 TEACHER_ASSIGNMENT_NOT_FOUND` |
| Changing a teacher with assignments to staff (Employee API) | `409 EMPLOYEE_HAS_TEACHING_ASSIGNMENTS` |

The database trigger `TeacherAssignment_branch_refs_check` remains the last line of defense for branch consistency.

## Class teacher

Each section has at most one class teacher (`Section.classTeacherId`). No schema or migration change was needed.

| Endpoint | Required permission | Purpose |
|---|---|---|
| `PUT /api/v1/sections/branches/:branchId/:sectionId/class-teacher` | `academic-setup.update` | Body `{ employeeId }` sets the class teacher; `{ employeeId: null }` removes it. |

Section list responses include `classTeacher: { id, employeeNo, fullName, status } | null`.

- Assigning requires an active section in an active academic year, and an active `TEACHER` employee of the same branch.
- Removing is always allowed, even for an inactive section or teacher, so records can be tidied up.
- Setting the same teacher again is a no-op (no write, no audit event).
- The class teacher does not need a teaching assignment in that section.
- Audit events under `academic-setup`: `SECTION_CLASS_TEACHER_ASSIGNED` and `SECTION_CLASS_TEACHER_REMOVED`, with the previous and new teacher.
- Deactivating the employee keeps them as class teacher (shown as "inactive"); changing them to staff is blocked.

| Situation | Error |
|---|---|
| Section from another branch (IDOR) | `404 SECTION_NOT_FOUND` |
| Inactive section or teacher, not a teacher, or teacher from another branch | `422 SECTION_CLASS_TEACHER_INVALID`, `details.fields: [{ field, reason }]` with reasons `INACTIVE`, `NOT_FOUND`, `NOT_A_TEACHER` |
| Changing a class teacher to staff (Employee API) | `409 EMPLOYEE_IS_CLASS_TEACHER` |

The `Section_branch_refs_check` database trigger remains the last line of defense for branch consistency.

**Frontend:** the Sections page (Academics → Sections) has a **Class teacher** column. Users with `academic-setup.update` choose the teacher from a dropdown on active sections; choosing "Not assigned" removes it. Others see the name only.

## Frontend

`/teacher-assignments` (Academics → Teacher assignments), visible with `academic-setup.read`. Select branch, academic year (current by default), class, and section; each subject assigned to the class is listed with its assigned teachers. Users with `academic-setup.create` pick a teacher and click **Assign**; users with `academic-setup.update` can **Remove** (with confirmation).

## Decisions and pending client confirmation

- **More than one teacher per subject is allowed**, matching the schema (useful for co-teaching or Hifz groups). Confirm with the client whether a subject should have exactly one teacher per section.
- Removing an assignment deletes the row (it has no status field); the audit log keeps the history. Routines and marks will reference teachers directly, not the assignment row.
- Deactivating an employee keeps their existing assignments (shown as "inactive") so the year's history is preserved; new assignments require an active teacher.
- **One teacher may be class teacher of more than one section.** Confirm with the client whether a teacher should be class teacher of only one section per academic year.
- Timetable conflict checks are not part of this slice.
