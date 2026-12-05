import { Injectable, inject } from '@angular/core';
import { immutable } from '../../domain/primitives';
import {
  RouteLeg,
  RouteLegRequest,
  decodePolyline,
  encodePolyline,
  estimateRouteLeg,
} from '../../domain/route';
import { Coordinates, TravelMode } from '../../domain/trip';
import { record } from '../../domain/trip-validation';
import { TRIP_STORAGE } from '../local-trip-repository';
import { RouteGateway } from '../map-gateways';
import { GoogleMapsLoader } from './google-maps-loader';
import { GooglePointLike, GoogleRoutesLibrary } from './google-maps-types';

const CACHE_STORAGE_KEY = 'travel-planner:route-cache:v1';
const MAX_CACHE_ENTRIES = 200;

interface CachedLegValue {
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly encodedPolyline: string;
}

const SDK_TRAVEL_MODES: Readonly<
  Record<TravelMode, 'WALKING' | 'TRANSIT' | 'DRIVING' | 'BICYCLING'>
> = {
  walking: 'WALKING',
  transit: 'TRANSIT',
  driving: 'DRIVING',
  bicycling: 'BICYCLING',
};

function readCoordinate(point: GooglePointLike): Coordinates {
  const latitude = typeof point.lat === 'function' ? point.lat() : point.lat;
  const longitude = typeof point.lng === 'function' ? point.lng() : point.lng;
  return { latitude, longitude };
}

@Injectable({ providedIn: 'root' })
export class GoogleRouteGateway extends RouteGateway {
  private readonly loader = inject(GoogleMapsLoader);
  private readonly storage = inject(TRIP_STORAGE);
  private readonly memoryCache = new Map<string, CachedLegValue>();
  private hydrated = false;
  private routesLibPromise: Promise<GoogleRoutesLibrary> | null = null;
  private routesApiUnavailable = false;

  override async computeLegs(requests: readonly RouteLegRequest[]): Promise<readonly RouteLeg[]> {
    if (requests.length === 0) return immutable([]);
    this.hydrateCache();

    let routesLib: GoogleRoutesLibrary | null = null;
    const uncached = requests.some((req) => !this.memoryCache.has(req.key));
    if (uncached && !this.routesApiUnavailable) {
      routesLib = await this.getRoutesLibrary();
    }

    const legs: RouteLeg[] = [];
    let cacheMutated = false;

    for (const request of requests) {
      const cached = this.memoryCache.get(request.key);
      if (cached) {
        legs.push(this.materializeCachedLeg(request, cached));
        continue;
      }
      if (!routesLib || this.routesApiUnavailable) {
        legs.push(estimateRouteLeg(request));
        continue;
      }
      try {
        const computed = await this.fetchSdkLeg(routesLib, request);
        this.storeInCache(request.key, computed);
        cacheMutated = true;
        legs.push(this.materializeCachedLeg(request, computed));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('REQUEST_DENIED') || message.includes('PERMISSION_DENIED')) {
          this.routesApiUnavailable = true;
        }
        legs.push(estimateRouteLeg(request));
      }
    }

    if (cacheMutated) this.persistCache();
    return immutable(legs);
  }

  private async getRoutesLibrary(): Promise<GoogleRoutesLibrary | null> {
    try {
      this.routesLibPromise ??= this.loader.importLibrary('routes').then(({ lib }) => lib);
      return await this.routesLibPromise;
    } catch {
      this.routesLibPromise = null;
      return null;
    }
  }

  private async fetchSdkLeg(
    routesLib: GoogleRoutesLibrary,
    request: RouteLegRequest,
  ): Promise<CachedLegValue> {
    const origin = {
      lat: request.origin.coordinates.latitude,
      lng: request.origin.coordinates.longitude,
    };
    const destination = {
      lat: request.destination.coordinates.latitude,
      lng: request.destination.coordinates.longitude,
    };
    const travelMode = SDK_TRAVEL_MODES[request.mode];

    if (routesLib.Route) {
      const response = await routesLib.Route.computeRoutes({
        origin,
        destination,
        travelMode,
        fields: ['distanceMeters', 'durationMillis', 'path'],
      });
      const primary = response.routes?.[0];
      const distanceMeters = primary?.distanceMeters;
      const durationMillis = primary?.durationMillis;
      if (
        typeof distanceMeters !== 'number' ||
        typeof durationMillis !== 'number' ||
        !Number.isFinite(distanceMeters) ||
        !Number.isFinite(durationMillis)
      ) {
        throw new Error('No route returned for this leg.');
      }
      const rawPath = primary?.path ?? [];
      const points: Coordinates[] =
        rawPath.length >= 2
          ? rawPath.map(readCoordinate)
          : [request.origin.coordinates, request.destination.coordinates];
      return {
        distanceMeters: Math.max(0, Math.round(distanceMeters)),
        durationSeconds: Math.max(0, Math.round(durationMillis / 1000)),
        encodedPolyline: encodePolyline(points),
      };
    }

    if (!routesLib.DirectionsService) {
      throw new Error('Routes SDK unavailable.');
    }
    const service = new routesLib.DirectionsService();
    const result = await service.route({ origin, destination, travelMode });
    const firstRoute = result.routes[0];
    const firstLeg = firstRoute?.legs[0];
    const distanceMeters = firstLeg?.distance?.value;
    const durationSeconds = firstLeg?.duration?.value;
    if (
      typeof distanceMeters !== 'number' ||
      typeof durationSeconds !== 'number' ||
      !Number.isFinite(distanceMeters) ||
      !Number.isFinite(durationSeconds)
    ) {
      throw new Error('Incomplete directions response.');
    }
    const rawPath = firstRoute?.overview_path ?? [];
    const points: Coordinates[] =
      rawPath.length >= 2
        ? rawPath.map((point) => ({ latitude: point.lat(), longitude: point.lng() }))
        : [request.origin.coordinates, request.destination.coordinates];
    return {
      distanceMeters: Math.max(0, Math.round(distanceMeters)),
      durationSeconds: Math.max(0, Math.round(durationSeconds)),
      encodedPolyline: encodePolyline(points),
    };
  }

  private materializeCachedLeg(request: RouteLegRequest, cached: CachedLegValue): RouteLeg {
    let path: readonly Coordinates[];
    try {
      const decoded = decodePolyline(cached.encodedPolyline);
      path =
        decoded.length >= 2
          ? decoded
          : [request.origin.coordinates, request.destination.coordinates];
    } catch {
      path = [request.origin.coordinates, request.destination.coordinates];
    }
    return immutable({
      fromActivityId: request.fromActivityId,
      toActivityId: request.toActivityId,
      mode: request.mode,
      distanceMeters: cached.distanceMeters,
      durationSeconds: cached.durationSeconds,
      path,
      estimated: false,
    });
  }

  private storeInCache(key: string, value: CachedLegValue): void {
    if (this.memoryCache.has(key)) this.memoryCache.delete(key);
    this.memoryCache.set(key, value);
    while (this.memoryCache.size > MAX_CACHE_ENTRIES) {
      const oldest = this.memoryCache.keys().next().value;
      if (oldest === undefined) break;
      this.memoryCache.delete(oldest);
    }
  }

  private hydrateCache(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    try {
      const raw = this.storage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return;
      const parsed = record(JSON.parse(raw) as unknown);
      const entries = parsed['entries'];
      if (!Array.isArray(entries)) return;
      for (const item of entries.slice(-MAX_CACHE_ENTRIES)) {
        const entry = record(item);
        const key = entry['key'];
        const distanceMeters = entry['distanceMeters'];
        const durationSeconds = entry['durationSeconds'];
        const encodedPolyline = entry['encodedPolyline'];
        if (
          typeof key === 'string' &&
          typeof distanceMeters === 'number' &&
          Number.isSafeInteger(distanceMeters) &&
          distanceMeters >= 0 &&
          typeof durationSeconds === 'number' &&
          Number.isSafeInteger(durationSeconds) &&
          durationSeconds >= 0 &&
          typeof encodedPolyline === 'string' &&
          encodedPolyline.length <= 100_000
        ) {
          this.memoryCache.set(key, { distanceMeters, durationSeconds, encodedPolyline });
        }
      }
    } catch {
      // Cache corruption is non-fatal.
    }
  }

  private persistCache(): void {
    try {
      const entries = [...this.memoryCache.entries()].map(([key, value]) => ({
        key,
        ...value,
      }));
      this.storage.setItem(CACHE_STORAGE_KEY, JSON.stringify({ entries }));
    } catch {
      // Ignore storage quota failures for ephemeral route cache.
    }
  }
}
