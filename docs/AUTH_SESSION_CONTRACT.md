# Auth Session and Current-User Contract

## Endpoint

`GET /api/v1/auth/session` restores a browser session after a frontend reload.

- The browser sends the existing HTTP-only `markajul_refresh` cookie using `credentials: "include"`.
- The endpoint validates the session but does not rotate or extend the refresh token.
- A new short-lived access token and synchronized CSRF token are returned only in the JSON response.
- The CSRF value is also set as the API-origin `markajul_csrf` cookie so future refresh/logout requests can use the memory-held header value.
- The response is `Cache-Control: no-store`.
- Missing, expired, revoked, inactive, or unavailable sessions return the standard `401 SESSION_INVALID` response.

## Response data

```ts
{
  user: { id, name, mustChangePassword },
  permissionCodes: string[],
  globalPermissionCodes: string[],
  assignedBranches: [{ id, code, name, isDefault }],
  accessToken: string,
  csrfToken: string,
  refreshExpiresAt: string
}
```

`permissionCodes`, `globalPermissionCodes`, and `assignedBranches` are backend-derived UI context. `globalPermissionCodes` contains only permissions granted by a global role link, and enables UX to avoid showing organization-wide administration controls to branch-scoped users. They may hide or show navigation for usability, but they are never authorization proof. Every protected backend API must continue to authenticate, authorize, and enforce its permission-specific branch scope.

## Deployment constraints

The frontend request uses credentialed CORS. Production must use HTTPS and an explicit CORS allowlist. This cookie model requires same-site frontend and API origins, such as `app.example.com` and `api.example.com`; unrelated sites will not receive `SameSite=Strict` cookies.
