# Password Change and Forced Change

## Scope

This is step 1 of user management. A signed-in user can change their own password. A user with a temporary or reset password (`User.mustChangePassword = true`) must change it before using anything else.

## Endpoint

`POST /api/v1/auth/password`. It requires authentication (bearer token), CSRF, and the auth rate limit.

```json
{ "currentPassword": "…", "newPassword": "…" }
```

The response is `200 { revokedSessions }`.

On success:
- the new bcrypt hash and `passwordChangedAt` are stored;
- `mustChangePassword` is cleared and any lockout is reset;
- **every other session of the user is revoked**, so other devices are signed out immediately, because access tokens are checked against the session on every request;
- the current session stays valid;
- the audit event `PASSWORD_CHANGED` (module `users`) is written, with only the number of revoked sessions.

Neither password is logged or audited.

| Situation | Error |
|---|---|
| Current password wrong | `400 CURRENT_PASSWORD_INCORRECT` (logged as a warning) |
| New password equals the current one | `400 PASSWORD_UNCHANGED` |
| New password fails the policy | `400` validation error with the reason, or `PASSWORD_TOO_WEAK` |
| Missing or wrong CSRF token | `403 CSRF_VALIDATION_FAILED` |

## Password policy (`backend/src/modules/auth/password-policy.ts`)

The policy follows NIST SP 800-63B: length counts, composition rules ("one capital, one symbol") are not used.
- At least **10 characters**, at most **72 bytes**. bcrypt ignores anything longer, so a longer value would be silently truncated.
- Not mostly spaces, and not one or two repeated characters.
- Not in a list of very common passwords (including local ones such as `bangladesh123`).
- Must not contain the user's email name or the last digits of their phone number.

The same policy will be used for admin-set temporary passwords and resets (user management, step 2). These are proposed defaults; confirm them with the client.

## Forced change

- While `mustChangePassword` is true, the `authenticate` middleware refuses every API with `403 PASSWORD_CHANGE_REQUIRED`. The exception is the password endpoint, which uses `authenticateAllowingPasswordChange`.
- Sign-in, session restore, refresh, and logout still work, because they do not use `authenticate`.
- The frontend shell redirects to `/account/password` until the password is changed. After a successful change it reloads the session and returns to the dashboard.
- The header has a **Change password** button for voluntary changes.

**Effect on the existing account:** the bootstrap Super Admin was created with a temporary password (`mustChangePassword = true`). After this change is deployed, that account is taken to the change-password page at the next sign-in or page load, and can continue once a policy-compliant password is chosen.

## Verified end to end (2026-11-16)

A temporary user was tested against the real app and database, then deleted. Audit writes were stubbed for this test only, because audit rows are append-only.

| Check | Result |
|---|---|
| Sign in | `mustChangePassword=true` |
| Another API before the change | `403 PASSWORD_CHANGE_REQUIRED` |
| Change without CSRF | `403 CSRF_VALIDATION_FAILED` |
| Weak password | `400` "This password is too common" |
| Wrong current password | `400 CURRENT_PASSWORD_INCORRECT` |
| Valid change | `200 { revokedSessions: 1 }` |
| The other device afterwards | `401` |
| Refresh | `mustChangePassword=false` |
| Old password | Refused |
| New password | Signs in |
