# Initial Bootstrap Runbook

## Purpose

Task 2.2 supplies a controlled, idempotent initializer for the organization, branches, approved permission catalogue, explicitly configured roles, and one initial administrator. It uses Prisma Client transactions only.

It has not been run against any database by this implementation task.

## Required approvals before execution

Confirm all of the following before a database write:

- official organization name, legal name, code, and contact details;
- final branch names, codes, contacts, and Head Office designation;
- the role-to-permission grants in the bootstrap manifest;
- initial administrator identity, branch assignments, and role scope;
- a temporary initial password delivery method;
- backup and rollback plan for the target database.

The shipped example has placeholder names and illustrative role grants. It is not an approved production configuration.

## Safe workflow

1. Copy `backend/prisma/bootstrap.example.json` to `backend/prisma/bootstrap.json`.
2. Replace all placeholder values with approved information. The real file is ignored by Git.
3. Validate without connecting to or changing the database:

   ```powershell
   $env:BOOTSTRAP_CONFIG_PATH = "prisma/bootstrap.json"
   npm run bootstrap:validate
   ```

4. Review the manifest and take a verified database backup.
5. In a secure shell, set `BOOTSTRAP_CONFIG_PATH`, a temporary `BOOTSTRAP_ADMIN_PASSWORD` of at least 12 characters, and `BOOTSTRAP_CONFIRM=INITIALIZE_MARKAJUL_FURKAN`.
6. Run `npm run db:seed` once.
7. Sign in through the future authentication flow, require the administrator to change the temporary password, and record the execution in the release log.

## Idempotency and safety behavior

- Organizations, branches, permissions, roles, role permissions, user-branch links, and matching role links are created with Prisma upserts.
- An existing administrator password is never replaced. A temporary password is set only when the matching user lacks a password hash.
- Existing initial-admin role scope that conflicts with the manifest causes the transaction to stop for manual review.
- The bootstrap does not delete roles, permissions, branch assignments, role assignments, users, or other data.
- Every database write is within one Prisma transaction; a failure rolls back the transaction.

## Limits

This task does not implement login, authorization middleware, branch-scope middleware, audit writes, or production role policy. Those belong to later Phase 2 tasks.
