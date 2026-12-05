# Functional & Non-Functional Requirements — Travel Planner

> **Living Specification:** Requirements use stable category prefixes (`FR-<AREA>-##` and `NFR-<AREA>-##`) so new capabilities can be appended without renumbering existing items. Each entry tracks its current status (`Implemented`, `Partial`, or `Planned`) and links to the code or test that verifies it.

---

## 1. Functional Requirements (FR)

### 1.1 Trip Catalog & Creation (`FR-TRIP`)

| ID | Requirement | Status | Verification / Source |
| :--- | :--- | :--- | :--- |
| **FR-TRIP-01** | Users can view a catalog of all valid saved trips sorted alphabetically, displaying title, destination, inclusive date range, and day count. | Implemented | `trip-list-page.ts`, `local-trip-repository.spec.ts` |
| **FR-TRIP-02** | If unreadable or corrupt trip records exist in storage, the catalog preserves them untouched and notifies the user with the count of unreadable records while still listing valid trips. | Implemented | `trip-list-page.ts`, `local-trip-repository.spec.ts` |
| **FR-TRIP-03** | Users can create a custom trip with a title (`1–200` chars), destination (`1–200` chars), inclusive start/end dates (`<= 3,660` days), supported currency (`AUD`, `USD`, `EUR`, `JPY`), total non-negative budget, and valid IANA destination time zone. | Implemented | `trip-form.ts`, `trip-creation.spec.ts`, `create-trip-page.spec.ts` |
| **FR-TRIP-04** | Creating a trip automatically generates chronologically ordered empty `ItineraryDay` entries using UTC calendar arithmetic so daylight-saving transitions never skip or duplicate dates. | Implemented | `trip-creation.ts`, `trip-creation.spec.ts` |
| **FR-TRIP-05** | Users can open an optional sample itinerary (`/trips/tokyo-demo`), which is seeded only when requested and can be reset back to its initial fixture after user confirmation. | Implemented | `demo-trip.ts`, `trip-store.ts`, `trip-page.ts` |
| **FR-TRIP-06** | Navigating to a non-existent non-demo trip ID displays a clear error state with a retry control instead of silently substituting sample data. | Implemented | `trip-page.html`, `app.spec.ts` |
| **FR-TRIP-07** | Users can edit an existing trip's metadata (`title`, `destination`, `timeZone`, `budgetMinor`) from the trip page. *(Domain command & store method implemented; UI dialog pending.)* | Partial | `trip-commands.ts` (`updateTripDetails`), `trip-store.ts` |
| **FR-TRIP-08** | Users can modify a trip's calendar date range and day titles, with safeguards requiring occupied days' activities to be moved or deleted before those days are removed. *(Domain command & store method implemented; UI editor pending.)* | Partial | `trip-commands.ts` (`replaceDays`), `trip-store.spec.ts` |
| **FR-TRIP-09** | Users can permanently delete a saved trip from the catalog or trip page after explicit confirmation. | Planned | Extend `TripRepository.delete`, `TripCatalog`, and `TripListPage` |
| **FR-TRIP-10** | Users can export a trip to portable JSON / `.ics` calendar format and import a validated JSON backup. | Planned | Validate imports via `parseTrip()` in `trip-validation.ts` |

---

### 1.2 Itinerary & Activity Management (`FR-ITIN`)

| ID | Requirement | Status | Verification / Source |
| :--- | :--- | :--- | :--- |
| **FR-ITIN-01** | Users can switch between itinerary days on a trip and view activities belonging to the selected day in explicit `position` order. | Implemented | `trip-page.html`, `trip-selectors.ts` (`indexActivities`) |
| **FR-ITIN-02** | Users can add an activity to the selected day with a title, destination-local 24-hour time (`HH:mm`), category (`food`, `transport`, `accommodation`, `sightseeing`, `other`), cost (`0` allowed), and optional location, per-leg travel mode, and notes (`<= 5,000` chars). | Implemented | `activity-form.ts`, `activity-form.spec.ts`, `app.spec.ts` |
| **FR-ITIN-03** | Users can edit any existing activity's fields or clear its optional location, notes, or travel-mode override without altering its identity, day assignment, or position. | Implemented | `trip-commands.ts` (`updateActivity`), `activity-form.ts` |
| **FR-ITIN-04** | Users can delete an activity after confirmation, automatically compacting remaining positions within that day to stay zero-based and contiguous. | Implemented | `trip-commands.ts` (`removeActivity`), `app.spec.ts` |
| **FR-ITIN-05** | Users can reorder activities within a day (`Move up` / `Move down`) independently of scheduled `HH:mm` clock time. | Implemented | `activity-card.ts`, `trip-page.ts` (`moveOffset`), `app.spec.ts` |
| **FR-ITIN-06** | Users can move an activity across different days via drag-and-drop or a day target picker while preserving scheduled time. *(Domain & store implemented; cross-day UI control pending.)* | Partial | `trip-commands.ts` (`moveActivity`), `trip-store.ts` |
| **FR-ITIN-07** | Switching days, starting another edit, navigating routes, or closing the browser tab while holding unsaved form edits prompts the user before discarding changes. | Implemented | `trip-page.ts`, `create-trip-page.ts`, `app.spec.ts` |

---

### 1.3 Budget & Money Tracking (`FR-BUDG`)

| ID | Requirement | Status | Verification / Source |
| :--- | :--- | :--- | :--- |
| **FR-BUDG-01** | The trip page displays total budget, planned spending across all days, and remaining balance formatted in the trip's currency. | Implemented | `budget-summary.ts`, `money.pipe.ts`, `app.spec.ts` |
| **FR-BUDG-02** | Exceeding the trip budget visually and semantically flags the remaining balance as over-budget. | Implemented | `budget-summary.ts`, `trip-selectors.ts` (`summarizeBudget`) |
| **FR-BUDG-03** | Currency validation enforces currency-specific decimal precision (`0` decimals for `JPY`; up to `2` decimals for `AUD`, `USD`, `EUR`) and revalidates amounts when currency changes. | Implemented | `money.ts` (`parseCostMinor`), `trip-form.spec.ts` |
| **FR-BUDG-04** | Users can inspect planned spending broken down by activity category (`food`, `transport`, `accommodation`, `sightseeing`, `other`). *(Selector implemented; UI breakdown pending.)* | Partial | `trip-selectors.ts` (`spendingByCategory`) |
| **FR-BUDG-05** | Users can convert a trip's currency using an explicit exchange rate that converts both `budgetMinor` and all `activity.costMinor` values atomically. | Planned | Dedicated domain command in `trip-commands.ts` |

---

### 1.4 Map, Places & Route Modeling (`FR-MAP`)

| ID | Requirement | Status | Verification / Source |
| :--- | :--- | :--- | :--- |
| **FR-MAP-01** | Located activities on the selected day are assigned sequential 1-based stop numbers (`1`, `2`, `3`...) displayed consistently on both itinerary rows and map markers. | Implemented | `route.ts` (`extractDayStops`), `activity-card.ts`, `google-map-canvas.ts` |
| **FR-MAP-02** | Consecutive located stops on a day are paired into route legs showing travel duration and distance, plus total day distance and travel time on the map header. | Implemented | `route.ts`, `trip-map.ts`, `trip-page.html` |
| **FR-MAP-03** | Travel mode (`walking`, `transit`, `driving`, `bicycling`) is configurable per leg/activity (persisted on the activity) and falls back to a selectable day-level default mode when unset. | Implemented | `trip.ts`, `trip-page.html`, `app.spec.ts`, `route.spec.ts` |
| **FR-MAP-04** | When sequential activity clock times leave less gap than the computed leg duration requires, the itinerary highlights a schedule conflict warning showing available vs. required time. | Implemented | `route.ts` (`detectScheduleConflicts`), `trip-page.html`, `route.spec.ts` |
| **FR-MAP-05** | Users can attach a location to an activity by searching place suggestions (Google Places / Geocoder), clicking directly on the map (`Pick on map`), or entering latitude/longitude manually. | Implemented | `google-place-gateway.ts`, `google-map-canvas.ts`, `activity-form.ts` |
| **FR-MAP-06** | Clicking a stop badge in the list or a marker on the map highlights the active stop across both views; multi-stop days auto-fit the map viewport bounds cleanly. | Implemented | `trip-map-store.ts`, `google-map-canvas.ts` |
| **FR-MAP-07** | When offline, in headless tests, or without a configured Google Maps API key (or when a regional route such as Japan transit is unavailable), the app automatically falls back to Haversine leg estimates (`(est.)`) and an interactive SVG route schematic. | Implemented | `google-route-gateway.ts`, `trip-map.ts`, `trip-map-store.spec.ts` |

---

### 1.5 Multi-Device Sync & Collaboration (`FR-SYNC` — Future Roadmap)

| ID | Requirement | Status | Verification / Source |
| :--- | :--- | :--- | :--- |
| **FR-SYNC-01** | Persist and load trips via a remote HTTP API (`HttpTripRepository`) enforcing `expectedRevision` atomically with HTTP `ETag` / `If-Match` headers. | Planned | Implement `TripRepository` in `core/data-access/` |
| **FR-SYNC-02** | Authenticate users and scope cloud-saved trips to user accounts, with optional migration of local browser trips on sign-in. | Planned | Future `AuthGateway` port |
| **FR-SYNC-03** | Generate read-only or collaborative share links for trips. | Planned | Future sharing module |

---

## 2. Non-Functional Requirements (NFR)

### 2.1 Architectural Integrity & Modularity (`NFR-ARCH`)

| ID | Requirement | Target / Rule | Status | Verification / Source |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-ARCH-01** | **Pure Domain Kernel** | `core/domain/` must have zero imports from Angular, RxJS, browser storage, or Google Maps SDKs. | Implemented | `scripts/check-architecture.mjs` |
| **NFR-ARCH-02** | **Acyclic Inward Dependencies** | Relative imports must obey layer rules (`domain <- data-access <- state <- features`) with zero dependency cycles. | Implemented | `npm run check:architecture` (33 files checked) |
| **NFR-ARCH-03** | **Vendor SDK Isolation** | All `google.maps.*` references must remain confined to `core/data-access/google/`; UI and state layers interact strictly through abstract gateways. | Implemented | `map-gateways.ts`, `google-maps-types.ts` |
| **NFR-ARCH-04** | **Store-Independent Leaf Forms** | Form and card components (`ActivityForm`, `ActivityCard`, `TripForm`, `BudgetSummary`) must communicate solely via typed inputs/outputs with no store or repository injection. | Implemented | `scripts/check-architecture.mjs`, component specs |

### 2.2 Data Integrity, Safety & Persistence (`NFR-DATA`)

| ID | Requirement | Target / Rule | Status | Verification / Source |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-DATA-01** | **Runtime Boundary Validation** | Untrusted JSON from `localStorage` or external APIs must pass through `parseTrip()` / `parsePlace()` before entering state; TypeScript casts alone are forbidden. | Implemented | `trip-validation.ts`, `trip.spec.ts` |
| **NFR-DATA-02** | **Deep Immutability** | All domain entities and derived projections in state must be deeply frozen (`Object.freeze`) so accidental UI mutation cannot corrupt state. | Implemented | `primitives.ts` (`immutable`), `trip.spec.ts` |
| **NFR-DATA-03** | **Exact Integer Money & Metrics** | Monetary values use integer minor units (`0 .. 1,000,000,000,000`) with safe-integer overflow checks; route distances/durations use non-negative safe integers. | Implemented | `money.ts`, `route.ts`, `trip.spec.ts` |
| **NFR-DATA-04** | **Non-Destructive Schema Versioning** | Stored records carry an explicit `schemaVersion` (`v2`, migrating `v1` records cleanly). Corrupt records or unknown newer versions (`v3+`) must never be overwritten or silently discarded. | Implemented | `local-trip-repository.ts`, `local-trip-repository.spec.ts` |

### 2.3 Concurrency & Async Reliability (`NFR-CONC`)

| ID | Requirement | Target / Rule | Status | Verification / Source |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-CONC-01** | **Pessimistic Persistence** | UI state updates publish only after repository acknowledgement; failed writes preserve both the prior trip snapshot and the user's unsaved form input. | Implemented | `trip-store.ts`, `trip-store.spec.ts` |
| **NFR-CONC-02** | **Cross-Tab Serialization & Conflict Detection** | Local writes serialize via the Web Locks API where available and verify `expectedRevision`, surfacing a typed `conflict` error with a reload option if modified elsewhere. | Implemented | `local-trip-repository.ts`, `trip-page.html` |
| **NFR-CONC-03** | **Stale Async Cancellation** | Monotonic generation counters (`loadGeneration`, `routeGeneration`, `searchGeneration`) discard out-of-order load, save, route, and autocomplete responses. | Implemented | `trip-store.spec.ts`, `trip-map-store.spec.ts` |

### 2.4 Performance & Bundle Efficiency (`NFR-PERF`)

| ID | Requirement | Target / Rule | Status | Verification / Source |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-PERF-01** | **Bundle & Style Budgets** | Initial production bundle `< 500 kB` warning (`1 MB` max); per-component CSS `< 4 kB` warning (`8 kB` max); all route pages lazy-loaded. | Implemented | `angular.json`, `npm run build` (~280 kB raw / ~77 kB gzip) |
| **NFR-PERF-02** | **Lazy Maps SDK & Outside-Zone Rendering** | Google Maps JS SDK loads only on trip routes; map pan/zoom/marker rendering executes via `NgZone.runOutsideAngular` with `OnPush` change detection everywhere. | Implemented | `google-maps-loader.ts`, `google-map-canvas.ts` |
| **NFR-PERF-03** | **Indexed Lookups & Route Caching** | Day switching uses cached `ReadonlyMap` lookups (`O(1)`); computed Google route legs are cached in memory and `localStorage` (`<= 200` LRU entries) to avoid redundant API calls and billing. | Implemented | `trip-selectors.ts`, `google-route-gateway.ts`, `trip-store.spec.ts` |

### 2.5 Accessibility, UX Quality & Security (`NFR-A11Y` / `NFR-SEC` / `NFR-TEST`)

| ID | Requirement | Target / Rule | Status | Verification / Source |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-A11Y-01** | **WCAG AA Contrast & Focus** | All body and secondary text maintains `>= 4.5:1` contrast (currently `>= 5.84:1`); interactive elements provide visible `3px` `:focus-visible` outlines, semantic landmarks, `aria-invalid`, `aria-busy`, and `role="alert"` / `role="status"` announcements. | Implemented | `styles.css`, component templates, `out/deslopify-ui/report.md` |
| **NFR-A11Y-02** | **Responsive & Authentic UI** | Layouts adapt cleanly from `320px` mobile viewports up to `1180px` desktop split-views without decorative AI-slop anti-patterns (no unmeaningful badges, uppercase eyebrows, or nested card clutter). | Implemented | `styles.css`, `trip-page.css`, `out/deslopify-ui/report.md` |
| **NFR-SEC-01** | **Untracked Secrets & Input Bounds** | API keys reside in gitignored `public/maps-config.local.json` (never committed to source); all IDs (`^[a-zA-Z0-9_-]{1,100}$`), strings, polylines, and collection counts (`<= 3,660` days, `<= 10,000` activities) are strictly bounded. | Implemented | `.gitignore`, `primitives.ts`, `trip-validation.ts`, `route.ts` |
| **NFR-TEST-01** | **Strict Compiler & Headless Test Suite** | TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and Angular `strictTemplates` enabled; `npm run check` verifies architecture, production build, and Vitest suites without real network or browser WebGL dependencies. | Implemented | `tsconfig.json`, `package.json` (`45` tests across `11` suites) |

---

## 3. How to Add or Update Requirements

1. **Assign the next sequential ID** under an existing prefix (`FR-TRIP`, `FR-ITIN`, `FR-BUDG`, `FR-MAP`, `FR-SYNC`, `NFR-ARCH`, `NFR-DATA`, `NFR-CONC`, `NFR-PERF`, `NFR-A11Y`, `NFR-SEC`, `NFR-TEST`), or introduce a new 3–5 letter prefix for a new bounded context (e.g., `FR-SHARE-01`).
2. **Never reuse retired IDs**—mark deprecated requirements as `Retired` with a brief rationale so historical references in commits and ADRs stay unambiguous.
3. **Move `Planned` -> `Partial` -> `Implemented`** only when accompanied by automated test coverage or static check verification in the **Verification / Source** column.
