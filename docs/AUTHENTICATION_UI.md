# Authentication UI and Session Behavior

## Scope

Phase 3, Task 3.4 adds a validated `/signin` UI for the existing backend endpoints:

- `POST /api/v1/auth/login`
- `GET /api/v1/auth/session`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`

Signup, forgot-password, and reset-password API endpoints do not currently exist in the backend. Their routes remain informational placeholders and must not be presented as working workflows. Since 2026-12-01 the sign-in page no longer links to them; it says "Forgot your password or need an account? Ask an administrator."

## Session model

- The access token, user identity, and CSRF token are kept only in `AuthProvider` React memory.
- The refresh token is HTTP-only and remains managed by the backend cookie.
- No access token or refresh token is written to local storage, session storage, URL parameters, or persistent client state.
- Before the access token expires, the provider calls the CSRF-protected refresh endpoint and replaces the in-memory session material.
- A failed refresh clears TanStack Query cache and moves the UI to `expired`; the sign-in page displays a safe expiry message.
- Explicit sign-out calls the backend logout endpoint when in-memory CSRF material is available, then clears local session/query state.

## Session restoration

On application startup, the frontend calls `GET /api/v1/auth/session` with browser credentials. The backend validates the HTTP-only refresh cookie without rotating or extending it, returns a new short-lived access token and CSRF token, and sets the matching CSRF cookie for later refresh/logout requests.

The access token and CSRF token remain memory-only. Do not persist either token in browser storage. The session endpoint uses `Cache-Control: no-store` and returns only backend-derived user identity, permission codes, and active branch assignments for UI context.

Production requires same-site HTTPS frontend and API subdomains, such as `app.example.com` and `api.example.com`, plus an explicit API CORS allowlist for the frontend origin.

## Security boundary

The UI only handles user experience. The backend remains responsible for password verification, rate limiting, session validity, permissions, and branch scope. The form shows generic backend-safe authentication errors and does not reveal whether a particular account exists.
