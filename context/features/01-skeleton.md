# Feature 01 — Project Skeleton

> Related: `context/architecture.md` §4 (system design), §5 (stack), §6 (database schema), §9 (project structure), §10 step 1.
> Time budget: ~10 minutes of build time. Keep it minimal.

## Goal

A running, empty-but-wired system: Postgres in Docker, a NestJS API connected to it with the full schema migrated and seeded, and an Angular app that talks to the API. Every later feature builds on this, so it must be correct and boring.

## In scope

1. **Monorepo layout:** `/backend`, `/frontend` and `docker-compose.yml` at the root, plus a root `.gitignore`.
2. **Database:** a Docker Compose service for PostgreSQL 16 with a named volume and a healthcheck.
3. **Backend (NestJS):**
   - Generated with the Nest CLI, TypeScript strict mode on.
   - Config from environment variables via `@nestjs/config`, with a `backend/.env.example`.
   - TypeORM connected to Postgres with `synchronize: false` and migrations enabled.
   - Entities for `Company`, `User`, `Room` and `Booking`, matching §6 exactly, including the `@Exclusion()` constraint on `Booking`.
   - **One hand-written initial migration** that creates the extension, the tables, every constraint and the indexes from §6, in order. Its `down` drops them in reverse.
   - A seed script, safe to run twice (`ON CONFLICT DO NOTHING`), with the data below.
   - Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
   - CORS enabled for `FRONTEND_ORIGIN`.
   - `GET /health` → `{ status: "ok", db: "up", serverTime }`, checking the DB with `SELECT 1`. If the DB is down, it returns `503` with `db: "down"`.
   - npm scripts: `start:dev`, `build`, `lint`, `test`, `migration:run`, `migration:revert`, `seed`.
4. **Frontend (Angular):**
   - Generated with the Angular CLI: standalone components, strict mode, routing, SCSS.
   - `environment.ts` with `apiUrl: 'http://localhost:3000'`.
   - `HttpClient` provided. A temporary home page calls `GET /health` and shows "API: ok / DB: up", or an error message.
   - Empty route placeholders: `/login`, `/dashboard`, `/my-bookings`.

## Out of scope (do not build)

Auth, JWT, guards, booking endpoints, SSE, any real UI or styling, UI libraries, tests beyond the generated defaults.

## Approved dependencies

Anything not on this list requires asking first.

- **Backend:** `@nestjs/config`, `@nestjs/typeorm`, `typeorm`, `pg`, `class-validator`, `class-transformer`, plus what the Nest CLI generates. A TS runner for the seed (`ts-node`) if it isn't already present.
- **Frontend:** only what the Angular CLI generates.

## Environment variables (`backend/.env.example`)

```
PORT=3000
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_USER=meeting
DATABASE_PASSWORD=meeting
DATABASE_NAME=meeting_rooms
FRONTEND_ORIGIN=http://localhost:4200
```

`.env` is git-ignored. `.env.example` is committed. Docker Compose uses the same credentials.

## Seed data

| Table | Rows |
|---|---|
| companies | `Acme`, `Globex` |
| users | `manager@space.test` (manager, no company) · `dana@acme.test` (member, Acme) · `yossi@acme.test` (member, Acme) · `noa@globex.test` (member, Globex) |
| rooms | `Room A`, `Room B`, `Room C`, `Room D` |
| bookings | none |

## Implementation notes and pitfalls

- **Migration order:** `CREATE EXTENSION IF NOT EXISTS btree_gist;` must come before the `bookings` table.
- **The `EXCLUDE` constraint:** it must be in the migration exactly as in §6, including `'[)'` and `WHERE (status = 'active')`. Don't use `migration:generate` for this migration. If you do generate one later, show me the SQL before running it.
- **TypeORM data source:** export one `DataSource` config used both by the Nest app and by the TypeORM CLI for migrations, so they can't drift apart.
- **Timestamps:** `TIMESTAMPTZ` columns. Make sure the `pg` driver returns them as JS `Date` objects (the default).
- **CHECK constraints from §6** (lowercase email, member has company, end after start, max 4 hours) are all in the migration.
- **Ports:** if 5432 is taken locally, change only the host side of the Docker port mapping, and `DATABASE_PORT`.

## Acceptance criteria

- [ ] `docker compose up -d` starts Postgres and the healthcheck is healthy.
- [ ] `npm run migration:run` creates all tables. In `psql`, `\d bookings` shows `no_overlap`, `max_four_hours`, `end_after_start` and `unique_idempotency`.
- [ ] `npm run migration:revert` followed by `migration:run` works, which proves the `down` is correct.
- [ ] Running `npm run seed` twice gives no errors and no duplicate rows.
- [ ] **Constraint smoke test** (run manually in `psql`, then clean up): insert two overlapping active bookings for the same room → the second fails with `23P01`. Back-to-back bookings (10:00–11:00 and 11:00–12:00) → both succeed. A 4h01m booking → fails with a CHECK violation.
- [ ] `GET /health` returns 200 with `db: "up"`. With the DB stopped, it returns 503.
- [ ] `npm run build` and `npm run lint` pass in both projects.
- [ ] The Angular home page shows "API: ok / DB: up" with no CORS errors in the console.
- [ ] Routes `/login`, `/dashboard` and `/my-bookings` load their placeholders.
- [ ] Nothing out of scope was added.

## Deliverable report

Use the report format from `context/ai-workflow.md` §3, plus the exact commands to run the project from a fresh clone. These commands go into `CLAUDE.md` "Common commands" once I approve them.
