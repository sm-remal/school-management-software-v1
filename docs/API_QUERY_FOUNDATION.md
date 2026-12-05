# API and Query Foundation

## Scope

Phase 3, Task 3.3 adds a typed browser API client and TanStack Query provider. It does not implement login, token persistence, route protection, query hooks for a business feature, or mutation workflows.

## Public configuration

Copy `frontend/.env.example` to a local `.env.local` and set:

```text
NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api/v1
```

This variable is intentionally public because the browser must know the API origin. It must never contain a secret, token, database URL, or private internal credential. Production must set its own API base URL through hosting environment configuration.

## API contract

`src/lib/client/api-client.ts` accepts only relative API paths beginning with `/` and preserves the backend response envelope:

```ts
const response = await apiClient.get<StatusData>("/");
response.data;
response.message;
```

The client expects the backend's standard shape:

```text
{ success: true, message, requestId?, data, meta? }
{ success: false, message, requestId?, error: { code, details? } }
```

Failures are thrown as `ApiError`, with a safe status, code, optional request ID, and optional backend-provided details. Non-JSON or malformed API responses become an `HTTP_<status>` error. Network failures become `NETWORK_ERROR`.

Requests default to `credentials: "include"` so the backend's HTTP-only refresh-session cookie can participate in the documented cookie/CSRF model. This task does not store access or refresh tokens in local storage, session storage, or a client state store. CSRF headers and auth endpoints are handled only when the approved authentication UI is implemented.

## TanStack Query policy

`QueryProvider` wraps the root layout. Default query behavior:

- 30-second stale time and 5-minute garbage collection;
- no refetch on browser focus;
- no retry for a 4xx `ApiError`;
- at most two retries for other query failures;
- no automatic mutation retry, preventing accidental duplicate writes.

Use `queryKeys` from `src/lib/client/query-keys.ts`. Each feature must add its own stable resource keys and hooks inside `features/<feature>/client`; do not place business queries in the global client layer.

## Security boundary

The browser client is not an authorization layer. The Express backend remains responsible for session validation, permissions, CSRF enforcement, and server-derived branch scope. A frontend branch selector or hidden UI must never be treated as access control.
