# Design Class Diagram — Travel Planner

> **Living Architecture Artifact:** Update this file whenever a domain entity, command, port/adapter, signal store, or Angular component is added or modified. See [Maintenance Guide](#5-maintenance-guide-how-to-expand-this-diagram) at the bottom.

---

## 1. System Overview Class Diagram (All Layers)

This high-level UML class diagram shows how the four architectural layers connect while enforcing the inward-only dependency direction checked by [`scripts/check-architecture.mjs`](../scripts/check-architecture.mjs).

```mermaid
classDiagram
  direction TB

  %% ==================== UI / FEATURES LAYER ====================
  class App {
    <<component>>
  }
  class TripListPage {
    <<component>>
    +readonly catalog: TripCatalog
  }
  class CreateTripPage {
    <<component>>
    +readonly catalog: TripCatalog
    +readonly dirty: WritableSignal~boolean~
    +readonly error: WritableSignal~string~
    +create(input: CreateTripInput) Promise~void~
    +canLeave() boolean
  }
  class TripForm {
    <<component>>
    +busy: InputSignal~boolean~
    +saveError: InputSignal~string~
    +submitted: OutputEmitterRef~CreateTripInput~
    +dirtyChange: OutputEmitterRef~boolean~
    +submit() void
  }
  class TripPage {
    <<component>>
    +readonly store: TripStore
    +readonly mapStore: TripMapStore
    +readonly editing: WritableSignal~Activity~
    +readonly dirty: WritableSignal~boolean~
    +submit(draft: ActivityDraft) Promise~void~
    +moveOffset(activity: Activity, delta: number) Promise~void~
    +changeLegMode(activity: Activity, event: Event) Promise~void~
    +request(action: PageAction) void
    +canLeave() boolean
  }
  class BudgetSummaryComponent {
    <<component>>
    +budgetMinor: InputSignal~number~
    +summary: InputSignal~BudgetSummary~
    +currency: InputSignal~CurrencyCode~
  }
  class ActivityCard {
    <<component>>
    +activity: InputSignal~Activity~
    +currency: InputSignal~CurrencyCode~
    +stopNumber: InputSignal~number~
    +active: InputSignal~boolean~
    +edit: OutputEmitterRef~Activity~
    +remove: OutputEmitterRef~Activity~
    +focusStop: OutputEmitterRef~Activity~
    +moveUp: OutputEmitterRef~Activity~
    +moveDown: OutputEmitterRef~Activity~
  }
  class ActivityForm {
    <<component>>
    +context: InputSignal~ActivityFormContext~
    +placeSuggestions: InputSignal~Place[]~
    +pickMode: InputSignal~boolean~
    +pickedCoordinates: InputSignal~Coordinates~
    +submitted: OutputEmitterRef~ActivityDraft~
    +placeSearch: OutputEmitterRef~string~
    +pickModeChange: OutputEmitterRef~boolean~
    +submit() void
  }
  class TripMap {
    <<component>>
    +readonly mapStore: TripMapStore
    +readonly summaryText: Signal~string~
    +changeDefaultMode(event: Event) void
  }

  %% ==================== STATE LAYER ====================
  class TripCatalog {
    <<service>>
    +readonly state: Signal~CatalogState~
    +readonly creating: Signal~boolean~
    +load() Promise~void~
    +create(input: CreateTripInput) Promise~Result~
  }
  class TripStore {
    <<service>>
    +readonly state: Signal~LoadState~
    +readonly save: Signal~SaveState~
    +readonly trip: Signal~Trip~
    +readonly selectedDay: Signal~ItineraryDay~
    +readonly activitiesForSelectedDay: Signal~Activity[]~
    +readonly budget: Signal~BudgetSummary~
    +load(id: TripId) Promise~void~
    +selectDay(id: DayId) Result
    +addActivity(day: DayId, input: ActivityDraft) Promise~Result~
    +updateActivity(id: ActivityId, patch: ActivityPatch) Promise~Result~
    +moveActivity(id: ActivityId, day: DayId, pos: number) Promise~Result~
    +removeActivity(id: ActivityId) Promise~Result~
    +updateDetails(patch: TripDetailsPatch) Promise~Result~
    +replaceDays(days: DayDraft[]) Promise~Result~
    +resetDemo() Promise~Result~
  }
  class TripMapStore {
    <<service>>
    +readonly defaultMode: Signal~TravelMode~
    +readonly dayRoute: Signal~DayRoute~
    +readonly stopNumbers: Signal~ReadonlyMap~
    +readonly legAfterActivity: Signal~ReadonlyMap~
    +readonly suggestions: Signal~PlaceSuggestion[]~
    +readonly canvasMode: Signal~string~
    +attachCanvas(el: HTMLElement) Promise~void~
    +searchPlaces(query: string) Promise~void~
    +resolveSuggestion(s: PlaceSuggestion) Promise~Place~
    +setDefaultMode(mode: TravelMode) void
    +setPickMode(enabled: boolean) void
  }

  %% ==================== DATA-ACCESS PORTS & ADAPTERS ====================
  class TripRepository {
    <<abstract>>
    +list()* Promise~TripListing~
    +load(id: TripId)* Promise~StoredTrip~
    +save(trip: Trip, expectedRevision: number)* Promise~StoredTrip~
  }
  class LocalTripRepository {
    <<service>>
    +list() Promise~TripListing~
    +load(id: TripId) Promise~StoredTrip~
    +save(trip: Trip, expectedRevision: number) Promise~StoredTrip~
  }
  class PlaceGateway {
    <<abstract>>
    +search(query: string, bias: Coordinates)* Promise~PlaceSuggestion[]~
    +resolve(suggestion: PlaceSuggestion)* Promise~Place~
  }
  class RouteGateway {
    <<abstract>>
    +computeLegs(requests: RouteLegRequest[])* Promise~RouteLeg[]~
  }
  class MapCanvasGateway {
    <<abstract>>
    +mount(el: HTMLElement, initial: MapCanvasState, cb: MapCanvasCallbacks)* Promise~MapMountResult~
  }
  class GoogleMapsLoader {
    <<service>>
    +importLibrary(name: string) Promise~LibraryWithConfig~
    +onAuthFailure(listener: Function) Function
  }
  class GooglePlaceGateway {
    <<service>>
  }
  class GoogleRouteGateway {
    <<service>>
  }
  class GoogleMapCanvasAdapter {
    <<service>>
  }

  %% ==================== CORE DOMAIN KERNEL ====================
  class Trip {
    <<interface>>
    +readonly id: TripId
    +readonly title: string
    +readonly destination: string
    +readonly timeZone: string
    +readonly currency: CurrencyCode
    +readonly budgetMinor: MinorUnits
    +readonly days: ItineraryDay[]
    +readonly activities: Activity[]
  }
  class ItineraryDay {
    <<interface>>
    +readonly id: DayId
    +readonly date: LocalDate
    +readonly title: string
  }
  class Activity {
    <<interface>>
    +readonly id: ActivityId
    +readonly dayId: DayId
    +readonly title: string
    +readonly time: LocalTime
    +readonly category: ActivityCategory
    +readonly costMinor: MinorUnits
    +readonly position: number
    +readonly place: Place
    +readonly notes: string
    +readonly travelMode: TravelMode
  }
  class Place {
    <<interface>>
    +readonly name: string
    +readonly address: string
    +readonly placeId: string
    +readonly coordinates: Coordinates
  }
  class DayRoute {
    <<interface>>
    +readonly dayId: DayId
    +readonly defaultMode: TravelMode
    +readonly stops: LocatedActivity[]
    +readonly legs: RouteLeg[]
    +readonly conflicts: ScheduleConflict[]
  }

  %% Relationships
  App ..> TripListPage : lazy route
  App ..> CreateTripPage : lazy route
  App ..> TripPage : lazy route

  TripListPage --> TripCatalog
  CreateTripPage --> TripCatalog
  CreateTripPage *-- TripForm
  TripPage --> TripStore
  TripPage --> TripMapStore
  TripPage *-- BudgetSummaryComponent
  TripPage *-- ActivityCard
  TripPage *-- ActivityForm
  TripPage *-- TripMap
  TripMap --> TripMapStore

  TripCatalog --> TripRepository
  TripStore --> TripRepository
  TripStore --> Trip
  TripMapStore --> TripStore
  TripMapStore --> PlaceGateway
  TripMapStore --> RouteGateway
  TripMapStore --> MapCanvasGateway
  TripMapStore --> DayRoute

  TripRepository <|-- LocalTripRepository
  PlaceGateway <|-- GooglePlaceGateway
  RouteGateway <|-- GoogleRouteGateway
  MapCanvasGateway <|-- GoogleMapCanvasAdapter
  GooglePlaceGateway --> GoogleMapsLoader
  GoogleRouteGateway --> GoogleMapsLoader
  GoogleMapCanvasAdapter --> GoogleMapsLoader

  Trip "1" *-- "0..3660" ItineraryDay : days
  Trip "1" *-- "0..10000" Activity : activities
  Activity "1" *-- "0..1" Place : place
  DayRoute "1" o-- "0..*" Activity : located stops
```

---

## 2. Domain Layer Detail (`src/app/core/domain/`)

Pure TypeScript data structures, branded value types, validators, commands, and selectors. **No classes are used for domain entities**—entities are deeply frozen `readonly` records transformed by pure functions.

```mermaid
classDiagram
  direction LR

  class Primitives {
    <<value-constructors>>
    +tripId(v: unknown) TripId
    +dayId(v: unknown) DayId
    +activityId(v: unknown) ActivityId
    +localDate(v: unknown) LocalDate
    +localTime(v: unknown) LocalTime
    +title(v: unknown) string
    +immutable~T~(value: T) T
  }

  class Money {
    <<module>>
    +minorUnits(v: unknown) MinorUnits
    +parseCostMinor(v: unknown, c: CurrencyCode) MinorUnits
    +toMajorUnits(minor: number, c: CurrencyCode) number
    +addMoney(left: number, right: number) number
  }

  class AppError {
    +readonly code: ErrorCode
    +readonly message: string
  }

  class Trip {
    <<interface>>
    +readonly id: TripId
    +readonly title: string
    +readonly destination: string
    +readonly timeZone: string
    +readonly currency: CurrencyCode
    +readonly budgetMinor: MinorUnits
    +readonly days: ItineraryDay[]
    +readonly activities: Activity[]
  }

  class ItineraryDay {
    <<interface>>
    +readonly id: DayId
    +readonly date: LocalDate
    +readonly title: string
  }

  class Activity {
    <<interface>>
    +readonly id: ActivityId
    +readonly dayId: DayId
    +readonly title: string
    +readonly time: LocalTime
    +readonly category: ActivityCategory
    +readonly costMinor: MinorUnits
    +readonly position: number
    +readonly place: Place
    +readonly notes: string
    +readonly travelMode: TravelMode
  }

  class Place {
    <<interface>>
    +readonly name: string
    +readonly address: string
    +readonly placeId: string
    +readonly coordinates: Coordinates
  }

  class Coordinates {
    <<interface>>
    +readonly latitude: number
    +readonly longitude: number
  }

  class BudgetSummary {
    <<interface>>
    +readonly plannedMinor: number
    +readonly remainingMinor: number
    +readonly isOverBudget: boolean
    +readonly byCategory: Record~ActivityCategory, number~
  }

  class RouteEngine {
    <<module>>
    +extractDayStops(activities: Activity[]) StopsResult
    +buildDayLegRequests(stops: LocatedActivity[], defaultMode: TravelMode) RouteLegRequest[]
    +estimateRouteLeg(request: RouteLegRequest) RouteLeg
    +detectScheduleConflicts(stops: LocatedActivity[], legs: RouteLeg[]) ScheduleConflict[]
    +assembleDayRoute(dayId: DayId, activities: Activity[], legs: RouteLeg[], mode: TravelMode) DayRoute
    +encodePolyline(points: Coordinates[]) string
    +decodePolyline(encoded: string) Coordinates[]
  }

  class TripCommands {
    <<module>>
    +createTrip(id: TripId, input: CreateTripInput) Trip
    +addActivity(trip: Trip, dayId: DayId, draft: ActivityDraft, id: ActivityId) Trip
    +updateActivity(trip: Trip, id: ActivityId, patch: ActivityPatch) Trip
    +moveActivity(trip: Trip, id: ActivityId, dest: DayId, pos: number) Trip
    +removeActivity(trip: Trip, id: ActivityId) Trip
    +replaceDays(trip: Trip, drafts: DayDraft[]) Trip
    +updateTripDetails(trip: Trip, patch: TripDetailsPatch) Trip
  }

  class TripValidation {
    <<module>>
    +parseTrip(value: unknown) Trip
    +parseDay(value: unknown) ItineraryDay
    +parseActivity(value: unknown) Activity
    +parsePlace(value: unknown) Place
    +assertTripInvariants(trip: Trip) void
  }

  Trip "1" *-- "0..3660" ItineraryDay
  Trip "1" *-- "0..10000" Activity
  Activity "1" *-- "0..1" Place
  Place "1" *-- "0..1" Coordinates
  TripCommands ..> TripValidation : validates & freezes
  TripValidation ..> Primitives
  TripValidation ..> Money
  TripValidation ..> AppError : throws on violation
  RouteEngine ..> Activity : reads position & coordinates
```

---

## 3. Data-Access & Testing Adapters (`core/data-access/` & `testing/`)

Every external boundary (storage, geocoding/places, routing, WebGL map canvas) is modeled as an abstract port with production and in-memory test implementations.

```mermaid
classDiagram
  direction TB

  class StoragePort {
    <<interface>>
    +keys() string[]
    +getItem(key: string) string
    +setItem(key: string, value: string) void
  }

  class TripRepository {
    <<abstract>>
    +list()* Promise~TripListing~
    +load(id: TripId)* Promise~StoredTrip~
    +save(trip: Trip, expectedRevision: number)* Promise~StoredTrip~
  }
  class LocalTripRepository {
    -readonly storage: StoragePort
    +list() Promise~TripListing~
    +load(id: TripId) Promise~StoredTrip~
    +save(trip: Trip, expectedRevision: number) Promise~StoredTrip~
  }
  class MemoryTripRepository {
    <<test-double>>
    -readonly records: Map~TripId, StoredTrip~
  }

  class PlaceGateway {
    <<abstract>>
    +search(query: string, bias: Coordinates)* Promise~PlaceSuggestion[]~
    +resolve(suggestion: PlaceSuggestion)* Promise~Place~
  }
  class GooglePlaceGateway {
    -readonly loader: GoogleMapsLoader
    -sessionToken: object
  }
  class MemoryPlaceGateway {
    <<test-double>>
    +suggestions: PlaceSuggestion[]
  }

  class RouteGateway {
    <<abstract>>
    +computeLegs(requests: RouteLegRequest[])* Promise~RouteLeg[]~
  }
  class GoogleRouteGateway {
    -readonly loader: GoogleMapsLoader
    -readonly storage: StoragePort
    -readonly memoryCache: Map~string, CachedLegValue~
  }
  class MemoryRouteGateway {
    <<test-double>>
    +calls: number
  }

  class MapCanvasGateway {
    <<abstract>>
    +mount(el: HTMLElement, state: MapCanvasState, cb: MapCanvasCallbacks)* Promise~MapMountResult~
  }
  class GoogleMapCanvasAdapter {
    -readonly loader: GoogleMapsLoader
    -readonly zone: NgZone
  }
  class MemoryMapCanvasGateway {
    <<test-double>>
    +lastState: MapCanvasState
  }

  TripRepository <|-- LocalTripRepository
  TripRepository <|-- MemoryTripRepository
  LocalTripRepository --> StoragePort

  PlaceGateway <|-- GooglePlaceGateway
  PlaceGateway <|-- MemoryPlaceGateway

  RouteGateway <|-- GoogleRouteGateway
  RouteGateway <|-- MemoryRouteGateway
  GoogleRouteGateway --> StoragePort

  MapCanvasGateway <|-- GoogleMapCanvasAdapter
  MapCanvasGateway <|-- MemoryMapCanvasGateway
```

---

## 4. Source-to-Diagram Traceability Index

| Layer | UML Element | Source File | Responsibility |
| :--- | :--- | :--- | :--- |
| **Domain** | `Primitives`, `Branded` | `src/app/core/domain/primitives.ts` | Branded IDs, date/time/title constructors, deep `immutable()` freeze |
| **Domain** | `AppError`, `Result` | `src/app/core/domain/errors.ts` | Typed error codes (`validation`, `not-found`, `conflict`, `storage`, `busy`, `unsupported-version`) |
| **Domain** | `Money`, `MinorUnits` | `src/app/core/domain/money.ts` | Exact minor-unit integer currency conversion and overflow-checked addition |
| **Domain** | `Trip`, `Activity`, `Place` | `src/app/core/domain/trip.ts` | Core immutable serializable domain interfaces, categories, and `TravelMode` |
| **Domain** | `TripValidation` | `src/app/core/domain/trip-validation.ts` | Untrusted JSON boundary (`parseTrip`, `parseActivity`, `parsePlace`, `assertTripInvariants`) |
| **Domain** | `TripCommands` | `src/app/core/domain/trip-commands.ts` | Pure state transitions (`addActivity`, `updateActivity`, `moveActivity`, `removeActivity`, `replaceDays`, `updateTripDetails`) |
| **Domain** | `createTrip`, `TripSummary` | `src/app/core/domain/trip-creation.ts` | UTC-safe inclusive date generation and catalog summary projection |
| **Domain** | `trip-selectors` | `src/app/core/domain/trip-selectors.ts` | Category spending aggregation, budget status, and per-day activity indexing |
| **Domain** | `RouteEngine`, `DayRoute` | `src/app/core/domain/route.ts` | Stop numbering, leg pairing, polyline codec, Haversine fallback, schedule conflict detection |
| **Data Access** | `TripRepository` | `src/app/core/data-access/trip-repository.ts` | Async persistence port with optimistic `expectedRevision` check |
| **Data Access** | `LocalTripRepository` | `src/app/core/data-access/local-trip-repository.ts` | `localStorage` adapter (`schemaVersion: 2`, `v1 -> v2` migration, Web Locks) |
| **Data Access** | `PlaceGateway`, `RouteGateway`, `MapCanvasGateway` | `src/app/core/data-access/map-gateways.ts` | Vendor-neutral ports and lazy `/maps-config.local.json` runtime config loader |
| **Data Access** | `GoogleMapsLoader` & Google adapters | `src/app/core/data-access/google/*.ts` | Encapsulated Google Maps JS SDK (`v=weekly`) loader, `Route.computeRoutes`, `Places`, and `AdvancedMarkerElement` |
| **State** | `TripCatalog` | `src/app/core/state/trip-catalog.ts` | Home/create page signal store for listing and creating trips |
| **State** | `TripStore` | `src/app/core/state/trip-store.ts` | Trip-page signal store with pessimistic writes and generation-token race protection |
| **State** | `TripMapStore` | `src/app/core/state/trip-map-store.ts` | Page-scoped map/routing signal facade, stop/leg indexes, and place autocomplete |
| **Features** | `TripListPage`, `CreateTripPage`, `TripForm`, `TripPage`, `BudgetSummary`, `TripMap` | `src/app/features/trips/**` | Route containers and trip-level presentational components |
| **Features** | `ActivityCard`, `ActivityForm` | `src/app/features/activities/**` | Store-independent itinerary row and add/edit form components |
| **Shared** | `MoneyPipe` | `src/app/shared/money.pipe.ts` | Cached `Intl.NumberFormat` currency pipe |
| **Testing** | `Memory*` test doubles | `src/app/testing/*.ts` | Deterministic in-memory implementations of all ports |

---

## 5. Maintenance Guide: How to Expand This Diagram

Whenever you expand the codebase, keep this file synchronized using these rules:

1. **Interfaces vs. Classes Convention:**
   - Serializable data (`Trip`, `Activity`, `RouteLeg`, DTOs, patches) must be modeled as `<<interface>>` in `core/domain/` and frozen via `immutable()`.
   - Stateful lifecycles or external adapters (`*Store`, `*Repository`, `*Gateway`, `@Component`) are classes.
2. **Mermaid Syntax Guardrails:**
   - Inside class bodies, write generics with tildes (`Promise~StoredTrip~`, `Signal~Trip~`) rather than angle brackets (`<...>`), which break Mermaid's `classDiagram` parser.
   - Use `<|--` for subclassing/port implementation, `*--` for owned lifecycle/value composition, `o--` for derived/projected collections, `-->` for injected dependencies, and `..>` for stateless function-module calls.
3. **Update Checklist on Every PR / Feature:**
   - [ ] Added a field to `Trip`, `Activity`, or `Place`? Update **Section 1 & Section 2** and document any schema version bump in Section 4.
   - [ ] Added a new external service (e.g., `HttpTripRepository`, `AuthGateway`, `CurrencyRateGateway`)? Add the abstract port + concrete adapter + `Memory*` fake in **Section 3** and **Section 4**.
   - [ ] Added a new route page or presentational component? Connect it to its parent container/store in **Section 1** and run `npm run check:architecture` to confirm the arrow points inward.
