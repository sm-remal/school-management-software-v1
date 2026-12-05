# Authentication Middleware

## Purpose

Task 2.5 adds the reusable `authenticate` middleware in `src/middlewares/authenticate.ts`. Apply it before permission, branch-scope, validation, controller, or service middleware on every protected route.

The middleware requires exactly one `Authorization: Bearer <access-token>` credential. It verifies the JWT signature, expiry, token type, user ID, and session ID.

## Session-bound access tokens

Access JWTs contain a `sub` user ID and `sid` session ID. The middleware resolves the session with Prisma and permits access only when all of these conditions hold:

- token signature and expiry are valid;
- token type is `access`;
- the stored session belongs to the token user;
- the session is neither revoked nor expired;
- the user remains `ACTIVE`.

This makes logout and refresh-token rotation invalidate the old access token immediately, rather than waiting for its JWT expiration.

The resolved identity is stored in `response.locals.authenticatedUser`. Controllers/services may obtain it through `getAuthenticatedUser(response)` after `authenticate` has run.

## Scope boundary

Authentication proves user/session identity only. It does not authorize permissions, select a branch, or grant all-branch access. Those responsibilities remain for Tasks 2.6 and 2.7.
