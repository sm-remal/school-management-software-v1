# CONTEXT.md — School Management System Education Family ERP

**Purpose:** Persistent project context and step-by-step operating guide for AI coding agents (Codex, Claude Code, Cursor, Gemini, etc.). Read this file and the project `Markajul_Furkan_README.md` before changing code.

**Project:** School Management System Education Family School Management Software  

---

## 1. Instructions for the AI Agent

Act as a senior software architect and senior full-stack engineer implementing a production-grade, multi-branch School ERP.

Before coding:
1. Inspect the repository, current branch, package manager, scripts, dependencies, environment examples, database schema/migrations, tests, and existing conventions.
2. Read this Root file, `Markajul_Furkan_README.md`, and the latest approved requirements document.
3. Identify what already exists. Do not recreate working features or replace architecture without a documented reason.
4. For the requested task, first provide a concise plan: scope, files, schema/API impact, authorization, tests, deployment impact, and risks.
5. Implement only the requested phase. Do not silently continue into unrelated modules.
6. Run relevant format, lint, type-check, tests, and build commands. Report actual results only.



### Mandatory Prisma ORM Usage Policy

For ALL database-related operations throughout the entire project, ALWAYS use Prisma ORM's built-in functions, methods, operators, utilities, and supported features through Prisma Client.

- Use any appropriate Prisma built-in method or feature depending on the requirements, including CRUD operations, filtering, sorting, pagination, aggregations, relations, nested queries, transactions, batch operations, and other Prisma-supported capabilities.
- Always prefer Prisma's native, type-safe API instead of writing manual database queries.
- Never use raw SQL, direct SQL statements, `$queryRaw`, `$executeRaw`, unsafe raw queries, direct database drivers, or alternative query builders.
- Use Prisma's generated types and follow Prisma's recommended patterns.
- Choose the most efficient and appropriate Prisma-supported approach for each database operation.
- Preserve existing business logic, data integrity, relationships, performance, and application functionality.

**Strict Requirement:** Before implementing any database operation, check whether Prisma already provides a built-in method, function, operator, or feature for that operation. If it does, you MUST use it. Do not reinvent or manually implement functionality that Prisma already supports.

If a requirement genuinely cannot be implemented using Prisma's supported features, explain the limitation and request approval before using an alternative approach.


### Non-negotiable rules
- Preserve existing functionality unless the user approves a change.
- Never delete/overwrite production data or run destructive migrations without explicit approval, verified backup, and rollback plan.
- Never commit secrets, credentials, production `.env`, private keys, or personal data.
- Never disable security controls just to make a test pass.
- Never trust frontend-supplied `branchId`, `userId`, role, fee, marks, salary, entity ownership, or approval status. Verify server-side.
- Enforce branch scope on every relevant read/write, search, report, export, upload, download, and background task.
- Never expose private uploads through unrestricted static URLs.
- Never use JavaScript floating-point arithmetic for money.
- Never invent unapproved fee, grading, payroll, accounting, approval, or document-numbering rules.
- Do not create microservices for individual modules. Use a modular monolith unless a documented requirement justifies otherwise.
- Do not assume Redis, Docker, root access, or persistent workers are available on cPanel.
- Do not add dependencies/services without explaining their purpose and checking host compatibility.

---

## 2. Project Overview and Source of Truth

This is an integrated School ERP for administrative, academic, financial, HR, communication, institutional-document, and website/CMS operations.

Current organization locations identified by the requirements:
1. Head Office
2. Mugda Campus
3. Narayanganj Campus
4. Uttara Campus
5. Banasree Campus
6. Mirpur Campus
7. Future branches must be addable without code changes.

### Requirement source hierarchy
1. Latest client-approved written requirement and signed-off clarifications.
2. Project `Markajul_Furkan_README.md` (consolidated functional requirement baseline).
3. Client screenshots locate related screenshots inside root holder - `Client-Screenshot` (evidence of visible screens, fields, controls, and sample outputs). These screenshots are important visual requirement references and must be inspected before implementing any related feature or module.
4. Approved technical decisions in this file.
5. Agent assumptions (must be labelled; never silently turn into business rules).

---

## 3. Selected Technology and Hosting Direction

### Frontend
- Next.js App Router + TypeScript
- Shadcn UI + Tailwind CSS
- React Hook Form + Zod for forms/validation
- TanStack Query for server state
- TanStack Table for complex tables
- Recharts for charts when useful
- Zustand only if shared client-side UI state is actually needed; Redux is not a default requirement.

### Backend
- Node.js + Express.js + TypeScript
- Versioned REST API, e.g. `/api/v1`
- PostgreSQL + Prisma ORM
- Zod request validation
- Structured logging (e.g. Pino), Helmet, explicit CORS allowlist, rate limiting
- OpenAPI/Swagger when the API surface is substantial

### Files, PDFs, tests
- Multer: multipart uploads
- Sharp: image decoding/processing, resizing, WebP conversion
- Backend-local persistent file storage (explicitly selected)
- HTML/CSS PDF rendering; use Playwright only after confirming cPanel browser/system dependency support
- Bengali font support (e.g. Noto Sans Bengali or Hind Siliguri); test PDF font embedding and print layout
- Vitest, Supertest, Playwright (if host/CI supports it), React Testing Library as appropriate

### Deployment target: cPanel
Intended deployment: Next.js Node application + Express Node application + PostgreSQL, subject to provider capabilities. Example subdomains could be `app.example.com` and `api.example.com`; actual domains are not yet confirmed.

---

## 4. Architecture Principles

### Modular monolith
One Express application with independent business modules. Do not create one server per module.

Recommended request flow:

`HTTP Request → Security/Request ID → Authentication → Permission → Branch Scope → Validation → Controller → Service → Data Access/Prisma → PostgreSQL`

Responsibilities:
- **Routes:** endpoint definitions and middleware order.
- **Controllers:** HTTP request/response handling only.
- **Services:** business workflows and rules.
- **Repositories/data access:** encapsulated reusable Prisma queries where useful.
- **Validation:** params, query, body, and upload metadata.
- **Permissions:** module/action permissions and branch scope.
- **Tests:** business rules, API behavior, and security boundaries.

Shared infrastructure should cover database, auth, RBAC, branch authorization, errors, logging, file storage, email/SMS adapters, PDF rendering, audit logs, pagination, and environment configuration.

Use consistent response/error formats, pagination, sorting/filter allowlists, and safe status codes. Never expose stack traces, hashes, reset tokens, session secrets, internal file paths, or credentials.

---

## 5. Multi-Branch Security — Critical

### Roles and scope
**System Admin (Head Office/global):** authorized organization-wide configuration, branch/user/role management, cross-branch access, branch-wise and consolidated reports, and oversight of transfers and sensitive actions.

**Branch Admin:** manages only assigned branch(es); cannot self-elevate, create System Admins, or alter global settings unless explicitly granted.

Possible operational roles include Accountant, Teacher, HR/Payroll, Exam Controller, Reception/Cashier, Student, and Parent. This list is not a final permission matrix; client approval is required.

### Mandatory rules
- Every branch-owned record must have a valid `branchId`/`branch_id`.
- Apply branch authorization server-side for every API, query, search, report, export, upload, download, and background job.
- Never rely on hidden frontend menus or a branch selector for security.
- Do not trust a client-provided `branchId`; derive/validate it against authenticated assignments and target entity.
- Default deny when permission or branch assignment is missing.
- Prevent IDOR: changing a record ID must not reveal another branch's record.
- Shared master data must distinguish global defaults from branch-specific overrides.
- System Admin may use an authorized all-branch scope; consolidated reports must not double count.
- Cross-branch student transfers need an approved workflow, historical ownership, and audit trail.
- Notices, SMS/email recipients, exports, and documents must respect branch scope.
- Audit role/branch changes, transfers, approvals, exports, and sensitive access attempts.

PostgreSQL Row-Level Security may be added as defense in depth if compatible with the connection model; it never replaces application authorization.

### Required security tests
- Mugda Branch Admin can read Mugda records.
- Mugda Branch Admin cannot read Narayanganj records by changing a URL/ID.
- Mugda Branch Admin cannot download another branch's private file.
- Missing branch assignment is denied.
- System Admin can access authorized consolidated reports.
- Transfers retain historical records and log ownership changes.
- Lists, details, searches, dashboards, exports, and jobs all enforce scope.

---

## 6. Functional Backend Module Catalogue

This is the proposed module catalogue, not a claim that every business rule is fully specified.

### Core system and access
- `auth`: login/logout, password reset, session lifecycle, security events
- `users`: user accounts and profiles
- `roles-permissions`: roles, permissions, assignments, authorization
- `branches`: branch lifecycle, contacts, assignments
- `system-settings`: global/branch settings
- `audit-logs`: sensitive action history
- `dashboard`: role- and branch-scoped summaries

### Student and admission
- `admissions`: application review, approval, enrollment
- `students`: profile, guardian/family, contacts, status, academic linkage
- `student-transfers`: branch transfer request, approval, history
- `student-leaves`: student leave, if confirmed
- `student-promotion`: academic year/class promotion

### Academic operations
- `academic-setup`: academic years/sessions, classes, sections, groups/streams, subjects
- `teachers`: teacher profiles and assignments
- `employees`: non-teaching staff profiles
- `syllabus`: session/class/subject syllabus
- `class-notes`: notes, attachments, availability
- `routines`: periods, breaks, class/teacher/room schedules
- `attendance`: student and employee attendance
- `shifts`: working days, off-days, start/end, late/early thresholds
- `holidays`: holiday records and applicability
- `leave-management`: teacher/staff leave
- `examinations`: exam setup/schedule, admit cards, seat plans
- `marks`: mark entry, verification, approval
- `results`: grading, GPA, merit list, report cards

### Finance and HR
- `fees`: fee categories/structure, invoices, collection, dues, installments, discounts, waivers, fines, receipts
- `fee-reports`: collection/due/concession/branch reports
- `accounts`: chart of accounts, vouchers, journals, ledger, cash/bank, financial reports
- `payroll`: salary structure, allowances, deductions, PF, payroll calculation
- `salary-payments`: disbursement, history, payslips

**Student Fee Management and General Financial Accounting are separate domains.** The fee-to-accounting posting policy must be approved before implementation.

### Communication
- `sms`: provider adapter, send jobs, delivery status/logs and bulk sms.
- `email`: transactional and bulk email
- `notifications`: in-app notifications
- `notices`: branch/global notices and publication
- `calendar`: academic events and holidays
- `communication-templates`: approved SMS/email templates

### Documents and files
- `file-management`: upload, metadata, access, replace, delete, retention
- `pdf-generator`: shared document rendering
- `id-cards`: student/teacher/staff cards
- `certificates`: certificate requests and issue
- `testimonials`: workflow and output
- `attestations`: request, approval, issue
- `transfer-certificates`: TC workflow and issue history
- `academic-transcripts`: transcript generation
- `document-requests`: shared application/approval flow where appropriate

### Website, reporting, administration
- `cms`: pages, menus, articles, banners, media, publication
- `reports`: academic, attendance, finance, HR, operations
- `exports`: CSV/Excel/PDF with permission and branch scope
- `support-tickets`: if approved in scope
- `system-logs`: operational/error logs, distinct from audit logs

Avoid duplicate modules when a shared service/workflow is sufficient. Keep ownership clear.

---

## 7. Recommended Backend Structure

Adapt this to the existing repository; do not force a rewrite.

```text
backend/
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
│
├── src/
│   │
│   ├── modules/
│   │   │
│   │   ├── auth/
│   │   ├── users/
│   │   ├── roles-permissions/
│   │   ├── branches/
│   │   ├── students/
│   │   ├── admissions/
│   │   ├── student-transfers/
│   │   ├── teachers/
│   │   ├── employees/
│   │   ├── academic-setup/
│   │   ├── syllabus/
│   │   ├── class-notes/
│   │   ├── routines/
│   │   ├── attendance/
│   │   ├── examinations/
│   │   ├── marks/
│   │   ├── results/
│   │   ├── student-promotion/
│   │   ├── fees/
│   │   ├── fee-reports/
│   │   ├── accounts/
│   │   ├── payroll/
│   │   ├── salary-payments/
│   │   ├── sms/
│   │   ├── email/
│   │   ├── notifications/
│   │   ├── notices/
│   │   ├── calendar/
│   │   ├── id-cards/
│   │   ├── certificates/
│   │   ├── testimonials/
│   │   ├── attestations/
│   │   ├── transfer-certificates/
│   │   ├── academic-transcripts/
│   │   ├── document-requests/
│   │   ├── file-management/
│   │   ├── pdf-generator/
│   │   ├── cms/
│   │   ├── reports/
│   │   └── dashboard/
│   │
│   ├── middlewares/
│   │   ├── globalErrorHandler.ts
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── branch-access.ts
│   │   ├── validate-request.ts
│   │   └── error-handler.ts
│   │
│   ├── utility/
│   │   ├── AppError.ts
│   │   ├── asyncHandler.ts
│   │   ├── auditLog.ts
│   │   ├── pagination.ts
│   │   ├── responseMessages.ts
│   │   ├── sendResponse.ts
│   │   └── uploader.ts
│   │
│   ├── lib/
│   │   └── prisma.ts/
│   │
│   ├── shared/
│   │   ├── database/
│   │   ├── storage/
│   │   ├── email/
│   │   ├── sms/
│   │   ├── pdf/
│   │   ├── logger/
│   │   ├── constants/
│   │   ├── errors/
│   │   └── utils/
│   │
│   ├── config/
│   ├── app.ts
│   └── server.ts
│
├── storage/
│   ├── uploads/
│   ├── temp/
│   └── quarantine/
│
├── tests/
│   ├── integration/
│   └── unit/
│
├── .env
├── package.json
└── tsconfig.json
```

Typical module files (create only when useful):

```text
students/
├── student.routes.ts
├── student.controller.ts
├── student.service.ts
├── student.validation.ts
└── student.interface.ts
```

---

## 8. Backend-Local File Storage — Explicit User Decision

The user selected backend-local storage for images and documents.

### Storage location
Use a persistent directory outside `public_html` and outside build/deployment output. Example only:

```text
/home/CPANEL_USERNAME/apps/markajul-erp/backend/storage/
├── uploads/
├── temp/
└── quarantine/
```

Configure the absolute root using environment variables. Never hard-code a cPanel username or server path.

### Suggested file organization

```text
uploads/
├── branches/
├── students/{branch-id}/profiles/
├── students/{branch-id}/documents/
├── teachers/{branch-id}/
├── employees/{branch-id}/
├── notices/{branch-id}/
├── certificates/{branch-id}/
├── testimonials/{branch-id}/
├── attestations/{branch-id}/
├── transcripts/{branch-id}/
├── payroll/{branch-id}/
└── general/
```

### Database metadata
Store metadata in PostgreSQL, not image/PDF binary data in ordinary records. Metadata should include file ID, branch ID when applicable, uploader ID, sanitized original name, random stored name, relative path, MIME type, extension, byte size, category, related entity type/ID, optional checksum, public/private classification, timestamps, and retention/deletion state if needed.

Store relative paths, not absolute server paths. Never send filesystem paths to the frontend.

### Upload/access rules
- Authenticate and authorize before upload.
- Derive/validate branch scope server-side.
- Validate size, extension allowlist, declared MIME, and actual file signature/content.
- Use random stored names; never trust user path/name.
- Reject executable/active-content files. Disable SVG unless secure sanitization/serving is explicitly designed.
- Decode/process images with Sharp; reject invalid images.
- Use temporary storage and clean up on success/failure.
- Serve private files through an authenticated API that checks file, branch, and entity permissions before streaming.
- Never expose the whole uploads directory via unrestricted `express.static`.
- Public website media requires a separate explicit public-media policy.
- Audit sensitive upload, replace, delete, and download operations.
- Prevent path traversal; resolve paths and verify they remain under storage root.
- Handle DB/filesystem inconsistency and orphan-file cleanup.
- Never delete an old file before replacement and database changes are safely completed.

### Backup
Back up PostgreSQL and the uploads directory. Keep a copy outside the cPanel server where possible. Test restoring both and preserve consistency between a DB snapshot and its corresponding files.

---

## 9. Security Baseline

- Use a modern password hashing algorithm and secure session lifecycle.
- Prefer secure HTTP-only same-site cookies when topology supports them; add CSRF protection as required for cookie auth.
- Validate all backend inputs.
- Enforce least-privilege RBAC and branch scope.
- Use explicit CORS allowlists; never wildcard CORS with credentials.
- Use Helmet and rate limits, especially for auth, reset, uploads, exports, and sensitive operations.
- Avoid secrets, stack traces, private paths, and sensitive personal data in logs.
- Restrict audit log access and prevent ordinary users from editing audit history.
- Reauthenticate/require approval for configured high-risk operations.
- Use Prisma safely; avoid unsafe raw SQL.
- Use foreign keys, constraints, unique indexes, and transactions.
- Keep dependencies updated, use HTTPS, and test backups/restores.
- PostgreSQL RLS, if used, is defense in depth only.

---

## 10. Business Rules Requiring Client

Do not invent or hard-code these:
1. Final roles and permission matrix.
2. Whether Student/Parent have separate portals or mobile apps.
3. Full online admission workflow, required documents, approval stages.
4. Official grading/GPA, subject weighting, optional/fourth-subject rules, report-card format.
5. Fee due dates, installments, fines, concessions, refunds, receipt cancellation, approval rules.
6. Chart of accounts and fee-to-accounting posting policy.
7. Payroll formula, PF, attendance thresholds, leave treatment, deductions, salary approval.
8. SMS/email providers, sender ID, top-up/payment, delivery callbacks, retry policy.
9. CMS pages, editor features, media and publication permissions.
10. Document templates, signatories, seals, serial numbers, approvals, issue history.
11. Legacy data migration scope and validation responsibility.
12. Global versus branch-specific academic settings, holidays, calendar, master data.
13. Bank integration/file format and salary disbursement.
14. Final branch codes, contact details, administrators.

For each unresolved item: record the question, affected modules/schema, safe options if helpful, obtain approval, document the decision, and add tests. Do not build irreversible behavior based on assumptions.

---

## 11. Financial and Academic Integrity

### Finance
- Use PostgreSQL Decimal/NUMERIC for money; never JS floating-point arithmetic.
- Currency and rounding rules must be approved.
- Use transactions for invoices, collection, refunds, voucher posting, payroll finalization, and ledger operations.
- Prevent duplicate payment processing using idempotency keys or unique transaction references.
- Do not silently edit/delete posted transactions; use approved reversal/correction flows.
- Keep student fee ledger distinct from general accounting ledger.

### Examination/results
- Make approved grading rules configurable and versioned.
- Record mark entry, modification, verification, and publication history.
- Restrict changes after publication.
- Test boundaries and optional/fourth-subject cases only after official rules are supplied.

### Payroll
- Version/effect-date salary structures and policies where needed.
- Attendance deductions, leave, PF, allowances, and approvals require client-approved rules.
- Lock/finalize payroll periods with traceable corrections.
- Use decimal arithmetic and audit sensitive changes.

---

## 12. Step-by-Step Development Roadmap

### Phase 0 — Repository and hosting discovery
Inspect codebase, package manager, scripts, current schema, routes, tests, cPanel capabilities, PostgreSQL/Node support, resources, and environment strategy. Deliver a repository audit and gap analysis.

### Phase 1 — Backend foundation
Express bootstrap, config validation, Prisma/PostgreSQL connection, centralized errors, structured logs, health endpoint, API versioning, request validation pattern, tests.

### Phase 2 — Identity and branch security
Branches, users, authentication, roles/permissions, user-branch assignments, authorization middleware, branch-scoped data access pattern, audit logs, cross-branch tests.

### Phase 3 — Student and academic foundation
Academic year/session, class/section/subject setup, teachers/employees, admissions, student profiles/enrollment, assignments. Student transfer only after policy approval.

### Phase 4 — Daily operations
Routines, periods, shifts, holidays, student/staff attendance, leave, syllabus, class notes.

### Phase 5 — Exams and results
Exam setup/schedule, admit card, seat plan, marks, verification, approved grading, results, report cards, tabulation, merit list, promotion.

### Phase 6 — Fees and accounting
Fee categories/structures, invoices, installments, collection, receipts, due, waivers/discounts/fines, refund/cancellation after approval; chart of accounts/vouchers and fee posting only after approval.

### Phase 7 — HR/payroll
Employee/teacher attendance integration, salary structures, approved calculations, approval/finalization, payslips, payment history.

### Phase 8 — Files and documents
Central file service, secure upload/download, Sharp processing, ID cards, PDF rendering, certificates, testimonials, attestation, TC, transcript. Approval/signature/serial rules require confirmation.

### Phase 9 — Communication and CMS
SMS/email adapters, templates/logs, notices, notifications, calendar, CMS, branch-scoped recipients.

### Phase 10 — Reports and dashboard
Branch-wise/consolidated reports, dashboard aggregates, CSV/Excel/PDF exports, permission checks, reconciliation tests.

### Phase 11 — Production hardening and cPanel deployment
Production config, cPanel start/build scripts, domains/HTTPS, persistent storage permissions, DB migrations/backups, uploads backup/restore, logs/monitoring, security/resource tests, rollback/release checklist.

Complete and verify each phase before moving to the next.

---

## 13. Definition of Done for Each Module

A module is not complete just because a screen or endpoint exists. It needs:
1. Approved scope and workflow.
2. Reviewed schema and migration.
3. Validation for body, params, query, and files.
4. Authentication, permission, and branch checks.
5. Service-layer business logic.
6. Consistent API response/error behavior.
7. Pagination/filter/sort for relevant lists.
8. Audit events for sensitive actions.
9. Unit tests for key business rules.
10. Integration tests for API and authorization.
11. Negative tests for invalid and unauthorized access.
12. Updated endpoint/field/permission/workflow docs.
13. No secrets or production data in source control.
14. Type-check, lint, tests, and build pass where configured.
15. Unknown rules remain documented as pending, not guessed.

---

## 14. AI Agent Workflow for Every Requested Task

**A. Understand:** Read relevant requirements; inspect current code/schema; identify dependencies and unresolved business rules.

**B. Plan:** State scope, files, migrations, endpoints, permissions/branch scope, tests, risks, assumptions.

**C. Implement:** Make small changes, reuse good patterns, keep scope limited, authorize before data access, use transactions where needed, avoid unnecessary dependencies.

**D. Verify:** Run available Prisma validation/generation/migration commands as appropriate, type-check, lint, unit/integration tests, and production build. Do not claim unexecuted commands passed.

**E. Report:** Summarize changes, files, schema/API impact, security, test results, required environment variables/manual steps, pending decisions, and next recommended phase. Do not auto-start the next phase.

---

## 15. First Task for a New AI Agent

**Do not generate every module or the complete Prisma schema immediately.** First perform a read-only repository/environment audit:
1. Inspect repository tree and current branch.
2. Identify frontend/backend structure and package manager.
3. Inspect package scripts and installed versions.
4. Inspect Prisma schema/migrations, if any.
5. Identify existing auth, user, branch, upload, and API implementations.
6. Identify route conventions and tests.
7. Check `.gitignore` and `.env.example` without exposing secret values.
8. List cPanel capabilities still needing provider confirmation.
9. Compare current implementation with this context and `Markajul_Furkan_README.md`.

Do not modify code during this initial audit unless explicitly asked.

---

## 16. Project Decision Log

| Decision | Status | Notes |
|---|---|---|
| Frontend | Selected | Next.js App Router + TypeScript + Shadcn UI |
| Backend | Selected | Node.js + Express.js + TypeScript |
| Database | Selected | PostgreSQL |
| ORM | Selected | Prisma |
| Architecture | Baseline recommendation | Modular monolith |
| Styling | Selected | Tailwind CSS + Shadcn UI |
| Validation | Recommended | Zod |
| Server state | Recommended | TanStack Query |
| File storage | Explicitly selected | Backend-local persistent storage |
| Image processing | Recommended | Sharp |
| Upload handling | Recommended | Multer |
| Deployment direction | Selected | cPanel; provider capabilities unverified |
| Redis/BullMQ | Conditional | Only if host supports it and workload needs it |
| Docker | Not assumed | Shared cPanel may not support it |
| Student/Parent portals | Pending | Client confirmation |
| Final role matrix | Pending | Client confirmation |
| Fee policy | Pending | Client confirmation |
| Grading/GPA | Pending | Client confirmation |
| Payroll rules | Pending | Client confirmation |
| Accounting integration | Pending | Client confirmation |
| SMS/email providers | Pending | Client confirmation |
| Document templates/signatories | Pending | Client confirmation |
| Production domains | Pending | Domain/hosting confirmation |

---

## 17. Quick Reference — Never Forget

1. Build a secure multi-branch School ERP, not a single-branch demo.
2. Use the selected stack: Next.js, TypeScript, Shadcn UI, Express.js, PostgreSQL, Prisma.
3. Use a modular monolith backend.
4. Enforce branch scope on every backend data path.
5. Keep student fees separate from general accounting.
6. Never invent financial, grading, payroll, approval, or document rules.
7. Keep files in persistent backend storage outside `public_html`.
8. Store file metadata/relative paths in PostgreSQL, not image binaries.
9. Deliver private files only after authorization.
10. Back up both PostgreSQL and uploads.
11. Verify cPanel Node, PostgreSQL, disk, process, and package support before production.
12. Work phase by phase; test and document every module.
13. Preserve existing functionality and production data.
14. Treat client-approved requirements as the source of truth.

---

**End of CONTEXT.md**  
**Project:** School Management System Education Family School Management ERP
