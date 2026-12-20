# Feature 03 — Cancel, My Bookings, Manager View, Polling Dashboard

> Related: `context/architecture.md` §2 (roles and visibility rule), §3 (requirements 5–9), §7 (`GET /bookings/me`, `POST /bookings/:id/cancel`, manager shape of `GET /bookings`), §8 (cancel and privacy edge cases).
> Depends on: Feature 02 merged and green.
> Time budget: ~15 minutes. Keep it tight: the README must still get written after this.
> Stack reminder: ESM, Vitest, oxlint (see the Feature 01 report). Tests use Vitest, not Jest.

## Approved deviation from the architecture

**Live updates use polling, not SSE.** This spec overrides architecture §4 decisions 4–8 (SSE) for this exercise. The reason is the time box: SSE adds a streaming endpoint, query-token auth, per-connection payload shaping, reconnect handling and harder testing. Polling reuses the existing, tested `GET /bookings` endpoint, and stays within the agreed trade-off ("a few seconds of delay on the dashboard is acceptable").

- Do **not** edit `architecture.md`. Propose the doc edit in your report and I'll apply it.
- Keep the `BookingEventsPublisher` interface and its no-op implementation. Add a no-op `bookingCancelled(booking)` call after a successful cancel, so switching to SSE later is a drop-in change.

## In scope

### Backend

**1. `POST /bookings/:id/cancel`** → `{ serverTime, booking }`
- Load the booking. Not found → `404`.
- **Permission first:** a member may cancel only their own booking, otherwise `403`. A manager may cancel any booking.
- Then a **single conditional update**, exactly as in architecture §7:
  `UPDATE bookings SET status='cancelled', cancelled_by=$userId, cancelled_at=now() WHERE id=$id AND status='active' AND start_time > now() RETURNING *`
- If one row is updated → `200` and call the no-op `bookingCancelled`.
- If no row is updated, re-read the booking:
  - Already `cancelled` → `200` with the booking. Idempotent: no error and no publisher call.
  - Already started or ended → `400` with "This booking has already started and can't be cancelled". The same rule applies to the manager (documented assumption).
- The response booking uses the same per-role mapper as `GET /bookings`, never the raw entity.

**2. `GET /bookings/me`** → `{ serverTime, bookings: [...] }`
- All of the current user's bookings (active and cancelled, past and future), sorted by `startTime` descending.
- Item shape: `{ id, roomId, roomName, startTime, endTime, status, cancelledByManager }`.
- `cancelledByManager` = `status = 'cancelled' AND cancelled_by <> user_id`. Never expose the manager's identity.
- Uses the existing `(user_id, start_time)` index. No pagination (note it in the README as future work).

**3. Manager shape for `GET /bookings?date=`**
- When `role = manager`, each item also includes `user: { id, email }` and `company: { id, name } | null`.
- The member shape is **unchanged**. Use one mapper with an explicit role branch: `toBookingView(booking, viewer)`.
- One query with joins. No per-booking queries.

**4. Tests (Vitest e2e, the same test DB setup as Feature 02).** Critical cases only:
- [ ] The owner cancels a future booking → 200, and the same slot can then be booked again → 201.
- [ ] Cancelling twice → both 200, with `cancelled_at` unchanged after the second call.
- [ ] A member cancels another user's booking → 403, and the booking stays active.
- [ ] The manager cancels another user's booking → 200, `cancelled_by` = manager, and the owner's `/bookings/me` shows `cancelledByManager: true`.
- [ ] Cancelling a booking that has already started → 400. Insert it directly with SQL, since the API forbids past bookings.
- [ ] Unknown booking id → 404.
- [ ] **Concurrent** cancel by the owner and the manager (`Promise.all`) → both 200, cancelled exactly once, and `cancelled_by` is one of them.
- [ ] `GET /bookings` as the manager includes `user` and `company`. As a member it doesn't (re-assert).

### Frontend

**5. My bookings page (`/my-bookings`)**
- Two sections: **Upcoming** (active, `end > now`) and **Past and cancelled**.
- Each row: room name, date and time range in Asia/Jerusalem, and a status badge (Active / Cancelled / "Cancelled by space manager").
- A **Cancel** button only on active bookings that haven't started. Confirm with `window.confirm`, disable the button while the request is in flight, then reload the list.
- On `400`, show the server message (for example, the booking started meanwhile) and reload.
- A navigation link between Dashboard and My bookings in the header.

**6. Dashboard polling**
- Refetch `GET /bookings?date=<today>` every **10 seconds** while the dashboard is open. Rooms don't need polling.
- **Never overlap requests:** skip a tick if the previous request is still in flight.
- **Pause when the tab is hidden** (`document.visibilitychange`). When the tab becomes visible again, refetch **immediately**, then resume the interval.
- Stop the timer when the component is destroyed (no leaked intervals).
- **Silent refresh:** don't show the loading state on poll ticks. If a poll fails, keep the last data and show a small "Last updated HH:MM:SS" with a "Couldn't refresh" hint. A 401 still goes through the interceptor to login.
- Refetch immediately after the user's own successful booking or cancel action, without waiting for the next tick.
- The minute-aligned `now` ticking from Feature 02 keeps handling status changes over time. Polling only brings in other users' changes.

**7. Manager view on the dashboard**
- When the current user is the manager, each booking in a room card shows the booker's email and company name.
- The manager sees a **Cancel** button on every booking that hasn't started. Confirm, call the endpoint, then refetch.
- Members see no other user's details and no cancel buttons on the dashboard. Members cancel from My bookings.

## README requirement (mandatory)

When the README is written, it **must** include a section titled **"Real-time updates: polling instead of SSE"** covering:

1. **What:** the dashboard polls `GET /bookings` every 10s, paused while the tab is hidden.
2. **Why:** the 2-hour time box. SSE needed several new pieces with higher risk, while polling reused a tested endpoint and stays within the agreed "few seconds of delay" trade-off.
3. **Trade-offs:** up to ~10s of staleness, and load that grows with open dashboards × 1 request per 10s. Fine for a single coworking space, not for large scale.
4. **The designed solution (SSE):** events emitted only after commit, payloads shaped per role, client refetch on reconnect with idempotent event application, keep-alive pings, and Redis Pub/Sub behind `BookingEventsPublisher` for multiple API instances.
5. **Migration path:** `BookingEventsPublisher` is already called after create and cancel. Implementing it and adding an `@Sse()` endpoint replaces polling without touching booking logic.

Also add these to the README's assumptions and limitations: neither members nor the manager can cancel a booking that has started, "My bookings" has no pagination, and the browser is assumed to be set to Israel time (from Feature 02).

## Out of scope (do not build)

SSE, editing bookings, cancel reasons, notifications, a manager-only page, styling beyond a readable layout, new dependencies.

## Approved dependencies

None.

## Acceptance criteria

- [ ] All tests in section 4 pass. All Feature 02 tests still pass.
- [ ] Dana books a slot. In a second browser, Noa's dashboard shows the room booked within ~10s, without Dana's identity.
- [ ] Dana cancels it from My bookings. Noa's dashboard frees the slot within ~10s, and Noa can book it.
- [ ] The manager sees Dana's email and "Acme" on the booking, cancels it, and Dana's My bookings shows "Cancelled by space manager".
- [ ] A hidden tab sends no polling requests (check the network tab). Returning to it refetches immediately.
- [ ] Leaving the dashboard stops polling.
- [ ] `build`, `lint` and the tests pass in both projects. No new `any`.
- [ ] Nothing out of scope was added.

## Deliverable report

Use the format from `context/ai-workflow.md` §3, plus the proposed exact edit to `architecture.md` §4 and §10 reflecting the polling decision. Don't apply it yourself.
