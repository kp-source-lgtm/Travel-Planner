# Travel planner

Angular + TypeScript travel planner with validated domain data, versioned browser storage, and reusable UI components.

## Run and verify

- `npm start`: development server at http://localhost:4200.
- `npm run check`: architecture boundaries, production build, and unit/integration tests.
- `npm test -- --watch=false`: tests only.
- `npm run check:architecture`: enforce allowed dependencies and reject dependency cycles.

Open `/trips` to see saved trips, or `/trips/new` to create one with a name, destination, inclusive date range, currency, budget, and destination time zone. Empty itinerary days are generated automatically. `/trips/tokyo-demo` remains an optional sample and is created only when no saved demo exists. Adds, edits, deletes and resets are persisted after each successful action. Browser storage is specific to the origin and device; this is not cloud synchronization.

## Structure

```text
src/app/
  core/
    domain/          Framework-independent types, constructors, validation, commands, selectors
    data/            Demo fixture
    data-access/     Async repository contract and localStorage adapter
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
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for design decisions and extension recipes, [docs/DESIGN_CLASS_DIAGRAM.md](./docs/DESIGN_CLASS_DIAGRAM.md) for the living UML class diagrams, and [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) for the functional and non-functional requirements catalog.

## Current behavior

- A form emits validated ActivityDraft data. The page captures the destination day and issues a store command.
- The store validates the command, saves through the repository, and publishes the new trip only after success.
- A failed write preserves both the displayed trip and form input. Duplicate pending commands are rejected.
- Switching days or starting a different edit with a dirty draft requires confirmation. Deletion and demo reset require confirmation.
- Trips with no days have a supported empty state. Removing a day with activities is rejected until activities are explicitly moved or deleted.
- Activity position determines display order. Scheduled time is separate and is never changed by moving/reordering.
- Costs use integer minor units and one currency per trip. Currency changes are deliberately excluded from the metadata edit command; conversion needs an explicit future workflow.
- The local repository validates schema versions, revisions, identities, references, dates, costs, locations, and ordering. Corrupt/newer-format records are left untouched.
- Each route page owns its store. The repository is shared. Missing non-demo trips show an error rather than silently creating demo data.

## Limits and next features

There is no calendar editor for existing trips, map, drag-and-drop control, backend, or currency-conversion workflow yet. The domain already exposes commands for activity movement/order, metadata updates, and itinerary replacement.

Local storage serializes a whole trip per save. Domain validation caps a trip at 3,660 days and 10,000 activities; this is a supported-data bound, not a performance guarantee for all devices. For much larger data, implement an IndexedDB or server adapter and measure before adding more state machinery.

Web Locks serialize local writes across cooperating tabs where supported. Revision checks detect stale writers. On browsers without Web Locks, cross-tab checks are best-effort; localStorage is not a transactional multi-user database.
