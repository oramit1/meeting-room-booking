# CLAUDE.md

Meeting Room Booking System for a coworking space: Angular + NestJS + PostgreSQL, built as a 2-hour interview exercise.

## Read first, every session

These files are imported into context automatically:

@context/architecture.md
@context/ai-workflow.md

- `context/architecture.md`: requirements, design decisions, DB schema, API contracts, edge cases. **The source of truth.**
- `context/ai-workflow.md`: how you work here, hard boundaries, standards, definition of done. **Not optional.**

Before your first task in a session, confirm in one line that you have read both files, and name the architecture section(s) the task relates to. If anything in a task conflicts with these files or is unclear, stop and ask.

## The five rules that matter most

1. **Plan, then wait for approval**, before writing non-trivial code. One small task at a time.
2. **Don't break anything:** no schema or migration changes, new dependencies, git operations, deletions or unrelated edits without explicit approval.
3. **Overlap prevention lives in Postgres** (`EXCLUDE` constraint). Never replace it with an app-only check, and never weaken it.
4. **Verify before reporting:** build, lint, type check and tests must actually run. Report what you ran.
5. **Two failed fixes on the same error → stop** and explain. Don't guess.

## Repo layout

```
/backend    NestJS API (modules: auth, rooms, bookings, events; migrations; seed)
/frontend   Angular SPA (features: login, dashboard, my-bookings; core: auth interceptor, api, time service)
docker-compose.yml        PostgreSQL
CLAUDE.md                 agent entry point
context/architecture.md   design and contracts
context/ai-workflow.md    agent rules
```

## Common commands

> Fill these in once the skeleton exists. Until then, check each project's `package.json` and don't guess script names.

| Task | Command |
|---|---|
| Start DB | `docker compose up -d` |
| Backend dev | `cd backend && npm run start:dev` |
| Backend tests | `cd backend && npm test` |
| Run migrations | `cd backend && npm run migration:run` |
| Seed | `cd backend && npm run seed` |
| Frontend dev | `cd frontend && npm start` |
| Frontend tests | `cd frontend && npm test -- --watch=false` |

## Current build order (see context/architecture.md §10)

1. Skeleton, migrations and seed ✅
2. Auth and `POST /bookings` (constraint and idempotency), booking form, dashboard list, tests ✅
3. Cancel, "my bookings", manager view, dashboard polling (SSE deferred), tests, README ✅
4. UI/UX polish (after the time box): `context/features/04-ui-ux-polish.md`