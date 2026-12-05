# Security Integration Tests

Task 2.9 adds `backend/tests/integration/security-access.test.ts`. It executes the real Express middleware order with injected repository doubles, so the authorization boundary is tested without connecting to or changing a PostgreSQL database.

The covered chain is:

```text
Bearer access token
→ authenticate
→ authorize("branches.read")
→ requireBranchAccess("branches.read")
→ protected handler
```

Coverage includes:

- assigned Mugda branch access is allowed;
- changing the branch ID to Narayanganj is denied without resource details;
- a role grant with no valid `UserBranch` assignment is denied;
- a global grant for the same permission resolves all-branch scope for a consolidated endpoint;
- missing permission stops before branch-scope lookup;
- malformed or inactive access credentials stop before both permission and branch checks.

Run this suite with `npm run test:security-integration` from `backend`.

These tests verify middleware composition. Once real branch-owned modules and a test database lifecycle are available, their endpoint tests must additionally prove that every list, detail, write, export, upload, and download Prisma query applies the resolved branch scope to prevent IDOR.
