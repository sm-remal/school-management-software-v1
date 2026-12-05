# Password Authentication Baseline

## Implemented in Task 2.3

`POST /api/v1/auth/login` accepts an email address or phone number in `identity` and a password. The endpoint validates input, applies a stricter login rate limit, verifies bcrypt password hashes, and safely records failed or successful login state through Prisma Client.

Successful credential verification currently returns a minimal user identity and `session.status: "pending"`. It does not issue a token, cookie, or session. Session creation, rotation, expiration, and logout are explicitly deferred to Task 2.4.

## Account protection baseline

- Unknown identities, wrong passwords, missing password hashes, inactive accounts, and locked accounts all receive the same `401 AUTHENTICATION_FAILED` response.
- A bcrypt comparison is performed even for unknown identities to reduce account-enumeration timing differences.
- After `AUTH_MAX_FAILED_ATTEMPTS` consecutive failures, the account is locked for `AUTH_LOCKOUT_DURATION_MS`.
- Defaults are 5 failures and 15 minutes. These are deployment configuration values, not approved institutional policy; they must be reviewed before production.
- A successful password check resets the failure count and clears any expired lock value.
- An expired lock starts a fresh consecutive-failure cycle.
- Passwords, hashes, tokens, and identity values are not written to application logs.

## Password change

See [PASSWORD_CHANGE.md](PASSWORD_CHANGE.md) for the change-password endpoint, the password policy, and the forced change for temporary passwords.

## Known limits and next tasks

No audit-log database write is made yet; security events are structured application logs until Task 2.8 adds the audit service. Authorization and branch access are not established by login and remain default-deny until Tasks 2.5–2.7.
