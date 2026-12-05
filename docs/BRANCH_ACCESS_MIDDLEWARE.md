# Branch Access Middleware

## Purpose

Task 2.7 adds the server-derived branch-scope layer. It must run after `authenticate` and the matching `authorize` check, before validation, controller, service, or any Prisma query for a branch-owned resource.

```ts
router.get(
  "/branches/:branchId",
  authenticate,
  authorize("branches.read"),
  requireBranchAccess("branches.read", (request) => request.params.branchId),
  controller,
);
```

`createBranchScopeMiddleware(permission)` resolves and stores a `BranchScope` in `response.locals.branchScope`. Controllers/services can read it with `getAuthorizedBranchScope(response)` and must include the resulting scope in every Prisma query.

`requireBranchAccess(permission, resolveBranchId)` additionally validates a specific requested branch against that server-derived scope. A missing target branch gives `400 BRANCH_SCOPE_REQUIRED`; an inaccessible branch gives `403 BRANCH_ACCESS_DENIED` without disclosing whether the branch exists.

## Scope resolution

The repository checks the exact required permission through `UserRole -> RolePermission -> Permission`:

- a matching `UserRole` with `branchId: null` is a global grant for that permission and resolves `kind: "all"`;
- branch-scoped grants resolve only assigned `UserBranch` IDs; a role grant lacking the matching `UserBranch` assignment resolves no access.

This means a grant of one permission never supplies all-branch scope for another permission. The middleware neither trusts a JWT role/branch claim nor a frontend branch selector. It also does not replace entity ownership checks: services must query or validate the target record with the resolved branch scope to prevent IDOR.

No current business route is bound to this middleware because branch-owned business endpoints have not been implemented. New routes must use the documented middleware order.
