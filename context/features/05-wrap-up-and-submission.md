# Feature 05 — Wrap-up: Hardening, README, Submission

> Related: `context/architecture.md` (all sections, especially §4 decisions, §8 edge-case checklist, §11 future work).
> Depends on: Feature 04 merged and green.
> Goal: make the repo **submission-ready**. A reviewer who clones it should get it running in under 5 minutes, understand every key decision from the README alone, and find no loose ends.

## Rules for this feature

- **No new features, no behavior changes.** Only verification, missing tests, cleanup and documentation.
- **No backend or frontend logic changes**, unless a check below finds a real bug. If it does: stop, report it with a reproduction, and wait for approval before fixing.
- No new dependencies.
- Pre-approved git: commit each step below to `feature/05-wrap-up` after its checks pass. Do not push or merge without asking.

## Steps

### 1. Edge-case coverage audit

Go through **every** item in architecture §8, and for each one find how it is verified. Produce a table:

| Edge case | Covered by | Status |
|---|---|---|
| Two concurrent overlapping requests → one 201, one 409 | `bookings.e2e-spec.ts` › "concurrent overlap" | ✅ |
| … | … | … |

- Status is one of: ✅ automated test, 🖐 manual check (describe how), ❌ not covered.
- For each ❌ that **can** be automated, add the test. Likely candidates:
  - [ ] Expired token → 401 (sign a JWT with an expiry in the past).
  - [ ] Garbage token → 401.
  - [ ] `GET /bookings?date=` on a DST transition day returns the correct day bounds (Israel's DST changes on a Friday in March and a Sunday in October; pick the real dates for the current year and verify with a booking just inside and just outside the boundary).
  - [ ] A booking crossing midnight appears on both days (re-assert if already covered).
  - [ ] Exactly 4h → 201 and 4h01m → 400 (re-assert if already covered).
- The table goes into the README (step 4). Every ❌ left must have a one-line reason.

### 2. Fresh-clone verification

Simulate the reviewer's experience exactly:

1. Clone the repo into a temporary directory (outside the working copy).
2. Follow the README's Quick start **literally**, with nothing from memory and no existing `node_modules`, `.env` or DB volume. Use a different Compose project name (`docker compose -p meeting-rooms-verify`) and different host ports if needed, so the dev environment isn't touched.
3. Record every step that failed, was unclear or needed knowledge not written in the README, and fix the **README** (not the code) so it doesn't happen.
4. Afterwards, tear down **only** the verification project (`docker compose -p meeting-rooms-verify down -v`) and delete the temp directory. **Never** run `down -v` on the dev project.

Report: the commands as run, total time from clone to a working login, and what you changed in the README.

### 3. Cleanup

- [ ] **Known issue (confirmed): the root route shows the Feature 01 health-check page.** Opening `http://localhost:4200/` while logged in shows the app header with only the text "API: ok / DB: up". There is no redirect. This is pre-approved as the one routing change in this feature:
  - Remove the temporary health-check home page component and its route.
  - `/` redirects to `/dashboard` (`pathMatch: 'full'`). The existing auth guard then sends logged-out users to `/login`, so there's no duplicate auth logic in the redirect.
  - Add a wildcard route `**` that redirects to `/dashboard` (same guard behavior), so unknown URLs never show a blank page.
  - **Keep** the backend `GET /health` endpoint. Only the frontend page goes.
  - Add a small router test: `/` → `/dashboard` when logged in, `/` → `/login` when logged out, `/nonexistent` → `/dashboard`.
- [ ] No `console.log`, commented-out code, `TODO`s without an owner, or unused files, components, imports or exports. List what you removed.
- [ ] No unused dependencies in either `package.json` (check imports; list candidates and **ask before removing**).
- [ ] `backend/.env.example` contains every variable the code reads, with safe dev values and a one-line comment each. `.env` is git-ignored and **not** in git history (`git log --all -- '**/.env'` is empty).
- [ ] No secrets in the repo. `JWT_SECRET` in the example is clearly a placeholder.
- [ ] `build`, `lint`, unit and e2e tests pass in both projects, from a clean state.

### 4. Final README

Rewrite the README into this structure (keep the existing polling section's content, moved into place):

1. **Title and one-paragraph overview:** what it is and who it's for.
2. **Screenshots:** dashboard (member and manager), booking dialog, My bookings. Store them in `docs/screenshots/`.
3. **Quick start:** prerequisites (Node version, Docker), then copy-paste commands in order (as verified in step 2), and the URLs.
4. **Demo accounts:** the four seeded emails and their roles.
5. **Running tests:** unit, e2e (and that e2e uses a separate test DB), lint.
6. **Architecture:** the diagram from architecture §4 and a short description of each component.
7. **Key decisions:** one short paragraph each.
   - Overlap prevention in Postgres (`EXCLUDE` with `tstzrange '[)'`, partial on `status = 'active'`), and why not app-only checks.
   - Idempotency keys: the client key lifecycle, the server lookup on both `23505` and `23P01`, and why (the false-409 race).
   - Status computed on the client from bookings and corrected server time, and why there's no background job.
   - The concurrency-safe cancel (a single conditional `UPDATE`).
   - The privacy rule: an explicit per-role mapper, never raw entities.
   - Simplified auth (email only), and what production would use.
8. **Real-time updates: polling instead of SSE** (the existing section, unchanged in substance).
9. **API reference:** a table of endpoints, purpose and main status codes.
10. **Data model:** the tables and their constraints (short; link to the migration).
11. **Edge cases and how they're verified:** the table from step 1.
12. **Assumptions and limitations:**
    - No booking in the past.
    - No cancelling a booking that has started (members and the manager).
    - The browser is assumed to be on Israel time when converting form inputs.
    - Validation uses the app clock while the cancel condition uses the DB clock (fine on one host; a risk if the clocks drift).
    - No pagination on My bookings.
    - The JWT is read at login (role changes apply at the next login).
13. **How I used AI:** written in first person from the facts below. Keep it factual and specific.
14. **Time box:** Features 01–03 within the 2-hour exercise; UI/UX polish (Feature 04) and this wrap-up done afterwards.
15. **Future work:** from architecture §11, plus anything found during this feature.

**Facts for "How I used AI"** (the agent doesn't know these; use them as given):

- Requirements, design, data model and API were done by me first, then reviewed by an AI acting as a critic, not as an approver. I kept a written spec per feature (`context/features/`) and agent rules (`context/ai-workflow.md`, `CLAUDE.md`).
- **Things I changed or rejected after review:** dropped Clerk (it conflicted with the agreed simple login and needed user sync) and Redis Pub/Sub (unnecessary for a single instance), both kept as documented future work. Dropped a background job I'd proposed for room-status changes, in favor of computing status on the client. I moved the overlap guarantee from application logic into a Postgres `EXCLUDE` constraint.
- **Holes found in the design review and fixed before coding:** a race where a retried request could receive a false 409 (fixed by looking up the idempotency key on both constraint errors); a double-cancel race (fixed with a conditional update); bookings crossing midnight missing from the day view; possible identity leaks to members (fixed with an explicit per-role mapper).
- **Agent oversight during the build:** the Nest CLI v12 scaffold included a telemetry SDK and analytics package, plus agent-instruction files that conflicted with my rules. The agent stopped at the boundary and asked. I approved removing them and turned the `no-explicit-any` lint rule back on. Every feature followed plan → approval → small steps → build, lint and tests → report.
- **A scope decision under time pressure:** replaced SSE with polling to protect the README and verification time (see the polling section).

## Out of scope

New features, SSE, refactors, design changes, CI pipelines, deployment.

## Acceptance criteria

- [ ] An edge-case table exists covering 100% of architecture §8 items, with every ❌ justified.
- [ ] New tests from step 1 pass, and all previous tests still pass.
- [ ] Fresh-clone verification completed and its report included. A reviewer can follow the README with no prior knowledge.
- [ ] The cleanup checklist is complete. No unused code, no secrets, `.env` not in history.
- [ ] Opening `http://localhost:4200/` lands on the dashboard when logged in and on login when logged out. The "API: ok / DB: up" page is gone. Unknown URLs redirect the same way.
- [ ] The README follows the structure above, with screenshots, and every command in it was actually run.
- [ ] No behavior changes besides the root and wildcard redirects (diff limited to tests, README, docs, cleanup and those routes).

## Deliverable report

Use the format from `context/ai-workflow.md` §3, plus:

1. The edge-case table.
2. The fresh-clone log (commands, timing, README fixes).
3. The list of removed code and files, and any dependency-removal candidates awaiting approval.
4. The exact proposed text for the `CLAUDE.md` "Common commands" table, based on the real scripts (don't apply it; I will).
