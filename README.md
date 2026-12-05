# Travel planner

[![CI](https://github.com/kp-source-lgtm/Travel-Planner/actions/workflows/ci.yml/badge.svg)](https://github.com/kp-source-lgtm/Travel-Planner/actions/workflows/ci.yml)

Angular + TypeScript travel planner with validated domain data, a local Fastify + SQLite trip API, and reusable UI components.

## Run and verify

- `npm start`: runs the trip API (http://127.0.0.1:3000) and the Angular dev server (http://localhost:4200) together; `/api` is proxied to the API. Requires Node 24+.
- `npm run start:api` / `npm run start:web`: either one on its own.
- `npm run check`: architecture boundaries, server type check, production build, and frontend and server tests.
- `npm run e2e`: end-to-end tests in Chromium against a throwaway database (first run: `npx playwright install chromium`). See [e2e/README.md](./e2e/README.md).
- `npm run verify`: everything CI runs (`check`, then `e2e`, then a short failure summary). Run it before calling work done.
- `npm run format:check`: Prettier check of the source, server, test and script files.
- `npm run hooks:install`: once per clone, enables the pre-commit hook (architecture check and Prettier on staged files).
- `npm test -- --watch=false`: frontend tests only.
- `npm run test:server`: server tests only (in-memory SQLite).
- `npm run check:architecture`: enforce allowed dependencies and reject dependency cycles.
- `npm run reset-password -- <username>`: set a new password for a local account (prompts for it) and sign that account out everywhere. There is no email-based reset.

Create an account at `/sign-up` (or sign in at `/sign-in`); every trip belongs to the signed-in account. The first account created also receives any trips saved before accounts existed. Then open `/trips` to see saved trips, or `/trips/new` to create one with a name, destination, inclusive date range, currency, budget, and destination time zone. Empty itinerary days are generated automatically. `/trips/tokyo-demo` remains an optional sample and is created only when no saved demo exists. Adds, edits, deletes and resets are persisted after each successful action to `data/travel-planner.db` on this machine. Accounts are local to this machine and the API listens on localhost only; this is not cloud synchronization.

## Structure

```text
src/app/
  core/
    domain/          Framework-independent types, constructors, validation, commands, selectors
    data/            Demo fixture
    data-access/     Async repository contract, HTTP adapter (default) and localStorage adapter
    state/           Page-scoped signal store and operation states
  features/
    activities/
      activity-form/ Store-independent add/edit form
      activity-card/ Display component with edit/delete outputs
    trips/
      trip-list-page/ Saved-trip catalog and optional demo link
      create-trip-page/ Creation orchestration and unsaved-draft protection
      trip-form/     Reusable trip details form
      trip-page/     Route container, commands, draft protection, feedback
      budget-summary/
  shared/            Pure money formatting pipe
  testing/           In-memory repository test adapter
  app.*              Application shell, dependency wiring and lazy routes
server/
  db/                SQLite connection, migrations and transactional trip store
  routes/            Fastify /api/trips routes
  app.ts, main.ts    API factory (testable with inject) and the loopback listener
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for design decisions and extension recipes, [docs/DESIGN_CLASS_DIAGRAM.md](./docs/DESIGN_CLASS_DIAGRAM.md) for the living UML class diagrams, [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) for the functional and non-functional requirements catalog, and [docs/SQLITE_BACKEND_PLAN.md](./docs/SQLITE_BACKEND_PLAN.md) for the SQLite backend implementation plan.

## Current behavior

- A form emits validated ActivityDraft data. The page captures the destination day and issues a store command.
- The store validates the command, saves through the repository, and publishes the new trip only after success.
- A failed write preserves both the displayed trip and form input. Duplicate pending commands are rejected.
- Switching days or starting a different edit with a dirty draft requires confirmation. Deletion and demo reset require confirmation.
- Trips with no days have a supported empty state. Removing a day with activities is rejected until activities are explicitly moved or deleted.
- Activity position determines display order. Scheduled time is separate and is never changed by moving/reordering.
- Costs use integer minor units and one currency per trip. Currency changes are deliberately excluded from the metadata edit command; conversion needs an explicit future workflow.
- Trips saved in this browser before the SQLite switch are offered for import on `/trips`. Importing copies only trips the server does not have yet and leaves the browser copies untouched.
- The SQLite server and the HTTP adapter validate every trip with the same domain decoder; saves use revision preconditions so stale tabs get a conflict instead of overwriting. The local repository (still available) validates schema versions, revisions, identities, references, dates, costs, locations, and ordering. Corrupt/newer-format records are left untouched.
- Each route page owns its store. The repository is shared. Missing non-demo trips show an error rather than silently creating demo data.

## Limits and next features

There is no calendar editor for existing trips, drag-and-drop control, trip sharing, email verification or email password reset, or currency-conversion workflow yet. The domain already exposes commands for activity movement/order, metadata updates, and itinerary replacement.

Each save sends and rewrites a whole trip. Domain validation caps a trip at 3,660 days and 10,000 activities; this is a supported-data bound, not a performance guarantee for all devices. For much larger data, measure first and consider per-activity endpoints before adding more state machinery.

The server checks revisions inside `BEGIN IMMEDIATE` transactions, so stale writers from any tab are rejected. If you switch back to the local adapter, Web Locks serialize writes across cooperating tabs where supported, and cross-tab checks are best-effort elsewhere.
