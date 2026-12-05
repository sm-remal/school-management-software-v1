# Protected Application Shell

## Scope

Phase 3, Task 3.5 establishes the protected dashboard UI boundary. It does not add a business dashboard, branch selector, role matrix, or client-side authorization rules.

## Routes

- `/` redirects to `/dashboard`.
- `/dashboard` is composed inside the `(dashboard-group)` route group.
- An authenticated in-memory session renders the dashboard shell.
- An anonymous or expired in-memory session is redirected to `/signin`.
- A successful sign-in replaces `/signin` with `/dashboard`.
- Sign-out calls the backend logout endpoint through the existing auth provider, clears query cache/session memory, and redirects to `/signin`.

The dashboard route contains no sensitive server-rendered data. The client route gate is an experience safeguard only; Express authentication, permission, and branch-scope middleware remain the authorization source of truth for every API request.

## Navigation and authorization boundary

`features/dashboard/navigation.ts` supports optional `requiredPermissions` for future menu entries. The backend login and refresh contracts currently expose only `id`, `name`, and `mustChangePassword`; they do not expose roles or permissions. Therefore the shell intentionally renders only the non-privileged Overview entry.

Do not show privileged entries or infer a role from user name, branch, or frontend state. When an approved backend endpoint returns the current user's permission keys, those values may drive navigation visibility for usability only. Backend authorization must still be enforced for the target APIs.

## Session limitation

The access token and CSRF token are intentionally memory-only. Because the current backend CSRF cookie scope prevents a safe silent refresh after a full browser reload, `/dashboard` redirects to sign-in after reload until the backend/frontend session-restoration contract is approved.

## Component boundary

- `app/(dashboard-group)` contains only layout and route composition.
- `features/dashboard/components/dashboard-home.tsx` is a Server Component.
- `features/dashboard/client/protected-dashboard-shell.tsx` is a Client Component because it reads auth state, performs navigation, and provides sign-out interaction.
