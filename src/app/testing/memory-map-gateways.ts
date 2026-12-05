import { immutable } from '../core/domain/primitives';
import { RouteLeg, RouteLegRequest, estimateRouteLeg } from '../core/domain/route';
import { Coordinates, Place } from '../core/domain/trip';
import { parsePlace } from '../core/domain/trip-validation';
import {
  MapCanvasCallbacks,
  MapCanvasGateway,
  MapCanvasState,
  MapMountResult,
  PlaceGateway,
  PlaceSuggestion,
  RouteGateway,
} from '../core/data-access/map-gateways';

export class MemoryPlaceGateway extends PlaceGateway {
  suggestions: readonly PlaceSuggestion[] = [];
  readonly queries: string[] = [];

  override async search(query: string, _bias?: Coordinates): Promise<readonly PlaceSuggestion[]> {
    this.queries.push(query);
    const needle = query.trim().toLowerCase();
    if (needle.length < 2) return immutable([]);
    return immutable(
      this.suggestions.filter(
        (item) =>
          item.name.toLowerCase().includes(needle) ||
          (item.address?.toLowerCase().includes(needle) ?? false),
      ),
    );
  }

  override async resolve(suggestion: PlaceSuggestion): Promise<Place> {
    return parsePlace({
      ...suggestion,
      coordinates: suggestion.coordinates ?? { latitude: 35.7148, longitude: 139.7967 },
    });
  }
}

export class MemoryRouteGateway extends RouteGateway {
  calls = 0;
  customCompute?: (requests: readonly RouteLegRequest[]) => Promise<readonly RouteLeg[]>;

  override async computeLegs(requests: readonly RouteLegRequest[]): Promise<readonly RouteLeg[]> {
    this.calls++;
    if (this.customCompute) return this.customCompute(requests);
    return immutable(
      requests.map((request) => ({
        ...estimateRouteLeg(request),
        estimated: false,
      })),
    );
  }
}

export class MemoryMapCanvasGateway extends MapCanvasGateway {
  lastState: MapCanvasState | null = null;
  callbacks: MapCanvasCallbacks | null = null;
  destroyed = false;
  fallbackReason: string | null = null;

  override async mount(
    _container: HTMLElement,
    initial: MapCanvasState,
    callbacks: MapCanvasCallbacks,
  ): Promise<MapMountResult> {
    if (this.fallbackReason) return { mode: 'fallback', reason: this.fallbackReason };
    this.lastState = initial;
    this.callbacks = callbacks;
    this.destroyed = false;
    return {
      mode: 'interactive',
      handle: {
        update: (state) => {
          this.lastState = state;
        },
        destroy: () => {
          this.destroyed = true;
        },
      },
    };
  }
}
