# Feature 02 — Core Flow: Login, Rooms Dashboard, Booking a Room

> Related: `context/architecture.md` §2–3 (roles, requirements), §4 (key design decisions 1–3 and 9, auth), §6 (schema), §7 (API: `/auth/*`, `/rooms`, `GET /bookings`, `POST /bookings`), §8 (booking and auth edge cases).
> Depends on: Feature 01 (skeleton) merged and working.
> Time budget: ~40 minutes. This is the heart of the system: correctness over polish.

## Goal

A user logs in with their email, sees every room and whether it is free or occupied right now, and books a room for a time window. The database guarantees no overlaps, and a repeated request never creates a second booking.

## In scope

### Backend

**1. Auth module**
- `POST /auth/login { email }`: trim and lowercase the email, look up the user, and return `{ token, user: { id, email, role, companyId } }`. Unknown email → `401`.
- `GET /auth/me` → the current user.
- JWT via `@nestjs/jwt`, with payload `{ sub, role, companyId }` and expiry from `JWT_EXPIRES_IN` (default `8h`).
- A **global** JWT guard, with a `@Public()` decorator for `/auth/login` and `/health`.
- A `@CurrentUser()` param decorator.

**2. Rooms**
- `GET /rooms` → `{ serverTime, rooms: [{ id, name }] }`, sorted by name.

**3. Bookings: read**
- `GET /bookings?date=YYYY-MM-DD` → `{ serverTime, bookings: [...] }`.
  - `date` is required and validated (`YYYY-MM-DD`). Missing or invalid → `400`.
  - Returns **active** bookings that **overlap** that day in Asia/Jerusalem: `start_time < dayEnd AND end_time > dayStart`. Compute the bounds in SQL with `($1::date)::timestamp AT TIME ZONE 'Asia/Jerusalem'`, and the same for `$1::date + 1`.
  - Response item shape for **everyone, for now**: `{ id, roomId, startTime, endTime, isMine }`. Never include another user's id, email or company. The manager-only fields come in a later feature.

**4. Bookings: create**
- `POST /bookings` body `{ roomId, startTime, endTime, idempotencyKey }` → `{ serverTime, booking }`.
- DTO: `roomId` int; `startTime` and `endTime` ISO 8601 strings **with an offset or `Z`** (reject offset-less strings); `idempotencyKey` UUID.
- Follow the **server algorithm in architecture §7 step by step**:
  1. Validate: the room exists (`404`), `end > start`, duration ≤ 4h (exactly 4h is allowed), `start ≥ now` truncated to the minute → otherwise `400` with a clear message.
  2. `INSERT`.
  3. Success → `201`.
  4. On `23505` **or** `23P01`: look up an existing booking by `(user_id, idempotency_key)`. If the payload matches (compare room and **instants**, not strings) → `200` with the existing booking. If it differs → `422`. If none is found and the error was `23P01` → `409` with the message "Room is already booked for part of this time". Any other DB error → rethrow and let it become a 500.
- Keep the booking logic in `BookingsService`. The controller only maps HTTP.
- Leave an empty/no-op `BookingEventsPublisher.bookingCreated(booking)` call after a successful **201** only. It gets implemented in the SSE feature. Do not emit on a 200 replay.

**5. Tests** (the most important part of this feature)
- e2e tests with Jest and Supertest against a **separate test database** `meeting_rooms_test`. The test setup creates it if missing (connecting to the `postgres` maintenance DB), runs migrations, and clears `bookings` before each test. Tests must **never** touch the dev database.
- Required cases:
  - [ ] Create → 201.
  - [ ] Partial overlap, same room → 409.
  - [ ] Same time, different room → 201.
  - [ ] Back-to-back (10:00–11:00, then 11:00–12:00) → 201.
  - [ ] Sequential retry with the same key and payload → 200, still one row.
  - [ ] **Concurrent** duplicate (two identical requests via `Promise.all`) → one 201 and one 200, one row.
  - [ ] Concurrent overlapping requests with **different** keys → one 201 and one 409.
  - [ ] Same key, different payload → 422.
  - [ ] End before start, 4h01m, start in the past, offset-less time → 400. Exactly 4h → 201.
  - [ ] Unknown room → 404.
  - [ ] No token → 401. Unknown email at login → 401. Login is case-insensitive.
  - [ ] `GET /bookings` never exposes other users' identity. `isMine` is correct. A booking crossing midnight appears on both days.

### Frontend

**6. Auth**
- `/login` page: an email input and a submit button. Show "Unknown email" on 401.
- `AuthService` stores the token and user in `localStorage` (wrapped in try/catch) and exposes the current user as a signal.
- HTTP interceptor: adds `Authorization: Bearer <token>`. On any `401`, clears auth and navigates to `/login`.
- A route guard protects `/dashboard` (and `/my-bookings`). After login → `/dashboard`.
- A simple header with the user's email and a "Log out" button.

**7. TimeService**
- Every API response with `serverTime` updates `offset = Date.parse(serverTime) - Date.now()`.
- Exposes a `now` signal that ticks on a timer **aligned to the next minute boundary** (then every 60s), using the offset.

**8. Dashboard (`/dashboard`)**
- Loads `GET /rooms` and `GET /bookings?date=<today in Asia/Jerusalem>`.
- One card per room:
  - Status: **Occupied** if an active booking has `start ≤ now < end`, otherwise **Free**. This is a derived value of `now` and the bookings, recomputed automatically when `now` ticks.
  - A subtitle: "Free until HH:MM" (the next booking's start) / "Free for the rest of the day" / "Occupied until HH:MM".
  - Today's bookings for the room (times only, plus a "Mine" badge when `isMine`).
  - A "Book" button.
- Display all times in `Asia/Jerusalem` using `Intl.DateTimeFormat` with `timeZone`.
- Loading and error states (show a message and a retry button if the API fails).

**9. Booking form** (a dialog or inline panel, no UI library)
- Fields: room (preselected from the card), date (default today), start time, end time.
- Client-side checks that mirror the server (end after start, ≤ 4h, not in the past) for fast feedback only. The server stays the authority.
- **Idempotency key:** generate it with `crypto.randomUUID()` when the form opens, and again whenever room, date, start or end changes, and after any final response.
- Submit button disabled while the request is in flight (prevents most double clicks; the key covers the rest).
- On a network error or timeout: show "Couldn't reach the server" with a **Retry** button that resends the **same** key and payload.
- `201`/`200` → close the form and reload the day's bookings (live updates come later with SSE).
- `409` → keep the form open with "This room is already booked for part of that time".
- `400`/`422` → show the server message.
- **Time zone conversion (documented assumption):** the browser is assumed to be in Israel. Build the instant from the local date and time inputs (`new Date(\`${date}T${time}\`)`) and send it with `toISOString()`. Note it in the README as a known limitation.

## Out of scope (do not build)

Cancel, "My bookings" page content, SSE and live updates, manager-specific views or fields, styling beyond basic readable layout, UI libraries, date navigation on the dashboard (see stretch).

## Stretch (only if everything above is done and green)

- A date picker on the dashboard to view other days (same endpoint, different `date`).

## Approved dependencies

- **Backend:** `@nestjs/jwt`. `supertest` and `@types/supertest`, if the Nest CLI didn't already add them.
- **Frontend:** none.

## New environment variables

```
JWT_SECRET=change-me-in-dev
JWT_EXPIRES_IN=8h
DATABASE_NAME_TEST=meeting_rooms_test
```

Add them to `backend/.env.example`.

## Implementation notes and pitfalls

- **Catching DB errors:** with TypeORM, the Postgres error code is on `error.driverError.code` (or `error.code`, depending on version). Check both. Don't match on message strings.
- **Concurrent tests:** don't wrap the two concurrent requests in one transaction. They must be separate HTTP requests so the constraints are really exercised.
- **Instant comparison:** `new Date(a).getTime() === new Date(b).getTime()`. Never compare ISO strings, since `+02:00` and `Z` forms of the same instant differ as text.
- **"Now" on the server:** truncate to the minute in one place (a small `ClockService`), so tests can control time if needed.
- **No identity leaks:** build the response with an explicit mapper (`toPublicBooking(booking, currentUserId)`). Never return the entity directly.
- **Dashboard performance:** one request for rooms and one for bookings. Group bookings by room on the client. No request per room.

## Acceptance criteria

- [ ] All tests in section 5 pass, run with one command (`npm run test:e2e`).
- [ ] Logging in as `dana@acme.test` shows four rooms with the correct status.
- [ ] Booking a free slot shows it on the card immediately after success, with a "Mine" badge.
- [ ] Booking an overlapping slot as `noa@globex.test` shows the 409 message, and noa can't see who holds the slot.
- [ ] A booking starting 2 minutes from now flips its room to **Occupied** at that minute with no page refresh.
- [ ] Double-clicking "Book" creates exactly one booking (check in the DB).
- [ ] Visiting `/dashboard` while logged out redirects to `/login`. An expired or garbage token also redirects there.
- [ ] `build`, `lint` and the unit tests pass in both projects.
- [ ] Nothing out of scope was added.

## Deliverable report

Use the report format from `context/ai-workflow.md` §3. Also list any place where you deviated from architecture §7, with the reason. There should be none without my approval.