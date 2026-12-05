# Travel planner architecture

## Objective and implemented plan

The foundation should make new features additive, keep invalid data out of application state, and remain understandable for someone learning Angular.

1. Extract framework-independent domain types, validation, money helpers, immutable commands, and selectors.
2. Separate async persistence behind a repository with schema versions and revision checks.
3. Scope state to each trip page and model loading/saving/failure explicitly.
4. Decouple forms from the store; split the page into focused components.
5. Establish ordering, empty-trip, date-change, currency, and draft-loss policies.
6. Enable stronger compiler checks and protect boundaries with automated checks.
7. Test domain rules, storage failure modes, async races, and real UI interactions.

## Dependency direction

```mermaid
flowchart TD
  Shell[App shell, guards, auth interceptor] --> Auth[AuthSession]
  AuthPage[AuthPage] --> Auth
  Auth --> AuthPort[AuthGateway port]
  HttpAuth[HttpAuthGateway] --> AuthPort
  HttpAuth --> Domain
  HttpAuth -- /api/auth --> Server
  List[TripListPage] --> Catalog[TripCatalog]
  List --> Import[LegacyTripImport]
  Catalog --> Contract
  Import --> Contract
  Import --> Legacy[LEGACY_TRIP_REPOSITORY = LocalTripRepository]
  Page[TripPage] --> State[TripStore]
  Page --> MapState[TripMapStore]
  Page --> UI[ActivityForm / ActivityCard / BudgetSummary / TripMap]
  State --> Contract[TripRepository contract]
  State --> Domain[Domain commands, selectors, and route model]
  MapState --> State
  MapState --> MapPorts[PlaceGateway / RouteGateway / MapCanvasGateway]
  MapState --> Domain
  Local[LocalTripRepository] --> Contract
  Local --> Domain
  Http[HttpTripRepository] --> Contract
  Http --> Domain
  Http -- /api/trips --> Server[Fastify + SqliteTripStore in server/]
  Server --> Domain
  Google[Google Maps JS SDK adapters] --> MapPorts
  Google --> Domain
  UI --> Domain
  App[Application configuration] --> Http
  App --> HttpAuth
  App --> Legacy
  App --> Google
```

> Companion living documents: [docs/DESIGN_CLASS_DIAGRAM.md](./docs/DESIGN_CLASS_DIAGRAM.md) (UML class diagrams across all layers), [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) (traceable FR & NFR catalog), [docs/SQLITE_BACKEND_PLAN.md](./docs/SQLITE_BACKEND_PLAN.md) (Fastify + `node:sqlite` backend plan, schema v1) and [docs/COMPLETION_PLAN.md](./docs/COMPLETION_PLAN.md) (accounts, schema v2, and the remaining roadmap).

The domain imports no Angular or storage APIs. Presentational activity components do not import the store or repository. The state layer does not import the demo or feature components. Application configuration wires the demo seed, the HTTP trip repository, the legacy browser repository used only for import, the auth gateway, and the HTTP interceptor that adds `X-Expected-User`. Data access never imports state: anything it needs from the signed-in session is provided through a token wired in `app.config.ts`. Nothing in `src/app/` imports `server/`, and `server/` imports only itself and `core/domain/`.

The architecture script checks static relative imports, type imports, exports, and literal lazy imports, plus cycles. It supports this project's current relative-import convention; update it if introducing path aliases or generated imports.

## Classes versus types

Use interfaces for immutable serializable data: Trip, Activity, ItineraryDay, Place, User, Credentials, and command inputs. Use classes where there is behavior/lifecycle: stores (TripStore, TripCatalog, AuthSession, LegacyTripImport), adapters (LocalTripRepository, HttpTripRepository, HttpAuthGateway), server stores (SqliteTripStore, AccountStore), and Angular components. Inheritance is limited to the small port contracts (TripRepository, AuthGateway and the map gateways).

TripId, DayId, ActivityId, LocalDate, LocalTime, and MinorUnits are branded types. Their constructors validate primitive input; their distinct types prevent accidental mixing of IDs. Runtime decoders are still mandatory for JSON: a cast does not validate data.

ActivityDraft describes add/edit form values. ActivityPatch is an explicit partial update of editable fields. Identity, day and order cannot be changed through an edit patch. Movement has its own command.

Exact optional property types and unchecked-index checks complement strict TypeScript/template checking. Avoid non-null assertions for business state.

## Domain invariants

- IDs are bounded URL-safe strings; IDs are unique within the trip.
- Days have valid calendar dates in strictly increasing order.
- Activities reference existing days.
- Positions are zero-based and contiguous within a day. Movement optionally accepts an insertion position; without one it appends.
- Replacing itinerary days cannot orphan activities. An empty trip is valid only when it has no activities.
- Times are destination-local HH:mm, not UTC instants. The trip time zone provides context. Features requiring actual instants or daylight-saving ambiguity resolution need an explicit conversion workflow.
- One currency per trip. Each amount is an integer minor-unit value between zero and 1,000,000,000,000. Combined totals must remain safe integers.
- Metadata updates cannot change currency. A future conversion command must explicitly convert both the budget and every activity.
- Domain entities and nested objects are frozen. Commands return new arrays/objects and preserve unchanged entity references where possible.

parseTrip is the untrusted-data boundary. It reconstructs a clean object, validates fields and cross-entity references, and freezes the result. parseActivity and the primitive validators are shared by commands and UI validation.

## Persistence contract

TripRepository.load(id) returns a StoredTrip or null. save(trip, expectedRevision) returns the authoritative StoredTrip or rejects. null expectedRevision means create-only. A numeric revision means compare-and-save.

The production adapter is `HttpTripRepository` against the SQLite API, which enforces revisions atomically (`ETag` / `If-Match` checked inside `BEGIN IMMEDIATE` transactions) and scopes every trip to the signed-in account. Its schema is versioned in `schema_migrations` (v1 trips, v2 accounts with `owner_id` in every key); migrations are append-only and rebuild tables with SQLite's documented procedure.

`LocalTripRepository` is kept only as the source for importing trips saved in the browser before the SQLite switch. It uses one key per trip, `travel-planner:trip:<id>`, holding `schemaVersion` (currently 2, with an explicit v1-to-v2 migration in `decodeStoredTrip`), `revision`, and `trip`; unsupported newer versions remain untouched. It validates reads and writes, reports access/quota failures, and never overwrites corrupt records. Web Locks serialize cooperating writers where available. It has no cross-device sync, authentication, or unlimited storage.

Successful saves return canonical data to the store. The SQLite server normalizes data (for example, activity order); the store must use the returned trip rather than assume the submitted object is authoritative.

## State and concurrency

TripStore, TripCatalog and LegacyTripImport are provided at their page components. AuthSession is the one root-provided store: it holds the signed-in user (unknown/signed-in/signed-out), restores it once at startup, and is expired by any `401` from the trip API. Loading states are idle/loading/ready/error; save states are idle/saving/error. Only ready state contains a trip and revision. Selected day is nullable and repaired after load or itinerary changes.

Commands are pessimistic: persist first, publish after acknowledgement. Every HTTP request is bounded by a 15-second timeout that surfaces as a `storage` failure, so no operation can stay pending forever. The page displays pending state and disables controls; the store independently rejects overlapping writes. Failure preserves the previous snapshot. Load-generation tokens prevent stale load/save responses from replacing a newer active trip.

A failed save returns a typed Result with an error code. UI can distinguish validation, conflict, storage, missing data, and busy operations without parsing messages. On conflict, the page offers reloading; drafts require confirmation before being discarded.

## UI responsibilities

ActivityForm receives explicit day/currency/editing context and emits a validated ActivityDraft. It has no persistence dependency. completed acknowledges success; until then the input remains intact. busy disables submission and saveError displays failure.

TripPage handles orchestration, saving, confirmations, and feedback. It captures day and edit identity before awaiting a save. Dirty drafts are protected on day switches, edit changes, route departure, and browser unload. The browser controls whether its unload warning appears.

ActivityCard and BudgetSummary are display components with typed inputs and outputs. App is a router shell with a header showing the signed-in user and a sign-out button. AuthPage handles sign-in and sign-up with inline validation from the shared account rules. Route guards send signed-out users to `/sign-in?returnUrl=…` (only `/trips` URLs are accepted as return targets) and signed-in users away from the auth pages. Trip and auth pages are lazy loaded.

## Performance choices

- OnPush components and stable ID tracking keep rendering focused.
- Computed selectors cache spending and per-day activity indexes.
- Day selection uses an indexed lookup and does not rescan/re-sort the whole itinerary or recalculate spending.
- Money formatters are cached by currency in a pure pipe.
- Domain commands use immutable updates; unchanged records can retain identity.
- Full validation and serialization are O(n) work per saved snapshot, in the browser and again on the server, which rewrites a trip's day and activity rows on each save. Decoders reconstruct canonical objects, so reference sharing is not guaranteed across repository saves.
- The catalog is a SQL summary projection, so listing does not load activities.
- Trip size is bounded. No claim of constant-time writes or benchmark guarantee is made.

Profile a real workload before adding normalized global entity stores, worker threads, or incremental persistence. A large state library is not required for the current scope.

## Adding features

### A new activity field

Extend Activity and ActivityDraft/ActivityPatch, update parseActivity, update the form if editable, and add tests. If required in saved data, add a schema migration. Optional fields need a documented default/absence meaning.

### Drag and drop

TripPage translates a drop within the selected day into an insertion index and calls `store.moveActivity(activityId, destinationDayId, insertionIndex)`, the same command used by the keyboard-accessible Move up and Move down actions. ActivityCard exposes a drag handle as a display control. Scheduled time is never used as the ordering key.

### Trip dates

Build a calendar form that submits DayDraft values to replaceDays. Prompt the user to move/delete activities before removing occupied days. Never silently drop them.

### Backend

The backend (`server/`) pairs **Fastify** with Node's built-in **`node:sqlite` (`DatabaseSync`)** over three normalized tables (`trips`, `itinerary_days`, `activities`) in `WAL` mode with `PRAGMA foreign_keys = ON`. Because `core/domain/` has zero framework dependencies, the server imports `parseTrip()` directly to validate every incoming write before opening a `BEGIN IMMEDIATE` transaction. Tables are `STRICT`; since schema v2 every key starts with `owner_id`, and activities link to days through `(owner_id, trip_id, day_id)` because trip ids repeat across users and day ids repeat across trips.

The API (`/api/trips`) answers `412` when an `If-Match` / `If-None-Match` precondition fails, `428` when a `PUT` sends neither or both, and `400` when the body's trip id differs from the URL. Errors are always `{ code, message }`, every response carries `Cache-Control: no-store`, request bodies are capped at 2 MB, and the server listens on `127.0.0.1` only. The product is local-only by decision: accounts are created by people at this computer, and there is no public sign-up, hosting, deployment or email. Do not add non-loopback binding, proxy trust, `Secure`-cookie hosting setups or deployment configuration. Data lives in `data/travel-planner.db` (override with `TRIPS_DB`; port with `PORT`).

Accounts (schema `v2`): `users` and `sessions` tables, and `owner_id` as the first column of every trip, day and activity key, so trip ids are unique per user (each user can have their own `tokyo-demo`). Trips saved before accounts existed are stored with `owner_id = ''` and claimed by the first account in the same transaction that creates it. `SqliteTripStore` methods take the owner first; another user's trip behaves exactly like a missing one. Passwords use salted `scrypt`; sessions are random tokens stored as SHA-256 and sent in an `HttpOnly; SameSite=Strict` cookie. An `onRequest` hook rejects any `Host` or `Origin` that is not loopback (`403`), which together with `SameSite=Strict` is the CSRF and DNS-rebinding defence. Trip routes also compare an `X-Expected-User` header with the session and answer `401` on a mismatch, so a tab still showing another account cannot write into the signed-in one.

On the client, the root `AuthSession` (`core/state/`) holds the signed-in user behind the `AuthGateway` port (`HttpAuthGateway`). Guards send signed-out users to `/sign-in?returnUrl=…`, and a `401` from any trip request expires the session and redirects there, respecting the unsaved-draft guard.

On the client, `HttpTripRepository` extends `TripRepository` using `HttpClient`, sends `If-None-Match: *` on create and `If-Match: "v<revision>"` on updates/deletes, decodes responses through `parseTrip()` and `parseTripSummary()`, maps HTTP statuses to the existing `AppError` codes, and swaps into `app.config.ts` with a single DI provider change while preserving all store operation-state and repository contract tests. `scripts/check-architecture.mjs` prevents `src/app/` from importing `server/` and restricts `server/` imports to `core/domain/`.

### New trip UI

TripForm emits CreateTripInput to CreateTripPage. TripCatalog generates a new TripId, calls the pure createTrip factory, saves with expectedRevision null, and returns the saved ID for navigation. The domain generates inclusive calendar dates with UTC date arithmetic so daylight-saving changes cannot skip or duplicate days. New trips have no activities.

The repository list method returns validated catalog entries (a TripSummary plus the trip's revision) and an unreadable-record count. Deleting from the list sends that revision, so a trip changed or deleted elsewhere is never removed blindly: on a conflict the catalog reloads and the confirmation closes for a fresh review. The local adapter enumerates per-trip keys without maintaining a second index that could drift out of sync. Invalid records are preserved and reported while valid trips remain accessible. TripListPage is the default home page; the demo is optional. The local adapter validates full snapshots when listing; the HTTP adapter reads a SQL summary projection instead, sorts it with the same comparator, and always reports `unreadableCount: 0` (a corrupt row surfaces as a `storage` error when that trip is opened).

Browser trips saved before the SQLite switch are imported by `LegacyTripImport` (page-scoped, provided by `TripListPage`). `app.config.ts` provides the old `LocalTripRepository` through `LEGACY_TRIP_REPOSITORY`; a trip is pending only while its id is missing from the server catalog, imports use create-only saves, and browser records are never modified, so the prompt disappears once every trip is on the server and returns if the database is reset.

### Currency conversion

Create a dedicated command with an explicit conversion policy and rate provenance. Re-labeling currency without converting amounts is intentionally unsupported.

## Verification

`npm run verify` is the single definition of done, locally and in CI: `npm run check`, then the Playwright end-to-end suite (`e2e/`, real browser against a throwaway database, Google Maps blocked, a fresh account per test), then `scripts/e2e-summary.mjs`, which prints a short failure summary. GitHub Actions (`.github/workflows/ci.yml`) runs `check` and the Prettier check on Linux and Windows and the end-to-end suite on Linux for every push and pull request. A committed pre-commit hook (`.githooks/`, `npm run hooks:install`) runs the architecture check and Prettier on staged files.

npm run check runs import-boundary/cycle checks (client and server), the server type check, the production build, and the frontend and server Vitest suites. Server tests cover the SQL constraints, migrations (including v1 to v2), transactions and rollbacks, sign-up/sign-in/sessions, rate limits, per-user scoping, and the Host/Origin allowlist. Frontend tests cover domain invariants and ordering, exact money, readonly data, invalid JSON, schema/revision failures, storage failures, empty trips, stale responses, duplicate saves, and routed add/edit/delete and draft protection.
