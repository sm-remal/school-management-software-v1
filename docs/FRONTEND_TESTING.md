# Frontend Testing Baseline

## Commands

Run these commands from `frontend/`:

```text
npm run test
npm run test:watch
npm run test:coverage
```

`npm run test` uses Vitest with jsdom and React Testing Library. Coverage output is written to `frontend/coverage/`, which is ignored by Git.

## Current test scope

- Password sign-in form validation, successful dashboard navigation, and safe authentication error messaging.
- Browser-session restoration and in-memory auth session expiry after a rejected token refresh.
- Protected dashboard route gate and logout redirect behavior.
- Permission-aware navigation filtering as a pure utility.

Tests mock browser navigation and network-facing auth adapters. They do not replace backend integration/security tests; Express remains responsible for authentication, permission, and branch-scope enforcement.

## Test-writing rules

- Keep tests near the feature they verify: `src/features/<feature>/**/*.test.ts(x)`.
- Test observed behavior rather than component implementation details.
- Never use production credentials, refresh tokens, private cookies, or real third-party services in frontend tests.
- Add a test with every future fix for an authentication, authorization UX, branch-switching, or sensitive workflow regression.
