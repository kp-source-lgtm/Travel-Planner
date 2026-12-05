# Implementation Plan: Functional Map & Route Modeling (Google Maps)

This plan adds **itinerary route modeling** (travel modes, leg distances/durations, polylines, and schedule-overlap checks) and a **modular Google Maps integration** (interactive pins, route lines, place autocomplete, and map-click pin picking) while obeying every boundary enforced by [check-architecture.mjs](file:///C:/Users/toan2/Desktop/app/scripts/check-architecture.mjs).

---

## 1. Core Architectural Strategy: Isolating Google Maps Behind 3 Seams

Most Google Maps integrations leak `google.maps.*` globals into UI components and state stores, which breaks JSDOM/Vitest tests, bloats initial bundles, and locks business logic to one vendor's SDK.

To keep the existing inward-only dependency graph intact **without relaxing [check-architecture.mjs](file:///C:/Users/toan2/Desktop/app/scripts/check-architecture.mjs)**, all Google SDK code lives exclusively inside `src/app/core/data-access/google/`:

```mermaid
flowchart TD
  subgraph Features["features/ (OnPush UI, no SDK globals)"]
    TP["TripPage"]
    TM["TripMap component"]
    AF["ActivityForm (+ Place picker)"]
    AC["ActivityCard (+ Leg connector)"]
  end

  subgraph State["core/state/ (Page-scoped Signals)"]
    TS["TripStore (authoritative Trip)"]
    MS["TripMapStore (routes, active pin, search)"]
  end

  subgraph Domain["core/domain/ (Pure TS, zero imports)"]
    TR["trip.ts + route.ts (Place, TravelMode, DayRoute, feasibility)"]
  end

  subgraph DataAccess["core/data-access/ (Ports & Google Adapters)"]
    PG["PlaceGateway / RouteGateway / MapCanvasGateway"]
    GM["google/* (Loader, Places New, Routes v2, AdvancedMarker)"]
    FB["fallback/* (Haversine route estimator + manual coords)"]
  end

  TP --> TS
  TP --> MS
  TP --> TM
  TP --> AF
  TP --> AC
  TM --> MS
  TM --> Domain
  AF --> Domain
  AC --> Domain
  TS --> Domain
  MS --> Domain
  MS --> PG
  GM --> PG
  GM --> Domain
  FB --> PG
  FB --> Domain
```

> [!IMPORTANT]
> **Why `MapCanvasGateway` lives in `core/data-access/`:** Because `check-architecture.mjs` forbids `features/` from importing `core/data-access/` and keeps `features/` decoupled from external infrastructure, `TripMap` passes its host `HTMLElement` to `TripMapStore.attachCanvas(el)`, which delegates DOM WebGL rendering (`google.maps.Map`, `AdvancedMarkerElement`, `Polyline`) to `MapCanvasGateway`. Not a single `google.maps` type ever enters `features/`, `core/state/`, or `core/domain/`.

---

## 2. Route Modeling Design (`core/domain/`)

### Authoritative Intent vs. Derived Route Geometry
- **Persisted inside `Trip` (authoritative user intent):**
  - `Place` ([trip.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/domain/trip.ts#L19-L23)): add optional `placeId?: string` (Google Place ID for entrance-accurate routing, bounded `<= 300` chars) alongside existing `name`, `address`, and `coordinates`.
  - `Activity` ([trip.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/domain/trip.ts#L29-L40)): add optional `travelMode?: TravelMode` (`'walking' | 'transit' | 'driving' | 'bicycling'`) representing how the traveler moves *from* this activity to the next located activity on the same day.
- **Derived & Cached outside `Trip` (ephemeral/external computation):**
  - Turn-by-turn polylines, live transit durations, and road distances change when roads/schedules change and invalidate whenever an activity moves or is deleted. Keeping `DayRoute` out of `Trip` preserves pure synchronous domain commands while caching computed legs separately by `(origin, destination, mode)`.

### New Pure Domain Module: `src/app/core/domain/route.ts`
- **Types:**
  - `TravelMode = 'walking' | 'transit' | 'driving' | 'bicycling'`
  - `LocatedActivity`: narrowed `Activity` guaranteed to have `place.coordinates` + 1-based `stopNumber` for matching map pin numbers to list badges.
  - `RouteLegKey`: `{ fromActivityId, toActivityId, origin: Place & { coordinates: Coordinates }, destination: Place & { coordinates: Coordinates }, mode: TravelMode }`
  - `RouteLeg`: `{ fromActivityId, toActivityId, mode, distanceMeters: MinorUnits/int, durationSeconds: int, encodedPolyline?: string, estimated?: boolean }`
  - `ScheduleConflict`: `{ fromActivityId, toActivityId, availableSeconds: number, requiredSeconds: number }`
  - `DayRoute`: `{ dayId: DayId, stops: readonly LocatedActivity[], unlocatedCount: number, legs: readonly RouteLeg[], totalDistanceMeters: number, totalDurationSeconds: number, conflicts: readonly ScheduleConflict[] }`
- **Pure Functions & Invariants:**
  - `extractDayStops(activities: readonly Activity[])`: filters activities with valid `coordinates` in `position` order (never re-sorting by `time`, honoring the existing domain policy).
  - `buildRouteLegKeys(stops, defaultMode)`: pairs consecutive stops `(stops[i], stops[i + 1])`.
  - `detectScheduleConflicts(stops, legs)`: compares `HH:mm` start-time deltas against `leg.durationSeconds` and flags impossible transitions (e.g., 15 minutes scheduled between two stops that are 40 minutes apart by transit).
  - `decodePolyline(encoded: string): readonly Coordinates[]`: pure 30-line Google polyline decoder so polylines can be validated, bounded-box fitted, or rendered without requiring Google's geometry library in tests.

---

## 3. Google Maps Modular Integration (`core/data-access/google/`)

### 3.1 Lazy SDK Loader & Config (`google-maps-loader.ts`)
- **`GOOGLE_MAPS_CONFIG` token:** `{ readonly apiKey: string; readonly mapId?: string; readonly region?: string }` read at bootstrap in [app.config.ts](file:///C:/Users/toan2/Desktop/app/src/app/app.config.ts) (e.g., from `import.meta.env` / `window.__APP_CONFIG__` / Angular environment file—never hardcoded).
- **Zero initial bundle cost:** Uses Google's dynamic `importLibrary('maps')`, `importLibrary('marker')`, and `importLibrary('places')` only when `TripPage` mounts or place autocomplete is focused. `/trips` and `/trips/new` download zero Google Maps bytes.
- **Deduplicated & resilient:** Concurrent calls share a single in-flight Promise; missing keys or network blocks return a typed `AppError` instead of throwing unhandled script errors.

### 3.2 Modern Google APIs & Cost Control
> [!TIP]
> Google deprecated legacy `google.maps.Marker`, `DirectionsService`, and legacy `Autocomplete` for new keys. Using the modern APIs below avoids deprecation warnings and cuts API billing significantly:

1. **`GoogleMapCanvasAdapter` (`google-map-canvas.ts`):**
   - Uses `google.maps.Map` + `AdvancedMarkerElement` (numbered forest-green pins matching `--brand: #194e36`, enlarged/highlighted when selected) + `google.maps.Polyline` per leg (solid line for driving/transit, dashed line for walking).
   - Runs outside Angular's zone (`NgZone.runOutsideAngular`) so map pan/zoom events never trigger component change detection; disposes markers, polylines, and listeners cleanly on `DestroyRef`.
2. **`GooglePlaceGateway` (`google-place-gateway.ts`):**
   - Uses **Places API (New)** `AutocompleteSuggestion.fetchAutocompleteSuggestions` with `AutocompleteSessionToken`—all keystrokes in one search share a single session token, and a Place Details fetch (`fields: ['id', 'displayName', 'formattedAddress', 'location']`) is billed only once when the user selects a suggestion.
   - Biases suggestions toward the trip's existing stops (or destination query).
3. **`GoogleRouteGateway` (`google-route-gateway.ts`):**
   - Calls **Google Routes API v2** (`POST https://routes.googleapis.com/directions/v2:computeRoutes`) per leg with a minimal `X-Goog-FieldMask: routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline` (triggers the lowest Basic SKU tier).
   - Wraps a content-addressed leg cache (`travel-planner:route-cache:v1`, capped LRU in `localStorage`) keyed by `placeId/lat,lng -> placeId/lat,lng @ mode`. Reordering `A -> B -> C` to `X -> B -> C` reuses `B -> C` from cache immediately with zero network requests.
4. **Graceful Offline / No-Key Fallback (`haversine-route-gateway.ts`):**
   - When no `apiKey` is configured (local dev, CI, or offline), the app automatically falls back to straight-line Haversine leg calculations (`estimated: true`) + an interactive SVG/coordinate fallback view and manual coordinate inputs so every feature remains usable without credentials.

---

## 4. State, Schema & UI Integration

```mermaid
sequenceDiagram
  participant User
  participant TripPage
  participant TripStore
  participant TripMapStore
  participant RouteGateway

  User->>TripPage: Reorders activity or edits Place
  TripPage->>TripStore: updateActivity / moveActivity
  TripStore-->>TripMapStore: trip() signal emits new frozen Trip
  TripMapStore->>TripMapStore: computed stops + leg keys (generation++)
  TripMapStore->>RouteGateway: computeLegs(uncachedKeys)
  RouteGateway-->>TripMapStore: RouteLeg[] (cached + fresh)
  TripMapStore->>TripMapStore: verify generation, publish DayRoute + update MapCanvas
```

### 4.1 Schema Evolution (`local-trip-repository.ts`)
- Bump persisted envelope to `schemaVersion: 2` in [local-trip-repository.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/data-access/local-trip-repository.ts#L28-L48) with an explicit `v1 -> v2` migration in `decodeStoredTrip` (preserving existing `v1` browser trips seamlessly while rejecting unknown `v3+` schemas untouched).
- Enrich [demo-trip.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/data/demo-trip.ts) with real Tokyo coordinates (`Asakusa`, `Shibuya Crossing`, `Shinjuku Gyoen`, `Tsukiji Outer Market`) and `travelMode` values (`walking` / `transit`) so `/trips/tokyo-demo` showcases multi-stop routing immediately.

### 4.2 UI Additions (`features/` — Deslopify-Compliant)
Following the clean visual language established in `styles.css`:
1. **`ActivityForm` ([activity-form.ts](file:///C:/Users/toan2/Desktop/app/src/app/features/activities/activity-form/activity-form.ts)):**
   - Add an optional **Location** combobox (debounced place suggestions passed via `@Input()` + `"Pick on map"` toggle + expandable manual lat/lng fields) and optional **Travel mode to next stop** selector, plus `notes`. Keep `ActivityForm` store-free (`features/activities/` only imports `core/domain/` and `shared/`).
2. **`TripMap` (`src/app/features/trips/trip-map/trip-map.ts`):**
   - Placed on `TripPage` in a clean 2-column desktop split alongside the day itinerary (stacking cleanly on mobile `< 900px` with a `"Show map"` toggle so mobile screens aren't cramped).
   - Displays numbered stop markers (`1`, `2`, `3`...), route polylines, total day travel summary (`e.g. 3 stops · 6.4 km · 38 min transit`), and a default travel-mode selector.
3. **Itinerary Row & Leg Connectors ([activity-card.ts](file:///C:/Users/toan2/Desktop/app/src/app/features/activities/activity-card/activity-card.ts) / [trip-page.html](file:///C:/Users/toan2/Desktop/app/src/app/features/trips/trip-page/trip-page.html)):**
   - Show the matching stop number (`1`, `2`...) beside located activities; clicking/hovering highlights the pin on the map.
   - Render a subtle single-line leg connector between consecutive located rows (`↓ 18 min transit · 4.2 km`), turning amber (`--warning-bg` / `--warning-ink`) only when `detectScheduleConflicts` spots a real timing overlap.
   - Add lightweight reorder controls (`Move up` / `Move down`) wired to the existing `store.moveActivity()` so users can immediately see routes recalculate as stop order changes.

---

## 5. Phased Implementation Steps

1. **Phase 1 — Domain Route Model & Schema v2:**
   - Extend `Place` (`placeId?`) and `Activity` (`travelMode?`) in [trip.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/domain/trip.ts) and [trip-validation.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/domain/trip-validation.ts).
   - Create `src/app/core/domain/route.ts` + `route.spec.ts` (stop extraction, leg keys, polyline decoding, Haversine math, schedule conflict detection).
   - Add `schemaVersion: 2` migration + tests in [local-trip-repository.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/data-access/local-trip-repository.ts) and coordinates in [demo-trip.ts](file:///C:/Users/toan2/Desktop/app/src/app/core/data/demo-trip.ts).
2. **Phase 2 — Gateways, Google Adapters & Fakes:**
   - Create `src/app/core/data-access/map-gateways.ts` (`PlaceGateway`, `RouteGateway`, `MapCanvasGateway`, `GOOGLE_MAPS_CONFIG`).
   - Implement `google-maps-loader.ts`, `google-place-gateway.ts`, `google-route-gateway.ts` (with leg cache), `google-map-canvas.ts`, and `haversine-route-gateway.ts` fallback.
   - Add deterministic test doubles in `src/app/testing/memory-map-gateways.ts`.
3. **Phase 3 — `TripMapStore` Signal Facade:**
   - Create `src/app/core/state/trip-map-store.ts` + `trip-map-store.spec.ts` handling day-route loading, race-condition generation tokens, active stop selection, map-pick mode, and debounced place search.
4. **Phase 4 — UI Components & End-to-End Wiring:**
   - Upgrade `ActivityForm` (place search input, map-pick support, travel mode, notes) and `ActivityCard` (stop number, reorder actions).
   - Build `TripMap` component and integrate split-view + inter-activity leg connectors into `TripPage`.
   - Wire providers in [app.config.ts](file:///C:/Users/toan2/Desktop/app/src/app/app.config.ts) (auto-selecting Google adapters when `apiKey` is configured and fallback adapters otherwise).
5. **Phase 5 — Verification:**
   - Run `npm run check` (`check-architecture.mjs`, production build bundle budget check, and full Vitest suite covering domain routing, cache hits, race cancellation, schema v1->v2 migration, and routed UI flows).

---

## 6. Open Decisions Before Implementation

1. **Google Maps API Key Configuration:** How would you like to supply the API key locally (e.g., an untracked `public/config.json` / `src/environments/environment.local.ts`, or a runtime "Set Google Maps API key" developer input stored in `localStorage` with automatic Haversine/SVG fallback when empty)?
2. **Google APIs Enabled on Your Key:** Does your Google Cloud project have **Maps JavaScript API**, **Places API (New)**, and **Routes API** enabled (or would you prefer client-side `google.maps.DirectionsService` instead of the REST Routes API v2)?
3. **Scope of Travel Modes:** Should travel mode be configurable **per leg/activity** (e.g., walk from Temple to Ramen, then take transit to Hotel) with a trip-wide default, or a single mode toggle for the whole day?
