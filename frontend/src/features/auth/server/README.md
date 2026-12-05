# Server Boundary

Put server actions, server-side API adapters, and cookie/session helpers here. Server-only modules must import `server-only` and must never be exported through a barrel that client code can import.

The frontend must not make authorization decisions here; the Express backend remains the source of truth for permission and branch access.
