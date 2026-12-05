import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  MapCanvasGateway,
  MapCanvasHandle,
  MapCanvasState,
  PlaceGateway,
  PlaceSuggestion,
  RouteGateway,
} from '../data-access/map-gateways';
import { lookupDestinationCoordinates } from '../domain/location-directory';
import { ActivityId, immutable } from '../domain/primitives';
import {
  DayRoute,
  RouteLeg,
  ScheduleConflict,
  assembleDayRoute,
  buildDayLegRequests,
  estimateRouteLeg,
  extractDayStops,
} from '../domain/route';
import { Coordinates, Place, TravelMode } from '../domain/trip';
import { TripStore } from './trip-store';

export interface ActivityLegInfo {
  readonly leg: RouteLeg;
  readonly conflict: ScheduleConflict | null;
}

@Injectable()
export class TripMapStore {
  private readonly tripStore = inject(TripStore);
  private readonly routeGateway = inject(RouteGateway);
  private readonly placeGateway = inject(PlaceGateway);
  private readonly canvasGateway = inject(MapCanvasGateway);
  private readonly destroyRef = inject(DestroyRef);

  private readonly defaultModeState = signal<TravelMode>('walking');
  private readonly activeActivityState = signal<ActivityId | null>(null);
  private readonly pickModeState = signal(false);
  private readonly pickedCoordinatesState = signal<Coordinates | null>(null);
  private readonly focusCoordinatesState = signal<Coordinates | null>(null);
  private readonly geocodedDestinationState = signal<{
    readonly key: string;
    readonly coordinates: Coordinates;
  } | null>(null);
  private readonly resolvedLegsState = signal<{
    readonly signature: string;
    readonly legs: readonly RouteLeg[];
  } | null>(null);
  private readonly routeLoadingState = signal(false);
  private readonly suggestionsState = signal<readonly PlaceSuggestion[]>([]);
  private readonly searchingState = signal(false);
  private readonly canvasModeState = signal<'loading' | 'interactive' | 'fallback'>('loading');
  private readonly fallbackReasonState = signal<string | null>(null);

  private routeGeneration = 0;
  private searchGeneration = 0;
  private destinationGeneration = 0;
  private canvasHandle: MapCanvasHandle | null = null;

  readonly defaultMode = this.defaultModeState.asReadonly();
  readonly activeActivityId = this.activeActivityState.asReadonly();
  readonly pickMode = this.pickModeState.asReadonly();
  readonly pickedCoordinates = this.pickedCoordinatesState.asReadonly();
  readonly focusCoordinates = this.focusCoordinatesState.asReadonly();
  readonly routeLoading = this.routeLoadingState.asReadonly();
  readonly suggestions = this.suggestionsState.asReadonly();
  readonly searchingPlaces = this.searchingState.asReadonly();
  readonly canvasMode = this.canvasModeState.asReadonly();
  readonly fallbackReason = this.fallbackReasonState.asReadonly();

  readonly defaultCenter = computed<Coordinates | null>(() => {
    const trip = this.tripStore.trip();
    if (!trip) return null;
    const directMatch = lookupDestinationCoordinates(trip.destination);
    if (directMatch) return directMatch;
    const geocoded = this.geocodedDestinationState();
    if (geocoded?.key === `${trip.id}:${trip.destination}`) return geocoded.coordinates;
    return lookupDestinationCoordinates('', trip.timeZone);
  });

  private readonly currentPlan = computed(() => {
    const day = this.tripStore.selectedDay();
    if (!day) return null;
    const activities = this.tripStore.activitiesForSelectedDay();
    const defaultMode = this.defaultModeState();
    const { stops, unlocatedCount } = extractDayStops(activities);
    const requests = buildDayLegRequests(stops, defaultMode);
    const signature = `${day.id}|${defaultMode}|${requests.map((r) => `${r.fromActivityId}->${r.toActivityId}:${r.key}`).join(';')}`;
    return { dayId: day.id, activities, defaultMode, stops, unlocatedCount, requests, signature };
  });

  readonly dayRoute = computed<DayRoute | null>(() => {
    const plan = this.currentPlan();
    if (!plan) return null;
    const resolved = this.resolvedLegsState();
    const legs =
      resolved?.signature === plan.signature
        ? resolved.legs
        : plan.requests.map(estimateRouteLeg);
    return assembleDayRoute(plan.dayId, plan.activities, legs, plan.defaultMode);
  });

  readonly stopNumbers = computed<ReadonlyMap<ActivityId, number>>(() => {
    const route = this.dayRoute();
    if (!route) return new Map();
    return new Map(route.stops.map((stop) => [stop.id, stop.stopNumber] as const));
  });

  readonly legAfterActivity = computed<ReadonlyMap<ActivityId, ActivityLegInfo>>(() => {
    const route = this.dayRoute();
    if (!route) return new Map();
    const conflictsByFrom = new Map(
      route.conflicts.map((conflict) => [conflict.fromActivityId, conflict] as const),
    );
    return new Map(
      route.legs.map((leg) => [
        leg.fromActivityId,
        immutable({ leg, conflict: conflictsByFrom.get(leg.fromActivityId) ?? null }),
      ]),
    );
  });

  private readonly canvasState = computed<MapCanvasState>(() => {
    const route = this.dayRoute();
    return {
      stops: route?.stops ?? [],
      legs: route?.legs ?? [],
      activeActivityId: this.activeActivityState(),
      pickMode: this.pickModeState(),
      pickedCoordinates: this.pickedCoordinatesState(),
      defaultCenter: this.defaultCenter(),
      focusCoordinates: this.focusCoordinatesState(),
    };
  });

  constructor() {
    effect(() => {
      const trip = this.tripStore.trip();
      if (!trip) return;
      if (lookupDestinationCoordinates(trip.destination)) return;
      const key = `${trip.id}:${trip.destination}`;
      if (this.geocodedDestinationState()?.key === key) return;
      void this.geocodeDestination(key, trip.destination);
    });

    effect(() => {
      const plan = this.currentPlan();
      if (!plan || plan.requests.length === 0) {
        this.routeGeneration++;
        this.routeLoadingState.set(false);
        this.resolvedLegsState.set(plan ? { signature: plan.signature, legs: [] } : null);
        return;
      }
      void this.refreshLegs(plan.signature, plan.requests);
    });

    effect(() => {
      const state = this.canvasState();
      this.canvasHandle?.update(state);
    });

    this.destroyRef.onDestroy(() => {
      this.canvasHandle?.destroy();
      this.canvasHandle = null;
    });
  }

  setDefaultMode(mode: TravelMode): void {
    this.defaultModeState.set(mode);
  }

  selectActivity(id: ActivityId | null): void {
    this.activeActivityState.update((current) => (current === id ? null : id));
  }

  focusActivity(id: ActivityId | null): void {
    this.activeActivityState.set(id);
  }

  setPickMode(enabled: boolean): void {
    this.pickModeState.set(enabled);
    if (!enabled) this.pickedCoordinatesState.set(null);
  }

  pickCoordinates(coordinates: Coordinates): void {
    this.pickedCoordinatesState.set(coordinates);
    this.focusCoordinatesState.set(coordinates);
    this.pickModeState.set(false);
  }

  previewLocation(coordinates: Coordinates | null): void {
    this.focusCoordinatesState.set(coordinates);
  }

  clearPickedCoordinates(): void {
    this.pickedCoordinatesState.set(null);
    this.focusCoordinatesState.set(null);
  }

  async attachCanvas(container: HTMLElement): Promise<void> {
    this.canvasHandle?.destroy();
    this.canvasHandle = null;
    this.canvasModeState.set('loading');
    this.fallbackReasonState.set(null);

    const result = await this.canvasGateway.mount(container, this.canvasState(), {
      onSelectActivity: (id) => this.focusActivity(id),
      onPickCoordinates: (coordinates) => this.pickCoordinates(coordinates),
      onRuntimeFailure: (reason) => {
        this.canvasHandle?.destroy();
        this.canvasHandle = null;
        this.canvasModeState.set('fallback');
        this.fallbackReasonState.set(reason);
      },
    });

    if (result.mode === 'interactive') {
      this.canvasHandle = result.handle;
      this.canvasModeState.set('interactive');
      this.canvasHandle.update(this.canvasState());
    } else {
      this.canvasModeState.set('fallback');
      this.fallbackReasonState.set(result.reason);
    }
  }

  async searchPlaces(query: string): Promise<void> {
    const trimmed = query.trim();
    const generation = ++this.searchGeneration;
    if (trimmed.length < 2) {
      this.searchingState.set(false);
      this.suggestionsState.set([]);
      return;
    }
    this.searchingState.set(true);
    try {
      const bias =
        this.dayRoute()?.stops[0]?.place.coordinates ?? this.defaultCenter() ?? undefined;
      const results = await this.placeGateway.search(trimmed, bias);
      if (generation !== this.searchGeneration) return;
      this.suggestionsState.set(results);
    } finally {
      if (generation === this.searchGeneration) this.searchingState.set(false);
    }
  }

  clearSuggestions(): void {
    this.searchGeneration++;
    this.searchingState.set(false);
    this.suggestionsState.set([]);
  }

  resolveSuggestion(suggestion: PlaceSuggestion): Promise<Place> {
    this.clearSuggestions();
    return this.placeGateway.resolve(suggestion);
  }

  private async geocodeDestination(key: string, destination: string): Promise<void> {
    const generation = ++this.destinationGeneration;
    try {
      const suggestions = await this.placeGateway.search(destination);
      const top = suggestions[0];
      if (!top || generation !== this.destinationGeneration) return;
      const resolved = await this.placeGateway.resolve(top);
      if (generation !== this.destinationGeneration || !resolved.coordinates) return;
      this.geocodedDestinationState.set({ key, coordinates: resolved.coordinates });
    } catch {
      // Destination geocoding is best-effort; fallback time-zone center remains active.
    }
  }

  private async refreshLegs(
    signature: string,
    requests: ReturnType<typeof buildDayLegRequests>,
  ): Promise<void> {
    const generation = ++this.routeGeneration;
    this.routeLoadingState.set(true);
    try {
      const legs = await this.routeGateway.computeLegs(requests);
      if (generation !== this.routeGeneration) return;
      this.resolvedLegsState.set({ signature, legs });
    } finally {
      if (generation === this.routeGeneration) this.routeLoadingState.set(false);
    }
  }
}
