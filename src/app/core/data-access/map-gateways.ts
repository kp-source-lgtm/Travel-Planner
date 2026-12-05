import { Injectable, InjectionToken } from '@angular/core';
import { ActivityId, immutable } from '../domain/primitives';
import { LocatedActivity, RouteLeg, RouteLegRequest, estimateRouteLeg } from '../domain/route';
import { Coordinates, Place } from '../domain/trip';
import { parsePlace, record } from '../domain/trip-validation';

export interface MapsRuntimeConfig {
  readonly apiKey: string;
  readonly mapId?: string;
}

let cachedRuntimeConfig: Promise<MapsRuntimeConfig> | null = null;

export async function fetchLocalMapsConfig(): Promise<MapsRuntimeConfig> {
  try {
    const response = await globalThis.fetch('/maps-config.local.json', { cache: 'no-store' });
    if (!response.ok) return { apiKey: '' };
    const raw = record((await response.json()) as unknown);
    const apiKey = typeof raw['apiKey'] === 'string' ? raw['apiKey'].trim() : '';
    const mapId =
      typeof raw['mapId'] === 'string' && raw['mapId'].trim() ? raw['mapId'].trim() : undefined;
    return mapId ? { apiKey, mapId } : { apiKey };
  } catch {
    return { apiKey: '' };
  }
}

export const MAPS_CONFIG_LOADER = new InjectionToken<() => Promise<MapsRuntimeConfig>>(
  'MAPS_CONFIG_LOADER',
  {
    providedIn: 'root',
    factory: () => () => {
      cachedRuntimeConfig ??= fetchLocalMapsConfig();
      return cachedRuntimeConfig;
    },
  },
);

export interface PlaceSuggestion {
  readonly name: string;
  readonly address?: string;
  readonly placeId?: string;
  readonly coordinates?: Coordinates;
}

@Injectable({
  providedIn: 'root',
  useFactory: (): PlaceGateway => ({
    search: async () => immutable([]),
    resolve: async (suggestion) => parsePlace(suggestion),
  }),
})
export abstract class PlaceGateway {
  abstract search(query: string, bias?: Coordinates): Promise<readonly PlaceSuggestion[]>;
  abstract resolve(suggestion: PlaceSuggestion): Promise<Place>;
}

@Injectable({
  providedIn: 'root',
  useFactory: (): RouteGateway => ({
    computeLegs: async (requests) => immutable(requests.map(estimateRouteLeg)),
  }),
})
export abstract class RouteGateway {
  abstract computeLegs(requests: readonly RouteLegRequest[]): Promise<readonly RouteLeg[]>;
}

export interface MapCanvasState {
  readonly stops: readonly LocatedActivity[];
  readonly legs: readonly RouteLeg[];
  readonly activeActivityId: ActivityId | null;
  readonly pickMode: boolean;
  readonly pickedCoordinates: Coordinates | null;
  readonly defaultCenter: Coordinates | null;
  readonly focusCoordinates: Coordinates | null;
}

export interface MapCanvasCallbacks {
  readonly onSelectActivity: (id: ActivityId) => void;
  readonly onPickCoordinates: (coordinates: Coordinates) => void;
  readonly onRuntimeFailure?: (reason: string) => void;
}

export interface MapCanvasHandle {
  update(state: MapCanvasState): void;
  destroy(): void;
}

export type MapMountResult =
  | { readonly mode: 'interactive'; readonly handle: MapCanvasHandle }
  | { readonly mode: 'fallback'; readonly reason: string };

@Injectable({
  providedIn: 'root',
  useFactory: (): MapCanvasGateway => ({
    mount: async () => ({ mode: 'fallback', reason: 'Map preview mode.' }),
  }),
})
export abstract class MapCanvasGateway {
  abstract mount(
    container: HTMLElement,
    initial: MapCanvasState,
    callbacks: MapCanvasCallbacks,
  ): Promise<MapMountResult>;
}
