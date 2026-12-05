# Repository Audit — School Management System Education Family ERP

**Audit date:** 2026-11-04 (Asia/Dhaka)  
**Repository branch:** `main`  
**Audit mode:** Read-only inspection of application code, configuration, dependencies, schema, migrations, and repository structure. This document is the only artifact created by the audit.  
**Sources of truth reviewed in full:** `backend/CONTEXT.md` and `Markajul_Furkan_README.md`.

## Executive Summary

The repository is an early backend foundation, not a working School ERP yet. It contains a small Express bootstrap, Prisma 7 configuration, a PostgreSQL client adapter, and a broad database design covering most requested domains. The database schema is syntactically valid and comprehensive at the design level, but almost all application modules are absent.

Only one HTTP endpoint currently exists: `GET /`. Authentication, authorization, branch scoping, request validation, error handling, audit logging, uploads, tests, and business APIs have not been implemented. The frontend project is also absent.

The next safe step is not to implement a business module. It is to complete a small backend-foundation task: validated environment configuration and a real application/database health lifecycle. After that task is reviewed, security middleware, error handling, tests, and identity/branch authorization should be completed incrementally.

Important audit conclusions:

- The schema contains **95 models** and **45 enums**, but schema presence is not completed functionality.
- Prisma validation and TypeScript no-emit type checking pass.
- The configured `test` script is a placeholder that always fails; no test directory or test framework exists.
- The repository has no frontend, domain modules, seed script, `.env.example`, persistent storage structure, API documentation, lint script, or deployment automation.
- The current `backend/CONTEXT.md` has a pre-existing uncommitted modification. It was treated as user-owned and was not changed.
- The custom integrity migration contains manually authored PostgreSQL functions and triggers. This conflicts with the current strict Prisma-only policy unless the project owner explicitly records an exception for database features Prisma cannot express.

## Audit Scope and Evidence

The audit inspected:

- Repository tree, tracked source files, branch, recent commits, and working-tree status.
- Root requirements, backend context, package manifest, lockfile, TypeScript and build configuration.
- All files under `backend/src`.
- Prisma schema and both migration files.
- Existing routes, middleware, utilities, database initialization, auth and branch-access scaffolds.
- Presence or absence of frontend, tests, modules, seed data, storage, environment examples, and deployment files.
- Dependency installation using `npm ls --depth=0`.
- Prisma schema using `prisma validate`.
- TypeScript source using `tsc --noEmit`.

Read-only verification results:

| Check | Result |
|---|---|
| Requirements/context read | Complete |
| Installed dependency tree | Pass |
| Prisma schema validation | Pass |
| TypeScript no-emit typecheck | Pass |
| Implemented route scan | Only `GET /` |
| Automated tests | Not available |
| Production build during this audit | Not run, to preserve read-only audit mode |
| Database mutation | None |

## 1. Existing Project Architecture

### 1.1 Repository layout

```text
Markajul-Furkan-Software/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   │   ├── 20261101113116_init/
│   │   │   └── 20261104120000_integrity_hardening/
│   │   ├── schema.prisma
│   │   └── migration_lock.toml
│   ├── src/
│   │   ├── config/
│   │   ├── lib/
│   │   ├── middleware/       # files exist but are empty
│   │   ├── utility/          # files exist but are empty
│   │   ├── app.ts
│   │   └── server.ts
│   ├── package.json
│   ├── package-lock.json
│   ├── prisma7.config.ts
│   ├── tsconfig.json
│   └── tsup.config.ts
├── Client-Screenshot/        # 73 reference images
├── Markajul_Furkan_README.md
└── docs/
    └── REPOSITORY_AUDIT.md
```

No frontend directory or frontend package exists. There is no `src/modules`, `tests`, `storage`, `prisma/seed.ts`, or `.env.example`.

### 1.2 Runtime architecture currently implemented

The implemented runtime is a minimal Express application:

```text
Node.js process
  └── Express app
      ├── CORS middleware
      ├── JSON/urlencoded parsers
      ├── cookie parser
      └── GET /
```

The intended modular-monolith flow from `CONTEXT.md` is not implemented yet:

```text
Request → security/request ID → authentication → permission → branch scope
        → validation → controller → service → Prisma → PostgreSQL
```

### 1.3 Existing source behavior

| Area | Current state | Assessment |
|---|---|---|
| `src/app.ts` | CORS, parsers, cookie parser, root test route | Minimal bootstrap only |
| `src/server.ts` | Starts HTTP listener | Database connection is commented out; success is logged without a real connection |
| `src/config/index.ts` | Reads `.env` values | No schema validation, type conversion, or required-value failure |
| `src/lib/prisma.ts` | Prisma 7 client with PostgreSQL adapter | Correct direction, but unused by running routes |
| Authentication middleware | Empty file | Not implemented |
| Authorization middleware | Empty file | Not implemented |
| Branch-access middleware | Empty file | Not implemented |
| Request validation | Empty file | Not implemented |
| Error handling | Two empty files | Not implemented; overlapping names need consolidation |
| Utilities | Empty scaffolds | Not implemented |
| Domain modules/routes | Absent | Not implemented |

### 1.4 Dependencies and scripts

Installed runtime dependencies include Express, Prisma Client, PostgreSQL adapter/driver, bcrypt, cookie parser, CORS, JSON Web Token, and `http-status`. Development dependencies include Prisma CLI, TypeScript, tsx, tsup, Node/Express types, and related type packages.

Current scripts:

| Script | Command | Assessment |
|---|---|---|
| `dev` | `tsx watch ./src/server.ts` | Suitable for local development |
| `build` | `tsup` | Basic production bundle |
| `start` | `node dist/server.js` | Valid only after build |
| `test` | Placeholder failure | No testing capability |

Missing scripts include explicit typecheck, lint, format, Prisma generate, migration status/deploy, seed, and real test commands.

The `include` and `exclude` properties in `package.json` do not configure TypeScript; they belong in `tsconfig.json` and are currently ineffective in `package.json`.

### 1.5 Intended architecture compared with reality

| Architecture requirement | Current repository |
|---|---|
| Express + TypeScript modular monolith | Express/TypeScript bootstrap exists; modules absent |
| Versioned REST API (`/api/v1`) | Not present |
| PostgreSQL + Prisma | Configured and schema exists |
| Zod validation | Dependency and implementation absent |
| Structured logging | Absent |
| Helmet and rate limiting | Absent |
| Explicit CORS allowlist | One environment-derived origin; not validated |
| OpenAPI/Swagger | Absent |
| Backend-local persistent storage | Decision documented; implementation/directories absent |
| Next.js frontend | Entirely absent |
| Automated testing | Absent |

## 2. Completed Features

“Completed” is used conservatively. A schema model or empty file is not counted as a completed feature.

### 2.1 Completed or substantially established

1. **Repository and backend package initialization**
   - Node/TypeScript backend package and lockfile exist.
   - ESM and tsup build configuration exist.

2. **Minimal HTTP application bootstrap**
   - Express application can parse JSON, urlencoded payloads, and cookies.
   - A CORS origin can be supplied through the environment.
   - A basic root response confirms the process is listening.

3. **Prisma 7 foundation**
   - PostgreSQL datasource and generated-client output are configured.
   - `@prisma/adapter-pg` is used to construct Prisma Client.
   - Prisma schema validates successfully.
   - Initial and integrity-hardening migration files exist.

4. **Broad data-model design**
   - Organization, branches, users, RBAC, academic setup, students, staff, attendance, routines, exams, fees, accounting, payroll, files, documents, communications, CMS, and audit entities are represented.
   - Monetary columns use Prisma `Decimal`/PostgreSQL numeric types.
   - Student fees and general accounting are modeled separately.
   - Many branch-owned records carry `branchId`.
   - Pending client decisions are marked in schema comments rather than silently hard-coded.

5. **Requirements baseline**
   - Consolidated functional requirements and technical context are detailed.
   - The repository includes all 73 client screenshot references.

### 2.2 Partially completed, not production-ready

- CORS exists but configuration validation and deployment topology handling are missing.
- Prisma Client exists but server startup does not actually connect or verify the database.
- Middleware and utility filenames exist but contain no implementation.
- The schema provides a strong design baseline, but no service layer uses it.
- Integrity migration provides database defense in depth, but its raw SQL policy status is unresolved.

## 3. Missing Features and Modules

### 3.1 Backend foundation gaps

- Validated and typed environment configuration.
- Health, readiness, and versioned API endpoints.
- Real database startup check and graceful shutdown.
- Request ID and structured logging.
- Helmet, rate limiting, payload limits, and proxy configuration.
- Central 404 and error handling.
- Standard success/error response envelope.
- Zod validation middleware.
- Pagination/filter/sort helpers.
- Test runner, integration-test setup, and fixtures.
- Linting/formatting and CI checks.
- OpenAPI documentation.

### 3.2 Identity, RBAC, and branch security gaps

- Login, logout, password hashing workflow, refresh/session lifecycle, and reset flow.
- Secure cookie or bearer-token strategy and CSRF decision.
- Authentication middleware.
- Permission middleware.
- Branch assignment and scope-resolution middleware.
- Default-deny behavior and IDOR protection.
- System Admin versus Branch Admin enforcement.
- Security-event and sensitive-action audit writes.
- Cross-branch negative tests.

### 3.3 Functional backend modules missing

No working routes/controllers/services exist for:

- Organization, branches, users, roles, permissions, settings.
- Admissions, students, guardians, enrollments, promotion, transfers, student leave.
- Academic years, classes, sections, groups, media, subjects, teacher assignments.
- Employees, departments, designations, shifts, leave.
- Calendar, holidays, periods, routines, syllabus, class notes.
- Student and employee attendance.
- Exams, schedules, marks, grading, results, report cards, admit cards, seat plans.
- Fee setup, policies, invoices, installments, collection, receipts, dues, waivers, reports.
- Chart of accounts, vouchers, ledger, financial statements, bank/cash books.
- Salary structures, payroll, payments, and payslips.
- Secure file storage/upload/download.
- ID cards, certificates, testimonials, attestations, TC, transcripts.
- SMS, email, campaigns, delivery logs, notifications, notice board.
- Website/CMS pages, menus, articles, banners, galleries, publication.
- Dashboards, exports, consolidated and branch reports.

### 3.4 Frontend gaps

- No Next.js project.
- No Tailwind/Shadcn setup.
- No authentication UI or protected layout.
- No role-aware navigation.
- No forms, tables, dashboards, reports, public website, or print views.
- No frontend validation, query layer, state handling, or tests.

### 3.5 Operations and delivery gaps

- No `.env.example` or deployment-variable documentation.
- No seed/initialization strategy for organization, branches, roles, or permissions.
- No backup/restore scripts or runbook.
- No persistent upload directories or permission checks.
- No cPanel deployment/restart instructions.
- No CI pipeline, release checklist, rollback plan, or monitoring strategy.

## 4. Database Schema Assessment

### 4.1 Strengths

- Prisma schema is syntactically valid.
- Domain coverage is unusually broad for the current implementation stage.
- UUID primary keys and explicit relations are used consistently.
- Decimal types are used for money and marks.
- Branch ownership is represented across most operational tables.
- RBAC, sessions, password resets, files, audit logs, and integration configuration are modeled.
- Historical concepts exist for enrollment chains, transfers, mark history, payroll snapshots, and document reissues.
- Important unresolved rules are labeled `PENDING-CLIENT`.

### 4.2 Current migration state in the repository

The repository has:

1. An initial schema migration.
2. An integrity-hardening migration containing 6 PostgreSQL functions, 46 triggers, 27 `ALTER TABLE` statements, 19 unique indexes, and one replaced index.

The hardening migration attempts to enforce global-null uniqueness, current/active record uniqueness, branch-reference consistency, financial/date checks, timetable conflict prevention, role/branch assignment consistency, and append-only audit logs.

### 4.3 Risks and gaps

1. **Strict Prisma policy conflict**
   - The current `CONTEXT.md` prohibits raw SQL/direct database statements and requires approval when Prisma cannot implement a requirement.
   - The integrity migration is manually authored PostgreSQL SQL with functions and triggers.
   - Prisma schema syntax cannot represent several of these constraints, so a technical exception may be reasonable, but the current policy requires explicit approval and a documented decision.
   - Until that decision is recorded, future agents may remove, duplicate, or unintentionally conflict with these database objects.

2. **Schema is ahead of approved workflows**
   - Ninety-five models were created before most workflows and client policies were finalized.
   - This increases the chance of migration churn when grading, fee, payroll, accounting, document, or portal decisions are approved.
   - Future schema changes should be limited to the active module and reviewed before migration.

3. **No application-level data-access pattern**
   - Prisma is configured, but no repository/service code demonstrates branch-safe queries or transactions.
   - Database constraints are defense in depth; they cannot replace API permission and branch filters.

4. **No seed or bootstrap data**
   - There is no controlled method to create the organization, branches, initial System Admin, roles, and permissions.
   - Official branch codes and administrators remain client decisions.

5. **No database integration tests**
   - Relations, transactions, uniqueness, branch triggers, audit immutability, fee allocation, voucher balancing, and migrations have no repeatable automated tests.

6. **Pending policies remain correctly unresolved**
   - Number formats, online admission workflow, grading, fee rules, accounting posting, payroll, bank files, SMS provider, and global-versus-branch settings are not approved.
   - These should remain configurable or unimplemented until approved.

### 4.4 Database recommendation

- Retain Prisma Client as the only application data-access API.
- Before further schema work, obtain an explicit decision on whether migration-only SQL is permitted for features Prisma schema cannot express.
- Add migrations only for the currently approved small task/module.
- Add database-backed integration tests before building high-risk finance, exam, payroll, and cross-branch workflows.
- Never use `db push` as a production deployment process; use reviewed migrations and backup/rollback procedures.

## 5. Security and Multi-Branch Authorization Gaps

### 5.1 Critical gaps

| Risk | Current evidence | Required resolution |
|---|---|---|
| No authentication | `authenticate.ts` is empty; no auth routes | Implement session/token lifecycle and negative tests |
| No authorization | `authorize.ts` is empty | Permission codes and default-deny middleware |
| No branch scope | `branch-access.ts` is empty | Derive allowed scope from authenticated assignments |
| IDOR exposure | No protected endpoints exist yet, but no reusable guard exists | Scope every detail/list/write/export query server-side |
| No input validation | Validation middleware is empty; Zod absent | Validate body, params, query, and files |
| No error boundary | Both error-handler files are empty | Consolidate to one typed error pipeline |
| No audit writes | Audit utility is empty | Record role/branch changes, approvals, exports, security events |
| No upload controls | Upload utility is empty | Private storage, signature/MIME/size checks, authorized streaming |

### 5.2 Additional security gaps

- Environment variables are not validated at startup.
- JWT-related environment keys use the misspelling `SECRETE`, increasing configuration error risk.
- Password/JWT packages are installed but not used.
- Cookie parser is enabled without an approved secure cookie and CSRF strategy.
- CORS uses one unvalidated environment value; no multi-origin parser or production fail-closed behavior exists.
- Helmet, rate limiting, request IDs, structured/redacted logs, and sensitive endpoint throttling are absent.
- JSON and urlencoded parsers have no explicit size limits.
- No HTTPS/proxy-awareness configuration exists for cPanel/reverse-proxy deployment.
- Server startup logs a successful Prisma connection even though `$connect()` is commented out.
- No graceful shutdown disconnects Prisma or the HTTP server.
- No tests cover unauthorized, cross-branch, direct-ID, export, or file-download attempts.

### 5.3 Required multi-branch pattern

Each future endpoint should follow this order:

```text
authenticate
→ resolve permission
→ resolve allowed branch scope from UserBranch/UserRole
→ validate request
→ query with branch scope included in Prisma where-clause
→ verify referenced entities belong to the same allowed scope
→ execute transaction when needed
→ audit sensitive outcome
```

Client-provided `branchId`, role, owner, price, marks, approval state, or salary values must never be trusted as authority.

## 6. cPanel Deployment Compatibility Risks

| Area | Risk | Required discovery/action |
|---|---|---|
| Node runtime | TypeScript/tsup target is `esnext`; local types target a very new Node release | Confirm exact cPanel Node versions and choose a supported explicit target |
| Native bcrypt | `bcrypt` may require compatible prebuilt binaries or build tools | Test install/build on the actual host; consider only an approved compatible alternative if necessary |
| Prisma runtime | Prisma 7 and generated client/engine must work on host architecture | Test `prisma generate`, migration deploy, and runtime connection on staging |
| PostgreSQL connectivity | Host may restrict outbound database connections/TLS | Confirm provider, SSL requirements, IP allowlisting, pooling, and connection limits |
| Working directory | `.env` loading depends on `process.cwd()` | Confirm cPanel application root and startup command; use validated deployment paths |
| Environment management | No `.env.example` or variable contract | Add safe example and deployment checklist without secrets |
| Build/start lifecycle | Only generic build/start scripts exist | Document install, generate, migrate, build, start, restart, and rollback order |
| Persistent files | Required storage directories do not exist | Confirm durable path outside `public_html`, permissions, quota, and backup |
| Reverse proxy | No `trust proxy`, cookie-domain, HTTPS, or proxy-header decision | Configure only after actual topology is known |
| Process lifecycle | No readiness endpoint or graceful shutdown | Add health/readiness and SIGTERM/SIGINT handling |
| Logging | Console logs only; no rotation/redaction | Select host-compatible structured logging and retention |
| Background work | No persistent worker capability confirmed | Keep SMS/email jobs simple until cPanel cron/worker support is verified |
| PDF generation | Browser dependencies may not be installable | Verify Playwright/Chromium support before selecting it |
| Backup/restore | No runbook for DB plus uploads | Define coordinated backup, off-host copy, and restore test |
| Frontend hosting | Next.js frontend does not exist and cPanel Node topology is unknown | Confirm separate app/subdomain/process support before implementation |

## 7. Recommended Step-by-Step Development Roadmap

### Delivery rules for every phase

1. Work on one small task at a time.
2. Before implementation, state scope, planned changes, affected files, schema/API impact, permissions, tests, deployment impact, risks, assumptions, and pending client decisions.
3. Do not begin the next task automatically.
4. Obtain approval for business rules and any schema migration.
5. Preserve working behavior and user-owned changes.
6. Use Prisma Client for application database operations.
7. Finish each task with typecheck, relevant tests, build, and an evidence-based report.

### Phase 0 — Repository and decision baseline

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 0.1 Repository audit | Establish current state and gaps | None | This document |
| 0.2 Resolve Prisma migration policy | Decide whether migration-only SQL is allowed for unsupported constraints | Owner approval | Recorded technical decision; no ambiguous policy |
| 0.3 Hosting discovery | Confirm Node, PostgreSQL, storage, process, cron, browser, and resource support | cPanel/provider information | Hosting capability matrix |
| 0.4 Client-decision register | Track unresolved roles, grading, fees, payroll, accounting, integrations, documents | Client input | Approved/pending decision log |

Complete Task 0.2 before changing the existing custom migration strategy. Task 0.3 may remain pending while local foundation work proceeds, but deployment-sensitive dependencies must not be selected prematurely.

### Phase 1 — Backend foundation

| Task | Objective | Dependencies | Likely affected files | Expected outcome |
|---|---|---|---|---|
| 1.1 Configuration contract | Validate and type required environment values | None | `src/config/index.ts`, `.env.example` | Fail-fast startup without exposing secrets |
| 1.2 Prisma lifecycle and health | Real DB connect/readiness/disconnect behavior | 1.1 | `src/lib/prisma.ts`, `src/server.ts`, health route | Honest liveness/readiness signals |
| 1.3 Error and response foundation | One error class, async wrapper, 404/error middleware, response envelope | 1.1 | existing middleware/utility files | Consistent safe API errors |
| 1.4 Request validation pattern | Add Zod and validation middleware | 1.3 | `validate-request.ts`, shared schemas | Reusable typed request validation |
| 1.5 Security middleware | Helmet, request limits, request ID, explicit CORS parser, rate-limit baseline | 1.1, hosting topology notes | `app.ts`, config, middleware | Safer default HTTP surface |
| 1.6 Structured logging | Request/application logs with redaction | 1.1 | shared logger, app/server | Searchable logs without secrets |
| 1.7 Test/tooling baseline | Real test runner, Supertest, typecheck/lint/test scripts | 1.2–1.5 | package files, `tests/` | Repeatable automated quality gate |
| 1.8 API versioning/docs shell | `/api/v1`, health routes, OpenAPI decision | 1.3 | routes/app/docs | Stable API entry point |

Each task should be reviewed separately. Do not bundle all Phase 1 tasks into one change.

### Phase 2 — Identity, RBAC, branch security, and audit

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 2.1 Approved permission catalogue | Define module/action codes without inventing role policy | Client-approved matrix | Stable permission vocabulary |
| 2.2 Bootstrap strategy | Safely create organization, branches, initial admin, roles | Official branch/admin data | Idempotent, reviewed initialization path |
| 2.3 Password authentication | Login, hashing, lockout baseline, security logging | 1.x, 2.2 | Tested login without leaking account state |
| 2.4 Session/refresh lifecycle | Issue, rotate, revoke, expire sessions | Cookie/token decision | Secure logout and session management |
| 2.5 Authentication middleware | Resolve current user/session | 2.3–2.4 | Protected endpoint identity |
| 2.6 Permission middleware | Default-deny RBAC checks | 2.1, 2.5 | Reusable action authorization |
| 2.7 Branch-scope middleware/service | Resolve global versus assigned branch access | 2.5–2.6 | Server-derived branch scope |
| 2.8 Audit service | Append redacted sensitive events | 2.5–2.7 | Traceable security/admin changes |
| 2.9 Security integration tests | Same-branch allow, cross-branch deny, missing assignment deny | 2.5–2.8 | Required security acceptance tests |

### Phase 3 — Frontend foundation

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 3.1 Next.js workspace | Create selected Next.js/TypeScript/Tailwind structure | Hosting direction | Buildable frontend app |
| 3.2 UI system | Add Shadcn conventions, typography, Bengali font plan | 3.1 | Consistent accessible UI baseline |
| 3.3 API/query client | Typed API boundary and TanStack Query setup | Phase 1 API conventions | Central request/error handling |
| 3.4 Authentication UI | Login/logout/session-expiry behavior | Phase 2 | Working secure sign-in flow |
| 3.5 Protected shell/navigation | Role/permission-aware layout and branch selector | Phase 2 | Authorized application shell |
| 3.6 Frontend tests | Component and route-guard baseline | 3.1–3.5 | Repeatable UI quality gate |

Hidden menus are usability only; backend authorization remains mandatory.

### Phase 4 — Organization, academic masters, and people foundation

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 4.1 Organization/branch management | Branch CRUD/status under System Admin | Phase 2, official branch data | Controlled branch lifecycle |
| 4.2 Academic years | Manage sessions/current year per branch | 4.1 | Valid academic-period setup |
| 4.3 Class/section/shift masters | Establish class structures and capacity | 4.2 | Branch-scoped academic structure |
| 4.4 Subject/group/medium masters | Configure approved academic masters | Client clarification where needed | Reusable academic catalogue |
| 4.5 Departments/designations/employees | Establish staff records | 4.1 | Branch-scoped employee directory |
| 4.6 Teacher profiles/assignments | Link teachers to class/section/subject | 4.2–4.5 | Valid teaching assignments |

For each task, implement backend, authorization tests, and the minimal corresponding frontend before proceeding.

### Phase 5 — Admissions, students, guardians, and enrollment

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 5.1 Admission field/workflow approval | Finalize online/offline requirements | Client decision | Approved workflow specification |
| 5.2 Admission application | Draft/submit/review API and UI | 5.1, Phase 4 | Audited branch-scoped applications |
| 5.3 Student and guardian profiles | Create/search/update core profiles | 5.2 | Authoritative student records |
| 5.4 Enrollment | Assign year/class/section/roll safely | 5.3, Phase 4 | One valid active enrollment |
| 5.5 Student listing/search | Authorized filters and pagination | 5.3–5.4 | Branch-safe operational list |
| 5.6 Promotion | Versioned year-to-year enrollment transition | Approved promotion policy | Traceable promotion workflow |
| 5.7 Cross-branch transfer | Request/approve/complete with history | Approved transfer policy, audit | No duplicate active enrollment; retained history |

### Phase 6 — Daily academic and attendance operations

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 6.1 Calendar/holidays | Branch/global events and applicability | Global-vs-branch decision | Reliable holiday source |
| 6.2 Periods and routines | Conflict-safe class/teacher timetable | Phase 4 | Regular routine management |
| 6.3 Substitute routines | Date-specific substitute workflow | 6.2 | Audited substitutions |
| 6.4 Student attendance | Daily entry, holiday warning, reports | 5.4, 6.1 | Unique branch-safe attendance |
| 6.5 Employee attendance | Staff attendance and absentee data | 4.5, 6.1 | Payroll-ready attendance facts |
| 6.6 Leave management | Student and employee requests/review | Approved leave rules | Traceable leave records |
| 6.7 Syllabus/class notes | Authorized content and attachments | Secure file service dependency noted | Classroom content management |

### Phase 7 — Exams, marks, and results

Do not start calculation tasks until grading/GPA, weighting, pass, optional/fourth-subject, and publication rules are approved.

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 7.1 Exam types/setup | Configure exams by year/class | Phase 4 | Exam master records |
| 7.2 Subject schedule | Dates, times, marks components | 7.1 | Valid exam schedule |
| 7.3 Admit cards/seat plans | Prepare print datasets and plans | 7.2, file/PDF capability | Authorized exam outputs |
| 7.4 Marks entry lifecycle | Draft, submit, verify, lock, history | Approved marks rules | Audited marks workflow |
| 7.5 Grading configuration | Version approved scales/bands | Client approval | Testable grading source |
| 7.6 Result calculation | Deterministic transaction-safe calculation | 7.4–7.5 | Saved result snapshot |
| 7.7 Publication/report cards | Publish/withhold and generate output | 7.6 | Controlled result access |
| 7.8 Tabulation/reports | Summary and complete outputs | 7.6 | Reconciled academic reports |

### Phase 8 — Student fees

Do not start until due dates, installments, fines, waivers, refunds, cancellation, currency, and rounding policies are approved.

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 8.1 Fee categories/structures | Approved branch/year/class fee setup | Policy approval, Phase 4 | Versioned fee basis |
| 8.2 Student fee policy | Full/half/fixed/percentage concessions | Approval rules | Audited individual policy |
| 8.3 Invoice generation | Transactional, idempotent invoices | 8.1–8.2 | Correct student charges |
| 8.4 Installments/fines | Apply only approved formulas | 8.3 | Traceable schedules/charges |
| 8.5 Collection/receipts | Idempotent Decimal-based payment workflow | 8.3 | Reliable receipts and allocations |
| 8.6 Reversal/refund | Correction without silent deletion | Approved policy | Full transaction history |
| 8.7 Fee reports | Collection, dues, ledger, audit reports | 8.3–8.6 | Reconciled branch reports |

### Phase 9 — General accounting

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 9.1 Chart of accounts approval | Finalize account structure/cost centers | Client/accountant approval | Approved accounting design |
| 9.2 Fiscal years/opening balances | Controlled opening process | 9.1 | Auditable starting balances |
| 9.3 Voucher drafts | Payment/receive/journal/contra entry | 9.1–9.2 | Balanced draft vouchers |
| 9.4 Posting/reversal | Immutable posted workflow | 9.3 | Traceable ledger |
| 9.5 Fee posting integration | Implement only approved mapping | 8.x, explicit approval | No double posting |
| 9.6 Financial reports | Trial balance, statements, cash/bank, ledger | 9.4 | Reconciled outputs |

### Phase 10 — Payroll and HR completion

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 10.1 Salary components/structures | Configure approved additions/deductions/PF | Payroll approval | Versioned structures |
| 10.2 Employee assignments | Effective-dated salary assignment | 10.1 | Historical salary source |
| 10.3 Payroll calculation | Decimal-based attendance-aware snapshot | Attendance + approved formulas | Reproducible payroll run |
| 10.4 Approval/finalization | Lock periods and audit approvals | 10.3 | Controlled payroll lifecycle |
| 10.5 Payslips/payments | Generate payslip and payment history | File/PDF capability, bank decision | Authorized payroll outputs |

### Phase 11 — Secure files and institutional documents

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 11.1 Storage configuration | Durable root, temp/quarantine, path safety | cPanel discovery | Safe local storage contract |
| 11.2 Upload validation | Size, extension, signature, image decoding | 11.1 | Rejected active/invalid content |
| 11.3 Authorized download | Branch/entity checks before streaming | Phase 2 | No public private-file paths |
| 11.4 File replacement/deletion | Transactional metadata/filesystem workflow | 11.2–11.3 | No premature deletion/orphans |
| 11.5 PDF rendering foundation | Bengali fonts and print verification | Host capability | Reusable renderer |
| 11.6 ID cards | Approved front/back layouts | 11.5 | Student/staff card outputs |
| 11.7 Document workflows | Certificate/testimonial/attestation/TC/transcript one type at a time | Approved templates/signatories/numbering | Audited issue history |

Each document type is a separate task; do not implement all document types together.

### Phase 12 — Communications, notices, calendar integration, and CMS

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 12.1 Provider interfaces | Define SMS/email adapters without vendor lock-in | Provider approval | Testable adapter contracts |
| 12.2 Templates | Approved messages and variable validation | 12.1 | Safe reusable templates |
| 12.3 Recipient resolution | Branch-safe student/guardian/employee targeting | Phase 2 + domain data | No cross-branch leakage |
| 12.4 Delivery lifecycle | Queue/send/callback/retry only as hosting supports | Provider + cPanel capability | Traceable messages |
| 12.5 Notices/notifications | Audience and publication rules | Phase 2 | Branch/global notice board |
| 12.6 CMS pages/menus | Draft/publish website content | Publication approval | Managed public pages |
| 12.7 Articles/banners/gallery | Secure public-media policy | File service | Controlled media content |

### Phase 13 — Reports, dashboards, exports, and production hardening

| Task | Objective | Dependencies | Expected outcome |
|---|---|---|---|
| 13.1 Report catalogue | Approve definitions and reconciliation source | Implemented domains | No ambiguous metrics |
| 13.2 Branch dashboards | Permission-scoped aggregates | Domain data | Accurate branch views |
| 13.3 Consolidated dashboards | Prevent double counting across branches | 13.2 | Head Office visibility |
| 13.4 CSV/Excel/PDF exports | Authorized, bounded, audited exports | File/report services | Safe operational exports |
| 13.5 Performance review | Index/query/pagination/load tests | Real workloads | Measured performance |
| 13.6 Security review | Auth, IDOR, branch, upload, rate-limit tests | Full application | Documented findings/fixes |
| 13.7 cPanel staging | Install/build/migrate/start/HTTPS/storage tests | Hosting confirmed | Reproducible staging release |
| 13.8 Backup/restore drill | Restore PostgreSQL plus matching uploads | Staging | Verified recovery process |
| 13.9 Production release | Approved checklist, backup, rollback, monitoring | All acceptance criteria | Controlled production launch |

## 8. Next Recommended Implementation Phase

### Recommended next task: Phase 1, Task 1.1 — Configuration Contract

This is intentionally one small task, not the whole backend foundation.

**Scope**

- Define all required backend environment variables.
- Validate them at process startup.
- Convert numeric/duration-like settings into safe typed values where appropriate.
- Fail clearly when required configuration is missing or malformed.
- Add a secret-free `.env.example`.
- Preserve the currently configured environment-key names unless a backward-compatible migration is approved.

**Planned files, after approval**

- `backend/src/config/index.ts`
- `backend/.env.example`
- `backend/package.json` and lockfile only if an approved validation dependency is added
- Focused configuration tests under a new `backend/tests/unit/config/` location

**Not included**

- Authentication or JWT implementation.
- Database schema changes or migrations.
- Business modules.
- CORS redesign, Helmet, logging, or rate limiting.
- Frontend work.

**Dependencies/decisions**

- Confirm whether the existing misspelled `JWT_*_SECRETE` keys must remain temporarily for compatibility or can be renamed to `JWT_*_SECRET`.
- No unresolved fee, grading, payroll, accounting, or document business rule is needed.

**Expected result**

- The application cannot start with an unsafe or incomplete environment.
- Configuration consumers receive typed, validated values.
- Developers and cPanel operators have a safe variable template without credentials.
- Existing runtime behavior remains otherwise unchanged.

**Verification planned**

- Unit tests for valid, missing, and malformed configuration.
- TypeScript no-emit typecheck.
- Existing build.
- Confirmation that no secret value is written to source or logs.

No implementation phase should begin until the project owner approves this next task.

## Final Audit Position

The repository has a strong requirements baseline and a wide schema design, but it is still at the backend-bootstrap stage. The safest delivery strategy is to harden the foundation, complete identity/branch security, establish the frontend shell, and then implement one end-to-end domain task at a time. Financial, grading, payroll, accounting, communication-provider, and institutional-document rules must remain pending until approved.

This audit made no application-code, schema, migration, configuration, dependency, or database changes.
