# Session and Refresh Lifecycle

## Token strategy

Task 2.4 uses a short-lived JWT access token and an opaque refresh token.

- Access token: returned in the JSON login/refresh response. The frontend should hold it in memory and send it as a bearer token after Task 2.5 introduces authentication middleware.
- Refresh token: random 48-byte token in a `HttpOnly`, `SameSite=Strict` cookie, scoped to `/api/v1/auth`. Only its SHA-256 hash is stored in `AuthSession`.
- CSRF token: random value in a non-HttpOnly same-site cookie and in the JSON response. Refresh and logout must provide the identical value in `X-CSRF-Token`.

Cookies use `Secure` automatically when `NODE_ENV=production`. HTTPS must be configured before a production deployment.

## Endpoints

| Endpoint | Purpose | CSRF required |
|---|---|---|
| `POST /api/v1/auth/login` | Verify password, create session, issue access token | No |
| `POST /api/v1/auth/refresh` | Rotate refresh token and issue a new access token | Yes |
| `POST /api/v1/auth/logout` | Revoke the current session and clear cookies | Yes |

## Rotation and revocation

Each successful refresh revokes the old `AuthSession` and creates a new session inside a Prisma transaction. A revoked, expired, missing, or inactive-user session returns `401 SESSION_INVALID`. Logout is idempotent: a missing refresh cookie still clears browser cookies and returns success after CSRF validation.

## Deployment and policy notes

Default expirations are 15 minutes for access tokens and 7 days for refresh tokens. Configure them with `AUTH_ACCESS_TOKEN_EXPIRES_IN` and `AUTH_REFRESH_TOKEN_EXPIRES_IN` after approval. The frontend/API topology must be confirmed before production: this baseline assumes same-site HTTPS deployment. Cross-site cookie authentication needs a separately reviewed cookie-domain, `SameSite`, and CSRF configuration.
