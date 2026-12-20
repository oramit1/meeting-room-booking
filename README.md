# Meeting Room Booking System

A coworking space in Tel Aviv books its meeting rooms in a shared spreadsheet, which leads to double bookings, disputes between tenants and rooms left empty. This app replaces the spreadsheet. **Members** (employees of tenant companies) see which rooms are free right now, book a room for up to 4 hours and manage their own bookings. The **space manager** sees every booking, including who made it, and can cancel any of them. Double bookings are impossible: PostgreSQL enforces it, even under concurrent requests.

**Stack:** Angular 22 (standalone components, signals) · NestJS 12 + TypeORM · PostgreSQL 16 in Docker. Design and API contract: [`context/architecture.md`](context/architecture.md).

## Screenshots

| Dashboard (member) | Dashboard (manager) |
|---|---|
| ![Dashboard as a member: room cards with free/occupied status and a day timeline](docs/screenshots/dashboard-member.png) | ![Dashboard as the manager: the same cards plus who booked and a Cancel action](docs/screenshots/dashboard-manager.png) |
| **Booking dialog** | **My bookings** |
| ![Booking dialog with room, date, start and end time](docs/screenshots/booking-dialog.png) | ![My bookings with Upcoming and Past and cancelled tabs](docs/screenshots/my-bookings.png) |

## Quick start

**Prerequisites**

- **Node.js** `^22.22.3`, `^24.15.0` or `>=26` (Angular 22's requirement, the strictest in the repo), with npm. Developed on Node 26.
- **Docker** with Docker Compose, **running** (Docker Desktop started).
- Free local ports **5433** (Postgres), **3000** (API) and **4200** (web). If one is taken, see [Troubleshooting](#troubleshooting).

**1. Set up** (from the repository root: installs both projects, creates `backend/.env`, starts Postgres, runs the migration, seeds):

```bash
npm run setup
```

npm 11 may print `install-scripts` warnings about packages such as esbuild or lmdb. They are harmless: the app builds and runs without those scripts.

**2. Start the API** (terminal 1):

```bash
npm run start:backend   # NestJS in watch mode on http://localhost:3000
```

Check http://localhost:3000/health. It returns `{"status":"ok","db":"up",...}`.

**3. Start the web app** (terminal 2):

```bash
npm run start:web       # Angular dev server on http://localhost:4200
```

**4. Open http://localhost:4200** and log in with one of the [demo accounts](#demo-accounts) (on the login page, click an account to fill it in).

Stop either server with Ctrl+C. Stop Postgres with `npm run db:stop` (data is kept in the Docker volume). `npm run setup` is safe to run again: applied migrations are skipped and the seed inserts nothing twice.

## Demo accounts

There are no passwords: you log in with an email only (see [Key decisions](#simplified-auth)).

| Email | Role | Company |
|---|---|---|
| `manager@space.test` | manager | (none) |
| `dana@acme.test` | member | Acme |
| `yossi@acme.test` | member | Acme |
| `noa@globex.test` | member | Globex |

Rooms: `Room A`, `Room B`, `Room C`, `Room D`. The seed creates no bookings.

## Running tests

All commands run from the repository root.

| Command | What it runs |
|---|---|
| `npm test` | Unit tests for both projects (single run). Frontend: room status, the server time offset, the auth interceptor, the booking form's idempotency key, dashboard polling, the manager view, My bookings, the timeline and the routes |
| `npm run test:e2e` | Backend end-to-end tests: Vitest + Supertest against a real Nest app and Postgres. Postgres must be running |
| `npm run lint` | oxlint (backend, `no-explicit-any` is an error) and angular-eslint (frontend) |
| `npm run build` | Production builds of both projects |

**The e2e tests use a separate database**, `DATABASE_NAME_TEST` (`meeting_rooms_test`). The global setup creates it if missing, runs the migration and seeds it, and each test starts with an empty `bookings` table. The setup refuses to run if the test database name equals the dev one, so tests never touch your data. Files run one at a time because they share the database.

## Architecture

```
┌──────────────┐   REST (JSON)    ┌──────────────┐     SQL     ┌──────────────┐
│  Angular SPA │ ───────────────▶ │  NestJS API  │ ──────────▶ │  PostgreSQL  │
│              │ ◀─────────────── │              │             │ (source of   │
│              │ polling (10 s)   │  in-process  │             │   truth)     │
└──────────────┘                  │  event bus   │             └──────────────┘
                                  └──────────────┘
```

- **Angular SPA** (`frontend/`): login, rooms dashboard, booking dialog, My bookings and the manager actions. An HTTP interceptor adds the JWT and handles `401`. A single `TimeService` keeps the offset to server time, so room status is right even when the client clock is wrong.
- **NestJS API** (`backend/`): one module per domain (`auth`, `rooms`, `bookings`, `events`, `health`). Thin controllers, logic in services, `class-validator` DTOs for every input. A global JWT guard protects every route except login and health.
- **PostgreSQL**: the single source of truth. Constraints enforce the no-overlap rule, the 4-hour maximum and idempotency, so they hold even if application code has a bug.
- **Event bus**: `BookingEventsPublisher`, an abstract class called after every committed create or cancel. It is a no-op today (the dashboard polls); it is the hook for SSE and, later, Redis Pub/Sub.
- **CORS**: the API allows only `FRONTEND_ORIGIN` (`http://localhost:4200`). No dev proxy.

## Key decisions

**Overlap prevention lives in Postgres.** The `bookings` table has `EXCLUDE USING gist (room_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&) WHERE (status = 'active')`. The `'[)'` range (inclusive start, exclusive end) allows back-to-back bookings (10:00–11:00 and 11:00–12:00). The partial `WHERE` means a cancelled booking frees its slot. An application-only check ("SELECT for overlaps, then INSERT") has a race: two requests can both see a free slot and both insert. With the constraint, concurrent requests for overlapping slots cannot both succeed; the API maps SQLSTATE `23P01` to `409 Conflict` without saying who holds the room.

**Idempotency keys.** The client generates a UUID when the booking dialog opens, and a new one whenever the room or time changes or after any final response (2xx, 409, 4xx). It reuses the same key only to retry the exact same request after a network error. The server inserts first and, on failure, looks up `(user_id, idempotency_key)` for **both** `23505` (unique) and `23P01` (overlap): the same payload gives `200` with the existing booking, a different payload gives `422`, and only a missing key gives `409`. Both codes are checked because two identical concurrent requests can fail on either constraint, depending on which Postgres checks first; checking only `23505` would hand a genuine retry a false `409`.

**Room status is computed on the client.** `GET /bookings?date=` returns today's active bookings and `serverTime`. The client stores `offset = serverTime − Date.now()` and recomputes "free / occupied" on a timer aligned to each minute boundary, so a room flips to occupied at exactly 10:00:00. There is no background job: a booking that starts at 10:00 makes the room occupied without any write, so there is nothing to schedule, retry or keep in sync.

**Concurrency-safe cancel.** Cancel is one conditional statement, `UPDATE bookings SET status = 'cancelled', … WHERE id = $1 AND status = 'active' AND start_time > now()`, after the permission check. If no row changed, the booking is re-read to answer "already cancelled" (`200`, idempotent), "already started" (`400`) or "not found" (`404`). A member and the manager cancelling at the same moment produce exactly one cancellation and one event.

**Privacy rule: an explicit per-role mapper.** Responses are never raw entities. `toBookingView(booking, viewer)` returns `{ id, roomId, startTime, endTime, isMine }` to members, and adds `user { id, email }` and `company { id, name }` only for the manager. My bookings reports `cancelledByManager: boolean`, never the manager's identity. e2e tests assert the exact member response keys.

<a id="simplified-auth"></a>**Simplified auth.** `POST /auth/login { email }` (trimmed and lowercased) returns a JWT with `sub`, `role` and `companyId`, valid for 8 hours. There are no passwords, by design, for the exercise. Production would use a real identity provider (OIDC, e.g. Clerk or Auth0) with HTTP-only cookies instead of a token in `localStorage`.

## Real-time updates: polling instead of SSE

- **What:** the dashboard polls `GET /bookings?date=<today>` every 10 seconds. Polling pauses while the browser tab is hidden and refetches immediately when the tab becomes visible again. A tick is skipped while the previous request is still in flight, and polling stops when you leave the dashboard. Your own bookings and cancellations refresh the dashboard right away. Room status changes over time (a booking starting at 10:00) don't depend on polling: the client recomputes them at every minute boundary from server-corrected time.
- **Why:** the 2-hour time box. Server-Sent Events needed several new pieces (a streaming endpoint, token auth in the query string, per-connection payload shaping by role, reconnect handling) and are harder to test. Polling reuses the existing, tested `GET /bookings` endpoint and stays within the agreed trade-off that a few seconds of delay on the dashboard is acceptable.
- **Trade-offs:** another user's change can take up to ~10 seconds to appear. Load grows with the number of open dashboards × 1 request every 10 seconds. That's fine for a single coworking space, not for large scale.
- **The designed solution (SSE):** events emitted only after the transaction commits; payloads shaped per role (members never receive another user's identity); on (re)connect the client opens the stream, refetches the full state, and applies events idempotently in a map keyed by booking id; `: ping` keep-alive comments every 25 seconds; and Redis Pub/Sub behind `BookingEventsPublisher` when running several API instances.
- **Migration path:** `BookingEventsPublisher.bookingCreated` and `bookingCancelled` are already called after a successful create and cancel (and not for idempotent replays or rejected requests; e2e tests assert this). Implementing the publisher and adding an `@Sse()` endpoint replaces polling without touching the booking logic.

## API reference

Every route except `POST /auth/login` and `GET /health` requires `Authorization: Bearer <token>`. Booking and room responses include `serverTime` (ISO). A missing, invalid or expired token gives `401`.

| Method | Path | Purpose | Main status codes |
|---|---|---|---|
| POST | `/auth/login` | `{ email }` → `{ token, user }` | 200, 400 (malformed email), 401 (unknown email) |
| GET | `/auth/me` | The current user | 200 |
| GET | `/rooms` | All rooms, sorted by name | 200 |
| GET | `/bookings?date=YYYY-MM-DD` | Active bookings overlapping that day in Asia/Jerusalem. The manager also gets `user` and `company` | 200, 400 (bad date) |
| GET | `/bookings/me` | The current user's bookings, newest first, including cancelled ones | 200 |
| POST | `/bookings` | `{ roomId, startTime, endTime, idempotencyKey }` (ISO with offset, UUID) | 201 created, 200 idempotent replay, 400 invalid, 404 unknown room, 409 overlap, 422 same key with a different payload |
| POST | `/bookings/:id/cancel` | Cancel (owner or manager) | 200 (also when already cancelled), 400 already started, 403 not yours, 404 not found |
| GET | `/health` | API and DB status (public) | 200, 503 (DB down) |

## Data model

Created by one hand-written migration, [`backend/src/database/migrations/1766232000000-InitialSchema.ts`](backend/src/database/migrations/1766232000000-InitialSchema.ts) (never a generated one, which could drop the `EXCLUDE` constraint). All timestamps are `TIMESTAMPTZ`, stored in UTC.

| Table | Columns | Constraints |
|---|---|---|
| `companies` | `id`, `name` | `name` unique |
| `users` | `id`, `email`, `company_id`, `role` | `email` unique and lowercase; `role` in (`member`, `manager`); a member must have a company |
| `rooms` | `id`, `name` | `name` unique |
| `bookings` | `id`, `room_id`, `user_id`, `start_time`, `end_time`, `status`, `cancelled_by`, `cancelled_at`, `idempotency_key`, `created_at` | `end_time > start_time`; at most 4 hours; `UNIQUE (user_id, idempotency_key)`; `no_overlap` `EXCLUDE` (above); `status` in (`active`, `cancelled`); indexes on `(user_id, start_time)` and `(start_time)` |

The migration's first statement is `CREATE EXTENSION IF NOT EXISTS btree_gist` (needed to combine `=` on `room_id` with `&&` on ranges in one GiST index).

## Edge cases and how they're verified

Every item in [architecture §8](context/architecture.md#8-edge-cases-checklist). ✅ means an automated test. Backend tests are in `backend/test/`, frontend specs next to their code in `frontend/src/app/`.

| Edge case | Covered by | Status |
|---|---|---|
| Two concurrent overlapping requests → one 201, one 409 | `bookings.e2e-spec.ts` › "concurrent overlapping requests with different keys → one 201 and one 409" | ✅ |
| Partial overlap rejected, back-to-back allowed | `bookings.e2e-spec.ts` › "rejects a partial overlap in the same room → 409 without revealing the booker", "allows back-to-back bookings → 201" | ✅ |
| Same idempotency key twice, sequential and concurrent → one booking, the second gets 200 | `bookings.e2e-spec.ts` › "a sequential retry with the same key and payload → 200…", "concurrent duplicates (same key and payload) → one 201 and one 200, one row", "a retry with the same instant in another offset…"; client side: `booking-form.spec.ts` › "ignores a second submit while the first is in flight", "on a network error, Retry resends the same key and payload" | ✅ |
| Same key, different payload → 422 | `bookings.e2e-spec.ts` › "the same key with a different payload → 422" | ✅ |
| `end <= start`, over 4 hours, start in the past, malformed → 400; exactly 4 hours allowed | `bookings.e2e-spec.ts` › "end before start → 400", "longer than 4 hours → 400, exactly 4 hours → 201" (4h01m vs 4h00m), "a start in the past → 400", "a time without an offset → 400", "malformed input → 400" | ✅ |
| A booking crossing midnight appears on both days | `bookings.e2e-spec.ts` › "a booking crossing midnight appears on both days"; `timeline.spec.ts` › "clips a booking that crosses midnight to the day" | ✅ |
| Cancelling frees the slot | `cancel.e2e-spec.ts` › "the owner cancels a future booking → 200, and the slot can be booked again → 201" | ✅ |
| Cancelling twice → same result, no error, one event | `cancel.e2e-spec.ts` › "cancelling twice → both 200, cancelled_at unchanged…", "cancelling twice publishes exactly one event" | ✅ |
| Member and manager cancel simultaneously → one cancellation, one event | `cancel.e2e-spec.ts` › "concurrent cancel by the owner and the manager → both 200, cancelled exactly once", "…publishes exactly one event" | ✅ |
| A member can't cancel another user's booking (403); the manager can | `cancel.e2e-spec.ts` › "a member cancelling another user's booking → 403…", "the manager cancels another user's booking → 200…" | ✅ |
| A booking that has started can't be cancelled (400) | `cancel.e2e-spec.ts` › "cancelling a booking that already started → 400" (member and manager) | ✅ |
| Members never receive another user's identity | `bookings.e2e-spec.ts` › "never exposes other users and sets isMine correctly", "the manager also sees the booker and company; members still do not" (exact key list), the 409 test; `cancel.e2e-spec.ts` › owner sees `cancelledByManager` but not the manager's email; `dashboard.spec.ts` › "shows members no booker details…". SSE payloads: not implemented | ✅ |
| Login is case-insensitive; an unknown email → 401 | `auth.e2e-spec.ts` › "login is case-insensitive and ignores surrounding spaces", "rejects an unknown email with 401" | ✅ |
| Expired or invalid token → 401 → the client returns to login | `auth.e2e-spec.ts` › "rejects a garbage token", "rejects an expired token…", "rejects a token signed with another secret"; `auth.interceptor.spec.ts` › "on 401 clears the session and navigates to /login" | ✅ |
| A wrong client clock is corrected by the server time offset | `time.service.spec.ts` › "corrects a wrong client clock with the server time offset" | ✅ |
| A room flips to occupied at the exact minute, with no server write | `room-status.spec.ts` › "flips to occupied exactly at the start minute (inclusive start)", "is free again exactly at the end"; `time.service.spec.ts` › "ticks at the next minute boundary of server time, then every minute" | ✅ |
| Polling: never overlapping, paused when hidden, refetch when visible, stops on leave | `dashboard.spec.ts` › "polls bookings every 10 seconds, never overlapping requests", "pauses while the tab is hidden and refetches immediately…", "stops polling when destroyed" | ✅ |
| No event for a failed or rolled-back booking | `bookings.e2e-spec.ts` › "rejected bookings (409, 422, 400, 404) publish no event", "sequential and concurrent retries publish no extra event" (the booking is one `INSERT`; a failed one never commits) | ✅ |
| Day boundaries in Asia/Jerusalem, including DST | `bookings.e2e-spec.ts` › "day bounds are Asia/Jerusalem, not UTC", "Friday 27 March 2026 (clocks go forward)…", "Sunday 25 October 2026 (clocks go back)…" (bookings just inside and just outside each boundary) | ✅ |

No item is left uncovered. Beyond the automated tests, I checked by hand that the dashboard and dialogs work in Chromium at desktop and mobile widths (see the screenshots).

## Assumptions and limitations

These were not confirmed with the client.

- **No booking in the past.** A booking may start in the current minute.
- **No cancelling a booking that has started,** by members or by the manager (e.g. a room closed mid-meeting can't be released early).
- **The browser is assumed to be on Israel time.** The booking form reads date and time inputs in the browser's time zone. Displayed times always use Asia/Jerusalem, wherever the browser is.
- **Two clocks.** Booking validation uses the API server's clock ("not in the past"), while the cancel condition uses the database clock (`start_time > now()`). Fine on one host; a risk if the two drift apart.
- **No pagination on My bookings.** Fine for one space; add it before history grows large.
- **The role is read at login.** It lives in the JWT, so a role change in the database applies at the next login.
- A booking that crosses midnight can't be made from the UI (the form books within one day); the API supports it.
- Single time zone (Asia/Jerusalem) and a single space.

## How I used AI

- **Design first, AI as a critic.** I wrote the requirements, design, data model and API myself first, then had an AI review them as a critic, not as an approver. I kept a written spec per feature (`context/features/`) and rules for the coding agent (`context/ai-workflow.md`, `CLAUDE.md`).
- **What I changed or rejected after review.** I dropped Clerk (it conflicted with the agreed simple login and would have needed user sync) and Redis Pub/Sub (unnecessary for a single instance); both are documented future work. I dropped a background job I had proposed for room-status changes in favor of computing status on the client. I moved the overlap guarantee from application logic into a Postgres `EXCLUDE` constraint.
- **Holes the design review found, fixed before coding:** a race where a retried request could get a false 409 (fixed by looking up the idempotency key on both constraint errors); a double-cancel race (fixed with a conditional update); bookings crossing midnight missing from the day view; and possible identity leaks to members (fixed with an explicit per-role mapper).
- **Agent oversight during the build.** The Nest CLI v12 scaffold included a telemetry SDK and an analytics package, plus agent-instruction files that conflicted with my rules. The agent stopped at that boundary and asked; I approved removing them and turned the `no-explicit-any` lint rule back on. Every feature followed plan → approval → small steps → build, lint and tests → report.
- **A scope decision under time pressure.** I replaced SSE with polling to protect the time for the README and verification (see [the polling section](#real-time-updates-polling-instead-of-sse)).

## Time box

Features 01–03 (skeleton, core booking flow, cancel / My bookings / manager view / polling) were built within the 2-hour exercise. The UI/UX polish (Feature 04: design tokens, shared components, room cards with a day timeline, the booking dialog, accessibility) and this wrap-up (Feature 05: edge-case tests, fresh-clone verification, cleanup, this README) were done afterwards.

## Future work

- **Real authentication** (OIDC, e.g. Clerk) and HTTP-only cookies instead of a token in `localStorage` or a query string.
- **SSE live updates** replacing polling (see above), then **Redis Pub/Sub** behind `BookingEventsPublisher` for several API instances.
- **Multiple buildings or spaces** (a `space_id` on rooms).
- Booking edits, recurring bookings, notifications.
- Found during the wrap-up:
  - Make the ports configurable from one place. Today they're set in `docker-compose.yml`, `backend/.env` and `frontend/src/environments/environment.ts`.
  - End-to-end browser tests (e.g. Playwright) and a CI pipeline running build, lint and both test suites.
  - Pagination for My bookings, viewing other days on the dashboard, and booking across midnight from the UI.

## Reference

### Root scripts

The root `package.json` only runs scripts in the two projects; it has no dependencies of its own.

| Command | What it does |
|---|---|
| `npm run setup` | First-time setup: `install:all` → `env:init` → `db:up` → `db:migrate` → `db:seed` |
| `npm run start:backend` | API in watch mode (port 3000) |
| `npm run start:web` | Angular dev server (port 4200) |
| `npm run install:all` | `npm install` in `backend/` and `frontend/` |
| `npm run env:init` | Copies `backend/.env.example` to `backend/.env` if missing |
| `npm run db:up` | Starts Postgres and waits for its healthcheck |
| `npm run db:stop` | Stops Postgres (data is kept) |
| `npm run db:migrate` | Runs pending migrations |
| `npm run db:seed` | Inserts the seed data |
| `npm run build` / `lint` / `test` / `test:e2e` | See [Running tests](#running-tests) |

Migrations and the seed run from the **compiled** backend: each script runs `nest build`, then the `.js` output with `node --env-file=.env`.

### Configuration

The backend reads `backend/.env`, created from [`backend/.env.example`](backend/.env.example), which documents every variable: `PORT`, `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME`, `DATABASE_NAME_TEST`, `FRONTEND_ORIGIN`, `JWT_SECRET` (a dev placeholder: use a long random secret anywhere else) and `JWT_EXPIRES_IN`. Variables already set in the shell take precedence over the file. The frontend's API address is `apiUrl` in [`frontend/src/environments/environment.ts`](frontend/src/environments/environment.ts).

### Project structure

```
backend/                 NestJS API (ESM, Vitest, oxlint)
  src/database/          data source config, entities, migration, seed
  src/auth/              login, global JWT guard, @Public and @CurrentUser decorators
  src/rooms/             GET /rooms
  src/bookings/          list by day, my bookings, idempotent create, cancel; per-role mapper
  src/events/            BookingEventsPublisher (no-op while the dashboard polls)
  src/health/            GET /health
  test/                  end-to-end tests and their setup
frontend/                Angular SPA (standalone components, signals, Vitest, angular-eslint)
  src/app/core/          API clients, auth (service, interceptor, guard), TimeService
  src/app/shared/        design-system components (button, dialog, toasts, status pill, …) and icons
  src/app/features/      login, dashboard (room cards, timeline, booking dialog), my-bookings
context/                 architecture, agent rules and feature specs
docs/screenshots/        README screenshots
docker-compose.yml       PostgreSQL 16
package.json             root scripts for both projects
```

## Troubleshooting

- **Port already in use:**
  - **5433 (Postgres):** change the host side of the mapping in `docker-compose.yml` and set `DATABASE_PORT` in `backend/.env` to match.
  - **3000 (API):** set `PORT` in `backend/.env` and `apiUrl` in `frontend/src/environments/environment.ts`.
  - **4200 (web):** run `npm --prefix frontend start -- --port <port>` instead of `npm run start:web`, and set `FRONTEND_ORIGIN` in `backend/.env` to match.
- **`docker compose` errors such as "Cannot connect to the Docker daemon":** start Docker Desktop, then rerun `npm run setup`.
- **`/health` returns 503 with `db: "down"`:** Postgres isn't reachable. Run `npm run db:up`.
- **Login fails with a CORS error in the browser console:** `FRONTEND_ORIGIN` must exactly match the web app's address (scheme, host and port).
- **Missing environment variable errors:** run `npm run env:init`.
