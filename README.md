# Meeting Room Booking System

Replaces a shared spreadsheet for booking meeting rooms in a coworking space. Members book rooms for themselves, see which rooms are free and manage their own bookings. The space manager sees all bookings and can cancel any of them.

**Stack:** Angular (frontend) · NestJS + TypeORM (backend) · PostgreSQL in Docker.

> **Status:** all core features work: login, a live rooms dashboard, booking, cancelling, "My bookings", and the manager view (who booked, cancel any booking). The design and the full API contract are in [`context/architecture.md`](context/architecture.md).

## Prerequisites

- **Node.js** `^22.22.3`, `^24.15.0` or `>=26` (Angular 22's requirement, the strictest in the repo), with npm. Developed on Node 26.
- **Docker** with Docker Compose

## Quick start

From the repository root:

**1. First-time setup** (install both projects, create `backend/.env`, start Postgres, run migrations, seed):

```bash
npm run setup
```

**2. Start the backend** (terminal 1):

```bash
npm run start:backend   # NestJS API in watch mode on http://localhost:3000
```

Check it at http://localhost:3000/health. It should return `{"status":"ok","db":"up",...}`.

**3. Start the web app** (terminal 2):

```bash
npm run start:web       # Angular dev server on http://localhost:4200
```

Open http://localhost:4200. The home page should show **"API: ok / DB: up"**.

Stop either one with Ctrl+C in its terminal. Start Postgres before the backend (`npm run db:up`); `setup` already does this.

`npm run setup` is safe to run again. It skips migrations that have already run, and the seed inserts nothing twice.

## Root scripts

The root `package.json` only runs scripts in the two projects. It has no dependencies of its own.

| Command | What it does |
|---|---|
| `npm run setup` | First-time setup: `install:all` → `env:init` → `db:up` → `db:migrate` → `db:seed` |
| `npm run start:backend` | Starts the API in watch mode (port 3000) |
| `npm run start:web` | Starts the Angular dev server (port 4200) |
| `npm run install:all` | `npm install` in `backend/` and `frontend/` |
| `npm run env:init` | Copies `backend/.env.example` to `backend/.env` if the file is missing |
| `npm run db:up` | Starts Postgres and waits until its healthcheck passes |
| `npm run db:stop` | Stops Postgres. Data is kept in the Docker volume |
| `npm run db:migrate` | Runs pending migrations |
| `npm run db:seed` | Inserts the seed data |
| `npm run build` | Builds both projects |
| `npm run lint` | Lints both projects |
| `npm test` | Unit tests for both projects (single run) |
| `npm run test:e2e` | Backend end-to-end tests against a separate test database (see below). Postgres must be running |

## Seed data

There are no passwords: you log in with an email only (see `context/architecture.md`, "Auth").

| Email | Role | Company |
|---|---|---|
| `manager@space.test` | manager | (none) |
| `dana@acme.test` | member | Acme |
| `yossi@acme.test` | member | Acme |
| `noa@globex.test` | member | Globex |

Rooms: `Room A`, `Room B`, `Room C`, `Room D`. No bookings.

## Configuration

The backend reads `backend/.env`. `npm run env:init` creates it from [`backend/.env.example`](backend/.env.example):

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | API port |
| `DATABASE_HOST` | `localhost` | |
| `DATABASE_PORT` | `5433` | Host port mapped in `docker-compose.yml` (5433 instead of 5432, to avoid clashing with another local Postgres) |
| `DATABASE_USER` / `DATABASE_PASSWORD` | `meeting` / `meeting` | Must match `docker-compose.yml` |
| `DATABASE_NAME` | `meeting_rooms` | |
| `FRONTEND_ORIGIN` | `http://localhost:4200` | Only this origin is allowed by CORS |
| `JWT_SECRET` | `change-me-in-dev` | Signs login tokens. Use a long random value outside local dev |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `DATABASE_NAME_TEST` | `meeting_rooms_test` | Database used by the e2e tests. Must differ from `DATABASE_NAME` |

The frontend's API address is in [`frontend/src/environments/environment.ts`](frontend/src/environments/environment.ts) (`apiUrl`).

## Database and migrations

- The schema is created by **one hand-written migration**, [`backend/src/database/migrations/`](backend/src/database/migrations/). It includes the `no_overlap` `EXCLUDE` constraint that stops double bookings at the database level. Don't replace it with a generated migration.
- Migrations and the seed run from the **compiled** backend: each script runs `nest build` first, then runs the `.js` output with `node --env-file=.env`.
- To undo the last migration (destroys data in the tables it created): `npm --prefix backend run migration:revert`.

## Tests

- **Backend e2e** (`npm run test:e2e`): Vitest + Supertest against a real Nest app and Postgres. The setup creates `DATABASE_NAME_TEST` if it is missing, runs the migrations, seeds it, and clears `bookings` before each test. It refuses to run if the test database name equals the dev one, so tests never touch dev data. Covers overlap (409), idempotent retries (sequential and concurrent), validation (400/404/422), auth (401), day boundaries in Asia/Jerusalem, cancel permissions (403), idempotent and concurrent cancels, and the member vs manager response shapes.
- **Unit tests** (`npm test`): backend services, and on the frontend the room status logic, the server time offset, the auth interceptor, the booking form's idempotency key handling, dashboard polling (no overlap, pause when hidden, stop on leave), the manager view and "My bookings".

## Real-time updates: polling instead of SSE

- **What:** the dashboard polls `GET /bookings?date=<today>` every 10 seconds. Polling pauses while the browser tab is hidden and refetches immediately when the tab becomes visible again. A tick is skipped while the previous request is still in flight, and polling stops when you leave the dashboard. Your own bookings and cancellations refresh the dashboard right away. Room status changes over time (a booking starting at 10:00) don't depend on polling: the client recomputes them at every minute boundary from server-corrected time.
- **Why:** the 2-hour time box. Server-Sent Events needed several new pieces (a streaming endpoint, token auth in the query string, per-connection payload shaping by role, reconnect handling) and are harder to test. Polling reuses the existing, tested `GET /bookings` endpoint and stays within the agreed trade-off that a few seconds of delay on the dashboard is acceptable.
- **Trade-offs:** another user's change can take up to ~10 seconds to appear. Load grows with the number of open dashboards × 1 request every 10 seconds. That's fine for a single coworking space, not for large scale.
- **The designed solution (SSE):** events emitted only after the transaction commits; payloads shaped per role (members never receive another user's identity); on (re)connect the client opens the stream, refetches the full state, and applies events idempotently in a map keyed by booking id; `: ping` keep-alive comments every 25 seconds; and Redis Pub/Sub behind `BookingEventsPublisher` when running several API instances.
- **Migration path:** `BookingEventsPublisher.bookingCreated` and `bookingCancelled` are already called after a successful create and cancel (and not for idempotent replays). Implementing the publisher and adding an `@Sse()` endpoint replaces polling without touching the booking logic.

## Assumptions and known limitations

- A booking can't start in the past, and **a booking that has started can't be cancelled, by members or by the manager.**
- "My bookings" has no pagination (fine for a single space; add it before history grows large).

- **The browser is assumed to be in Israel.** The booking form reads the date and time inputs in the browser's local time zone and sends a UTC instant. Displayed times always use Asia/Jerusalem, wherever the browser is.
- The booking form books within one calendar day, so a booking that crosses midnight can't be made from the UI (the API supports it).
- No passwords: anyone who knows a seeded email can log in. The token is stored in `localStorage`. Real authentication is a production follow-up.

## What I'd do with more time / done after the time box

**Done after the 2-hour time box: UI/UX polish (feature 04).** Frontend only: no API, business rule or dependency changes.

- A small design system in `frontend/src/styles.scss` (CSS custom properties for color, type, spacing, radius, shadow and motion) and shared components in `frontend/src/app/shared/`: button, status pill, native `<dialog>`, confirm dialog (replaces `window.confirm`), toasts, empty state and skeleton. Inline SVG icons, no icon library.
- Dashboard: status-first room cards with a day timeline (07:00–21:00, widened when needed, a "now" marker on the minute tick), a "N of M rooms free now" summary, skeletons while loading and silent polling.
- Booking dialog: smart defaults (next quarter hour, 1 hour), a live duration hint, inline validation and a non-blocking overlap warning. The server still decides.
- My bookings: Upcoming / Past and cancelled tabs with counts, empty states, a confirm dialog and toasts.
- Accessibility: visible labels, `aria-describedby` errors, `:focus-visible` rings, status as text + icon (never color alone), `aria-live` toasts and `prefers-reduced-motion`. Status text colors are darker shades of the spec hues so they meet WCAG AA.

**With more time:** Server-Sent Events instead of polling (see above), real authentication, pagination for "My bookings", viewing other days on the dashboard, booking across midnight from the UI, and end-to-end browser tests (e.g. Playwright).

## Project structure

```
backend/                 NestJS API (ESM, Vitest, oxlint)
  src/database/          data source config, entities, migrations, seed
  src/auth/              login, JWT guard (global), @Public and @CurrentUser decorators
  src/rooms/             GET /rooms
  src/bookings/          bookings: list by day, my bookings, idempotent create, cancel; per-role mapper
  src/events/            BookingEventsPublisher (no-op while the dashboard polls)
  src/health/            GET /health
  test/                  end-to-end tests
frontend/                Angular SPA (standalone components, signals, Vitest, angular-eslint)
  src/app/core/          API clients, auth (service, interceptor, guard), TimeService
  src/app/shared/        design-system components (button, dialog, toasts, status pill, …) and icons
  src/app/features/      home, login, dashboard (room cards, timeline, booking dialog), my-bookings
context/                 architecture and working rules
docker-compose.yml       PostgreSQL 16
package.json             root scripts for both projects
```

## Troubleshooting

- **Port already in use (3000, 4200 or 5433):** stop the process using it, or change the port. For Postgres, change only the host side of the mapping in `docker-compose.yml` and set `DATABASE_PORT` to match.
- **`/health` returns 503 with `db: "down"`:** Postgres isn't reachable. Run `npm run db:up`.
- **Missing environment variable errors:** run `npm run env:init`.
