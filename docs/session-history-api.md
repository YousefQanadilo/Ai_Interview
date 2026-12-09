# Database-backed session history API

The practice-history feature now uses the Express API and the existing SQLite/Prisma data layer. The browser does not keep a localStorage copy, so saved sessions remain available when the browser reloads or the server restarts (provided the same database file is retained).

## Routes

- `GET /api/v1/sessions` — list the caller's latest 100 saved session snapshots.
- `GET /api/v1/sessions/:id` — retrieve one of the caller's saved snapshots.
- `POST /api/v1/sessions` — validate and save a complete session (upsert by session ID, owned by the caller).
- `PUT /api/v1/sessions/:id` — validate and update one of the caller's existing sessions; URL and payload IDs must match.

## Session ownership (Sprint 3 security fix)

Before Sprint 3 any caller could list, read or overwrite every saved session. Now `src/server/ownerIdentity.ts` gives each browser a random owner ID in a signed cookie (`interview_owner`: HttpOnly, SameSite=Strict, Secure in production, HMAC-SHA256 with `SESSION_SECRET`). Every route passes that owner ID to the repository, and the `ownerId` column (migration `20261208000000_session_owner`) limits each query to the caller's rows.

- Another owner's session returns `404`, the same as a missing one, so session IDs cannot be probed.
- A tampered or forged cookie is ignored and replaced with a new owner ID.
- Sessions saved before this change have no owner and are no longer listed.
- `SESSION_SECRET` is required in production. Without it in development, a temporary key is used and saved history resets on each server restart, so set it in `.env`.
- This is a stand-in for real student accounts. Routes only read `response.locals.ownerId`, so a login system can replace the middleware later.

Invalid payloads return `400`; missing sessions return `404`; database errors return a generic `500` message without exposing connection details. Session validation is shared between the API and repository layer. Complete shared `InterviewSession` data is persisted as JSON alongside indexed session metadata in the SQLite database.

## Run and verify

Follow [database setup](database-setup.md), including Prisma client generation and migrations. Then use `npm run dev` to start the API and Vite frontend together. The server defaults to port 3000; set `PORT` to override it. Run `npm test` for API/client tests and `npm run test:db` for SQLite persistence integration tests.
