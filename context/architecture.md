# Architecture — Meeting Room Booking System

> Source of truth for what we are building and how. If code and this document disagree, stop and ask before changing either.

## 1. Overview

A coworking space in Tel Aviv manages meeting-room bookings in a shared spreadsheet, which causes double bookings, disputes between tenants and rooms left empty. This system replaces the spreadsheet.

**Time box:** 2-hour interview exercise. Favor a small, working, well-reasoned system over a large, broken one.

## 2. Users and roles

- **Member**: an employee of a tenant company (a "tenant" is a company, not a person). Each company has several employees, and each books rooms for themselves.
- **Manager**: the coworking space manager. Sees all rooms and all bookings, including who booked, and can cancel any booking (for example, when a room is closed for repair).

## 3. Requirements

### Functional

1. Log in with email (users are pre-seeded). Each user belongs to a company.
2. Role (member / manager) comes from the database.
3. View rooms and whether each is free or occupied.
4. Book a room for a time window (date, start time, end time). Maximum 4 hours. Must not overlap an existing active booking.
5. View the user's own booking history.
6. Cancel a booking the user made.
7. Live dashboard showing the current occupancy of all rooms.
8. Manager: see who booked each room (user and company).
9. Manager: cancel any booking from the dashboard.

**Visibility rule:** members see that a room is occupied, but not who booked it (except their own bookings). Only the manager sees booker details.

### Non-functional

- **Consistency:** no two active bookings may overlap for the same room, including partial overlap (10:00–11:00 vs 10:30–11:30). Enforced by the database, not only by application code.
- **Availability:** the system must work throughout the working day. The dashboard favors availability over strict consistency: a few seconds of delay is acceptable.
- **Idempotency:** the same booking request sent twice (double click, network retry) creates exactly one booking, identified by a client-generated idempotency key.
- **Scalability:** the design should not block future growth (more instances, more spaces), but we do not build for it now.

### Out of scope

- Managing companies, users or rooms through the UI (seed data only).
- Editing or rescheduling a booking (cancel and rebook instead).
- Passwords, registration, password reset, third-party auth (e.g. Clerk). Documented in the README as a production follow-up.
- Notifications, reports, statistics.
- Multiple buildings or spaces.
- Redis or any multi-instance infrastructure.

### Assumptions (not confirmed with the client: list in the README)

- A booking cannot start in the past.
- A booking that has already started or ended cannot be cancelled.
- A single time zone: Asia/Jerusalem. All timestamps are stored in UTC.

## 4. System design

```
┌──────────────┐   REST (JSON)    ┌──────────────┐     SQL     ┌──────────────┐
│  Angular SPA │ ───────────────▶ │  NestJS API  │ ──────────▶ │  PostgreSQL  │
│              │ ◀─────────────── │              │             │ (source of   │
│              │   SSE (events)   │  in-process  │             │   truth)     │
└──────────────┘                  │  event bus   │             └──────────────┘
                                  └──────────────┘
```

- **Angular SPA**: login, rooms dashboard, booking form, "my bookings" page, manager actions.
- **NestJS API**: auth, validation, authorization, booking logic, SSE stream.
- **PostgreSQL**: the single source of truth. It enforces the no-overlap and 4-hour rules with constraints.
- **Event bus**: an in-process RxJS `Subject` behind a small `BookingEventsPublisher` interface, so it can later be swapped for Redis Pub/Sub when running several instances. Redis is not part of this exercise.
- **CORS**: the API allows the frontend origin (`http://localhost:4200`, configured via env). Alternatively use the Angular dev proxy. Pick one and document it.

### Key design decisions

1. **Overlap prevention happens in the database.** A Postgres `EXCLUDE` constraint on `(room_id, time range)` for active bookings. Concurrent requests for overlapping slots cannot both succeed. The API translates the violation (SQLSTATE `23P01`) into `409 Conflict`.
2. **The client computes the dashboard status.** The server returns today's active bookings with their start and end times. The client works out "occupied now" from the current time and re-renders on a timer aligned to the start of each minute, so a room flips status at 10:00:00 and not up to a minute later. There is no background job: a booking that starts at 10:00 makes a room occupied without any write.
3. **Server time offset.** The API returns `serverTime`, and the client stores `offset = serverTime - Date.now()` and uses it for every status calculation, so a wrong client clock doesn't matter.
4. **The server pushes only on real changes.** The SSE stream emits `booking.created` and `booking.cancelled` **only after the transaction commits**, never from inside it, so clients never see a booking that was later rolled back. Replayed idempotent requests and repeated cancels emit nothing.
5. **SSE payloads are shaped per subscriber.** Each SSE connection knows its user. A manager receives booker details. A member receives `{ id, roomId, startTime, endTime, isMine }` only, with no other user's identity.
6. **Apply events idempotently.** The client keeps bookings in a map keyed by booking id: `created` upserts and `cancelled` removes. A duplicated or out-of-order event cannot corrupt the state.
7. **On SSE (re)connect, the client refetches the full state.** Events are not persisted, so a disconnected client may have missed some. Order: open the stream first, then fetch, then apply buffered events. Because of rule 6, overlap between the fetch and the events is harmless.
8. **SSE keep-alive.** The server sends a comment line (`: ping`) every 25 seconds so proxies and browsers don't close an idle connection.
9. **The client never decides whether a booking is allowed.** It may pre-validate for a nicer UX, but the server and the database decide.

### Auth (simplified)

- `POST /auth/login { email }`: the email is trimmed and lowercased. If it exists, the API returns a signed JWT with `sub` (userId), `role` and `companyId`, valid for 8 hours. There is no password, by design (see out of scope).
- A guard validates the JWT on every route except login. A roles guard protects manager-only behavior. On any `401`, the client clears the token and returns to the login page.
- The role in the JWT is read at login. A role change in the DB takes effect at the next login, which is acceptable here.
- SSE: `EventSource` cannot send headers, so the token is passed as a query parameter (`/events?token=...`). This is acceptable for this exercise and noted in the README, since query strings can end up in logs. The connection is authenticated when it opens. An open stream is not cut when the token expires.

## 5. Stack

| Layer | Choice |
|---|---|
| Frontend | Angular (standalone components, signals), TypeScript strict |
| Backend | NestJS, TypeScript strict, `class-validator` DTOs |
| ORM | TypeORM with migrations (no `synchronize: true`) |
| Database | PostgreSQL with the `btree_gist` extension |
| Real-time | Server-Sent Events |
| Local infra | Docker Compose (Postgres) |

**Why Postgres:** transactions and declarative constraints (`EXCLUDE`, `CHECK`, `UNIQUE`) enforce the most important requirement, consistency, at the database level, even under concurrency.

## 6. Database schema

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE companies (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE
);

CREATE TABLE users (
  id          SERIAL PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE CHECK (email = lower(email)),  -- always stored lowercased
  company_id  INT REFERENCES companies(id),        -- NULL only for the space manager
  role        TEXT NOT NULL CHECK (role IN ('member', 'manager')),
  CONSTRAINT member_has_company CHECK (role = 'manager' OR company_id IS NOT NULL)
);

CREATE TABLE rooms (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE
);

CREATE TABLE bookings (
  id               SERIAL PRIMARY KEY,
  room_id          INT NOT NULL REFERENCES rooms(id),
  user_id          INT NOT NULL REFERENCES users(id),
  start_time       TIMESTAMPTZ NOT NULL,
  end_time         TIMESTAMPTZ NOT NULL,
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_by     INT REFERENCES users(id),
  cancelled_at     TIMESTAMPTZ,
  idempotency_key  UUID NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT end_after_start   CHECK (end_time > start_time),
  CONSTRAINT max_four_hours    CHECK (end_time - start_time <= INTERVAL '4 hours'),
  CONSTRAINT unique_idempotency UNIQUE (user_id, idempotency_key),
  CONSTRAINT no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  ) WHERE (status = 'active')
);

CREATE INDEX idx_bookings_user_start ON bookings (user_id, start_time);  -- history
CREATE INDEX idx_bookings_start      ON bookings (start_time);           -- today's dashboard
```

**Notes**

- `'[)'` (inclusive start, exclusive end) allows back-to-back bookings: 10:00–11:00 followed by 11:00–12:00 is valid.
- `WHERE status = 'active'` means cancelled bookings free the slot.
- **TypeORM and `EXCLUDE`:** declare it on the entity with TypeORM's `@Exclusion()` decorator (Postgres only), so the entity and the schema stay in sync. Write the migration by hand and check the generated SQL. If the constraint lives only in a raw migration and not on the entity, `migration:generate` may try to drop it: never run a generated migration without reading it.
- `CREATE EXTENSION btree_gist` is the first statement of the first migration (the default Docker `postgres` user is allowed to run it).
- Rules are enforced twice: in the API (clear error messages) and in the database (last line of defense).
- Seed data is inserted with `ON CONFLICT DO NOTHING`, so running the seed twice is safe.

## 7. API

All routes except `/auth/login` require a JWT. Every response from the booking endpoints includes `serverTime` (ISO string).

| Method | Path | Description | Notes |
|---|---|---|---|
| POST | `/auth/login` | `{ email }` → `{ token, user }` | 401 if the email is unknown |
| GET | `/auth/me` | Current user | |
| GET | `/rooms` | List rooms | |
| GET | `/bookings?date=YYYY-MM-DD` | Active bookings that **overlap** that day in Asia/Jerusalem (`start_time < dayEnd AND end_time > dayStart`), so a booking crossing midnight still appears | Members: `{ id, roomId, startTime, endTime, isMine }`. Manager: also `user { id, email }`, `company { id, name }`. Compute the day bounds in SQL: `('2026-12-20'::date)::timestamp AT TIME ZONE 'Asia/Jerusalem'`, which handles DST without a new library |
| GET | `/bookings/me` | The current user's bookings (upcoming and past, including cancelled) | Sorted by `startTime` descending. Includes `status` and `cancelledByManager: boolean`, not the manager's identity |
| POST | `/bookings` | Create a booking | See below |
| POST | `/bookings/:id/cancel` | Cancel a booking | See below |
| GET | `/events?token=...` | SSE stream | Events: `booking.created`, `booking.cancelled` |

### `POST /bookings`

Body: `{ roomId, startTime, endTime, idempotencyKey }` (ISO timestamps with an offset, and a UUID key).

**Idempotency key lifecycle (client):** generate a new key when the booking form opens, and again whenever the user changes the room or the time, or after any final response (2xx, 409, 4xx). Reuse the same key only to retry the exact same request after a network error or timeout.

**Server algorithm:**

1. Validate the DTO: room exists, `end > start`, duration ≤ 4 hours, `start ≥ now` truncated to the minute (a booking starting "now" is allowed).
2. `INSERT` the booking.
3. On success → `201` and emit `booking.created` after commit.
4. On error, look up an existing booking with the same `(user_id, idempotency_key)`, **for both `23505` (unique) and `23P01` (overlap)**. Two identical concurrent requests can fail on either constraint, depending on which one Postgres checks first: without this lookup, a genuine retry could get a false 409.
   - Found with the same room, start and end (compare instants, not strings) → `200` + the existing booking, no event.
   - Found with a different payload → `422`.
   - Not found and the error is `23P01` → `409` ("room already booked for part of this time"). Don't reveal who booked it.

| Case | Response |
|---|---|
| Created | `201` + booking |
| Retry with the same key and the same payload (sequential or concurrent) | `200` + the existing booking |
| Same key, different payload | `422` |
| Overlaps another active booking | `409` |
| `end <= start`, longer than 4 hours, start in the past, malformed input | `400` |
| Unknown room | `404` |

### `POST /bookings/:id/cancel`

**Concurrency-safe update:** cancel with a single conditional statement, `UPDATE bookings SET status='cancelled', cancelled_by=$user, cancelled_at=now() WHERE id=$id AND status='active' AND start_time > now() RETURNING *`. Check permissions first. If no row is updated, re-read the booking to decide between "already cancelled" (200), "already started" (400) and "not found" (404). This way, a member and the manager cancelling at the same moment produce exactly one cancellation and one event.

| Case | Response |
|---|---|
| Owner or manager, active, not yet started | `200`, sets `status`, `cancelled_by`, `cancelled_at`, emits `booking.cancelled` after commit |
| Already cancelled | `200` with the same booking (idempotent, no new event) |
| Member cancelling someone else's booking | `403` |
| Booking already started or ended | `400` |
| Not found | `404` |

## 8. Edge cases checklist

**Booking**

- [ ] Two concurrent requests for overlapping slots → exactly one succeeds, the other gets 409.
- [ ] Partial overlap is rejected. Back-to-back bookings are allowed.
- [ ] Double submit with the same idempotency key (sequential **and** concurrent) → one booking, the second gets 200 and not 409.
- [ ] Same key with a different payload → 422.
- [ ] `end <= start`, more than 4 hours, a start in the past or malformed dates → 400. Exactly 4 hours is allowed.
- [ ] A booking crossing midnight appears on both days' dashboards.

**Cancel**

- [ ] Cancelling frees the slot, so it can be rebooked.
- [ ] Cancelling twice → same result, no error, one event.
- [ ] A member and the manager cancelling simultaneously → one cancellation, one event.
- [ ] A member cannot cancel another user's booking (403). A manager can.
- [ ] A booking that has already started cannot be cancelled (400).

**Privacy and auth**

- [ ] Members never receive another user's identity (REST responses **and** SSE payloads).
- [ ] Login is case-insensitive (`Dana@X.com` = `dana@x.com`). An unknown email → 401.
- [ ] An expired or invalid token → 401 → the client returns to the login page.

**Real-time and time**

- [ ] A wrong client clock is corrected by the server time offset.
- [ ] A room flips to occupied at the exact minute its booking starts, with no server write.
- [ ] After an SSE reconnect, the client refetches the state. Duplicate events don't duplicate bookings.
- [ ] No event is emitted for a failed or rolled-back booking.
- [ ] Day boundaries are computed in Asia/Jerusalem, not UTC (check around DST).

## 9. Suggested project structure

```
/backend   NestJS: modules auth/, rooms/, bookings/, events/; migrations/; seed
/frontend  Angular: features login/, dashboard/, my-bookings/; core/ (auth interceptor, api, time service)
docker-compose.yml
CLAUDE.md          agent entry point
/context           architecture.md, ai-workflow.md
README.md
```

## 10. Build order

1. Skeleton: Docker Postgres, NestJS and Angular running, migration and seed (2 companies, ~4 users including 1 manager, ~4 rooms).
2. Core: auth login → `POST /bookings` with constraint and idempotency → booking form → dashboard list.
3. Cancel and "my bookings".
4. SSE live updates and manager view.
5. Edge-case tests (at least: overlap 409, idempotency, cancel permissions).
6. README.

## 11. Future work (README material, not to build)

- Real authentication (Clerk/OIDC) and HTTP-only cookies instead of a query-string token.
- Redis Pub/Sub behind `BookingEventsPublisher` for multiple API instances.
- Multi-building or multi-tenant support (a `space_id` on rooms).
- Booking edits, recurring bookings, notifications.