# Security review (13.6), 2026-11-24

## Scope

This review was read-only first; then the findings were fixed. It covered:

- **Supply chain:** dependencies, `npm audit`, install scripts, and traces of the malicious remote force-push.
- **Authorization and branch isolation:** every `*.routes.ts` and its service.
- **Authentication and sessions:** login, refresh, CSRF, CORS, headers and logging.
- **Files and data:** uploads, downloads, raw SQL, mass assignment, encryption, and CSV and HTML output.

## Summary

- **No cross-branch data access (IDOR) was found.** Every branch-scoped service checks that the entity it loads belongs to the branch in the URL.
- **Already sound:** login, CSRF, CORS, file storage, encryption and output encoding were already sound.
- **Main problem:** privilege escalation in user management. It is now fixed.

## Findings and fixes

| # | Severity | Finding | Fix |
| --- | --- | --- | --- |
| 1 | High | An admin with `users.update` could reset the password of, suspend, or edit the email or phone of an account **more powerful than their own**. This included the System Admin, and the temporary password came back to the actor, so it allowed a full takeover | `assertManageable` now also requires every permission the target holds, where the grant applies, to be held by the actor (`USER_TARGET_STRONGER`). It applies to reset password, status, profile, branches, role revoke and employee link |
| 2 | Medium | `setBranches` and `revokeRole` skipped the "organization-wide and outside-branch accounts are managed organization-wide" check | Both now call `assertManageable` |
| 3 | Medium | There was no `trust proxy`. Behind a reverse proxy, or when an office shares one IP, every client shared one rate-limit bucket. Twenty bad logins blocked login and refresh for everyone, and a refresh 429 logged users out | New `TRUST_PROXY` setting. Login is limited per client **and** account, with a wider cap of 50 per client. Refresh and logout get their own limit of 300. The global limit is counted per session token for signed-in requests. The frontend retries a refresh that fails with 429 or a network error, and logs out only on 401/403 |
| 4 | Medium | Anyone knowing an email or phone could keep that account locked (5 failures, from anywhere) | Per-client failures (`AUTH_MAX_FAILED_ATTEMPTS`, 5) block only that client for that account. The account itself locks only after `AUTH_ACCOUNT_LOCK_ATTEMPTS` (20) failures from all clients |
| 5 | Low-Med | A user with `users.update` could unlink their own employee record and approve their own leave, or link themselves to a teacher's record | Changing your own employee link is refused (`USER_SELF_CHANGE`) |
| 6 | Low-Med | A stolen refresh token was not detected, and a login could be kept alive forever by refreshing | Sessions carry `familyId` and `familyStartedAt` (migration `20261125090000_session_family`). Reusing a rotated token more than 30 seconds after rotation revokes the whole login. A login lasts at most `AUTH_SESSION_MAX_LIFETIME` (30 days) |
| 7 | Low | The Next.js pages sent no security headers, so login could be framed (clickjacking) | `next.config.ts` adds `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` and HSTS, and removes `X-Powered-By`. This was checked on a running build |
| 8 | Low | `sharp` 0.34 had known libvips, libheif and librsvg vulnerabilities, and uploaded images are decoded with it | Upgraded to `sharp` 0.35.5. Only sharp's own platform packages changed in the lockfile |
| 9 | Low | Temporary passwords never expired | Login refuses a temporary password older than `AUTH_TEMPORARY_PASSWORD_TTL` (72 hours) with `TEMPORARY_PASSWORD_EXPIRED` |
| 10 | Low | The dummy bcrypt hash (cost 12) revealed which accounts exist when `BCRYPT_SALT_ROUNDS` ≠ 12 | The dummy hash is now made with the configured cost |
| 11 | Low | Cookies were `Secure` only when `NODE_ENV=production` | Cookies are also `Secure` whenever `APP_URL` is `https://` |
| 12 | Low | JWT verification did not pin the algorithm | Tokens are signed and verified with `HS256` only |
| 13 | Low | The CSV formula guard missed a leading space, a newline and full-width signs | The guard was widened in both CSV helpers (results and attendance) |
| 14 | Info | Unicode direction overrides were kept in uploaded file names | They are stripped. The display name only; the stored extension was always set by the server |

## Not changed (accepted or deferred)

- **`prisma` → `effect` (npm audit, high):**
  - It is only used by Prisma's CLI config loader, not at runtime.
  - The suggested fix downgrades to Prisma 6. Wait for a Prisma 7 patch.
- **`shadcn` → `minimatch` (moderate):** a development tool, not shipped.
- **Office files:** they are checked by searching for the expected ZIP entry names, not by parsing the ZIP. PDFs are stored as uploaded. Both are served only as downloads (`attachment`, sandbox CSP, nosniff). A full ZIP parser or a PDF sanitiser needs a new dependency.
- **Concurrent image decodes:** there is no limit, beyond the upload rate limit. Revisit once the server size is known.
- **Unused JWT settings:** `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` and `JWT_REFRESH_SECRET` are still validated so existing `.env` files keep working. A comment in `config/index.ts` says the `AUTH_*` values are the ones used.
- **Rate-limit store:** the stores are in memory. They reset on restart and are not shared between processes. That is fine for one cPanel process; use a shared store if the app ever runs as several.
- **Full script CSP for the frontend:** not added yet; it needs testing with Next.js. The headers above already stop framing.

## Supply chain

- **No trace of the malicious force-push payload:** no `init` files, no `node init` scripts, no `eval`, `new Function` or `child_process` in the sources, and no hidden long lines. The only long lines are Tailwind class lists.
- **Install scripts:** only well-known packages run them (Prisma, bcrypt, esbuild, sharp, fsevents).

## New settings (`backend/.env.example`)

| Setting | Default | Meaning |
| --- | --- | --- |
| `TRUST_PROXY` | `false` | Set to `1` behind one reverse proxy (cPanel/Passenger, Nginx) |
| `AUTH_MAX_FAILED_ATTEMPTS` | 5 | Failed logins per client **and** account in a rate-limit window |
| `AUTH_ACCOUNT_LOCK_ATTEMPTS` | 20 | Failed logins on one account, from all clients, before it locks |
| `AUTH_SESSION_MAX_LIFETIME` | `30d` | The longest one login can be refreshed |
| `AUTH_TEMPORARY_PASSWORD_TTL` | `72h` | How long an admin-issued temporary password works |

## Tests

- **Backend: 564 tests pass** (`npm run check`). New tests cover:
  - stronger-target refusal for reset, status, profile, revoke and branches;
  - the self employee-link refusal;
  - rate-limit keys, and the per-client-and-account login limit;
  - the account-wide lock threshold;
  - refresh-token reuse (theft compared with a two-tab race);
  - the family carried through rotation and the lifetime cap;
  - temporary password expiry;
  - bidi stripping.
- **Frontend: 139 tests, typecheck, lint and build pass.** The CSV guard tests were extended.
- **Running build:** the frontend's security headers were checked with a request to it.
