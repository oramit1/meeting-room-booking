# Meeting Room Booking System

Replaces a shared spreadsheet for booking meeting rooms in a coworking space. Members book rooms for themselves, see which rooms are free and manage their own bookings. The space manager sees all bookings and can cancel any of them.

**Stack:** Angular (frontend) · NestJS + TypeORM (backend) · PostgreSQL in Docker.

> **Status:** login, the rooms dashboard (free/occupied, updated on the minute) and booking a room work. Cancelling, "my bookings", live updates (SSE) and the manager view come next. The design and the full API contract are in [`context/architecture.md`](context/architecture.md).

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

- **Backend e2e** (`npm run test:e2e`): Vitest + Supertest against a real Nest app and Postgres. The setup creates `DATABASE_NAME_TEST` if it is missing, runs the migrations, seeds it, and clears `bookings` before each test. It refuses to run if the test database name equals the dev one, so tests never touch dev data. Covers overlap (409), idempotent retries (sequential and concurrent), validation (400/404/422), auth (401) and day boundaries in Asia/Jerusalem.
- **Unit tests** (`npm test`): backend services, and on the frontend the room status logic, the server time offset, the auth interceptor and the booking form's idempotency key handling.

## Known limitations

- **The browser is assumed to be in Israel.** The booking form reads the date and time inputs in the browser's local time zone and sends a UTC instant. Displayed times always use Asia/Jerusalem, wherever the browser is.
- The booking form books within one calendar day, so a booking that crosses midnight can't be made from the UI (the API supports it).
- No passwords: anyone who knows a seeded email can log in. The token is stored in `localStorage`. Real authentication is a production follow-up.

## Project structure

```
backend/                 NestJS API (ESM, Vitest, oxlint)
  src/database/          data source config, entities, migrations, seed
  src/auth/              login, JWT guard (global), @Public and @CurrentUser decorators
  src/rooms/             GET /rooms
  src/bookings/          GET/POST /bookings (idempotent create, overlap → 409)
  src/events/            BookingEventsPublisher (no-op until the SSE feature)
  src/health/            GET /health
  test/                  end-to-end tests
frontend/                Angular SPA (standalone components, signals, Vitest, angular-eslint)
  src/app/core/          API clients, auth (service, interceptor, guard), TimeService
  src/app/features/      home, login, dashboard, my-bookings
context/                 architecture and working rules
docker-compose.yml       PostgreSQL 16
package.json             root scripts for both projects
```

## Troubleshooting

- **Port already in use (3000, 4200 or 5433):** stop the process using it, or change the port. For Postgres, change only the host side of the mapping in `docker-compose.yml` and set `DATABASE_PORT` to match.
- **`/health` returns 503 with `db: "down"`:** Postgres isn't reachable. Run `npm run db:up`.
- **Missing environment variable errors:** run `npm run env:init`.
