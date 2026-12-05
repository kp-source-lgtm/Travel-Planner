import { requireCondition } from './errors';
import { ActivityId, DayId, LocalTime, immutable } from './primitives';
import { Activity, Coordinates, Place, TravelMode } from './trip';

export type LocatedPlace = Place & { readonly coordinates: Coordinates };
export interface LocatedActivity extends Activity {
  readonly place: LocatedPlace;
  /** 1-based pin number matching the itinerary stop order for the day. */
  readonly stopNumber: number;
}
export interface RouteLegRequest {
  readonly key: string;
  readonly fromActivityId: ActivityId;
  readonly toActivityId: ActivityId;
  readonly origin: LocatedPlace;
  readonly destination: LocatedPlace;
  readonly mode: TravelMode;
}
export interface RouteLeg {
  readonly fromActivityId: ActivityId;
  readonly toActivityId: ActivityId;
  readonly mode: TravelMode;
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly path: readonly Coordinates[];
  readonly estimated: boolean;
}
export interface ScheduleConflict {
  readonly fromActivityId: ActivityId;
  readonly toActivityId: ActivityId;
  readonly availableSeconds: number;
  readonly requiredSeconds: number;
}
export interface DayRoute {
  readonly dayId: DayId;
  readonly defaultMode: TravelMode;
  readonly stops: readonly LocatedActivity[];
  readonly unlocatedCount: number;
  readonly legs: readonly RouteLeg[];
  readonly totalDistanceMeters: number;
  readonly totalDurationSeconds: number;
  readonly conflicts: readonly ScheduleConflict[];
}

const EARTH_RADIUS_METERS = 6_371_008.8;
const DETOUR_FACTOR = 1.3;
const MODE_SPEED_MPS: Readonly<Record<TravelMode, number>> = {
  walking: 1.35,
  bicycling: 4.2,
  transit: 7.5,
  driving: 10.5,
};

export function hasCoordinates(place: Place | undefined): place is LocatedPlace {
  return (
    place !== undefined &&
    place.coordinates !== undefined &&
    Number.isFinite(place.coordinates.latitude) &&
    Number.isFinite(place.coordinates.longitude) &&
    Math.abs(place.coordinates.latitude) <= 90 &&
    Math.abs(place.coordinates.longitude) <= 180
  );
}

export function extractDayStops(activities: readonly Activity[]): {
  readonly stops: readonly LocatedActivity[];
  readonly unlocatedCount: number;
} {
  const ordered = [...activities].sort((left, right) => left.position - right.position);
  const stops: LocatedActivity[] = [];
  let unlocatedCount = 0;
  for (const activity of ordered) {
    if (hasCoordinates(activity.place)) {
      stops.push(
        immutable({
          ...activity,
          place: activity.place,
          stopNumber: stops.length + 1,
        }),
      );
    } else {
      unlocatedCount++;
    }
  }
  return immutable({ stops, unlocatedCount });
}

function pointKey(place: LocatedPlace): string {
  if (place.placeId) return 'pid:' + place.placeId;
  return place.coordinates.latitude.toFixed(5) + ',' + place.coordinates.longitude.toFixed(5);
}

export function legCacheKey(
  origin: LocatedPlace,
  destination: LocatedPlace,
  mode: TravelMode,
): string {
  return `${pointKey(origin)}->${pointKey(destination)}@${mode}`;
}

export function buildDayLegRequests(
  stops: readonly LocatedActivity[],
  defaultMode: TravelMode,
): readonly RouteLegRequest[] {
  const requests: RouteLegRequest[] = [];
  for (let index = 0; index + 1 < stops.length; index++) {
    const from = stops[index]!;
    const to = stops[index + 1]!;
    const mode = from.travelMode ?? defaultMode;
    requests.push(
      immutable({
        key: legCacheKey(from.place, to.place, mode),
        fromActivityId: from.id,
        toActivityId: to.id,
        origin: from.place,
        destination: to.place,
        mode,
      }),
    );
  }
  return immutable(requests);
}

export function haversineMeters(origin: Coordinates, destination: Coordinates): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latDelta = toRadians(destination.latitude - origin.latitude);
  const lngDelta = toRadians(destination.longitude - origin.longitude);
  const originLat = toRadians(origin.latitude);
  const destinationLat = toRadians(destination.latitude);
  const h =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(originLat) * Math.cos(destinationLat) * Math.sin(lngDelta / 2) ** 2;
  const centralAngle = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.max(0, Math.round(EARTH_RADIUS_METERS * centralAngle));
}

export function estimateRouteLeg(request: RouteLegRequest): RouteLeg {
  const straightMeters = haversineMeters(
    request.origin.coordinates,
    request.destination.coordinates,
  );
  const distanceMeters = Math.round(straightMeters * DETOUR_FACTOR);
  const durationSeconds =
    distanceMeters === 0
      ? 0
      : Math.max(60, Math.round(distanceMeters / MODE_SPEED_MPS[request.mode]));
  return immutable({
    fromActivityId: request.fromActivityId,
    toActivityId: request.toActivityId,
    mode: request.mode,
    distanceMeters,
    durationSeconds,
    path: [request.origin.coordinates, request.destination.coordinates],
    estimated: true,
  });
}

export function minutesOfDay(time: LocalTime): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

export function detectScheduleConflicts(
  stops: readonly LocatedActivity[],
  legs: readonly RouteLeg[],
): readonly ScheduleConflict[] {
  const byPair = new Map(
    legs.map((leg) => [`${leg.fromActivityId}->${leg.toActivityId}`, leg] as const),
  );
  const conflicts: ScheduleConflict[] = [];
  for (let index = 0; index + 1 < stops.length; index++) {
    const from = stops[index]!;
    const to = stops[index + 1]!;
    const leg = byPair.get(`${from.id}->${to.id}`);
    if (!leg) continue;
    const deltaMinutes = minutesOfDay(to.time) - minutesOfDay(from.time);
    // Only compare sequential clock times; reversed times indicate unordered notes rather than a tight gap.
    if (deltaMinutes >= 0 && deltaMinutes * 60 < leg.durationSeconds) {
      conflicts.push(
        immutable({
          fromActivityId: from.id,
          toActivityId: to.id,
          availableSeconds: deltaMinutes * 60,
          requiredSeconds: leg.durationSeconds,
        }),
      );
    }
  }
  return immutable(conflicts);
}

export function assembleDayRoute(
  dayId: DayId,
  activities: readonly Activity[],
  legs: readonly RouteLeg[],
  defaultMode: TravelMode,
): DayRoute {
  const { stops, unlocatedCount } = extractDayStops(activities);
  let totalDistanceMeters = 0;
  let totalDurationSeconds = 0;
  for (const leg of legs) {
    requireCondition(
      Number.isSafeInteger(leg.distanceMeters) && leg.distanceMeters >= 0,
      'Invalid leg distance.',
    );
    requireCondition(
      Number.isSafeInteger(leg.durationSeconds) && leg.durationSeconds >= 0,
      'Invalid leg duration.',
    );
    totalDistanceMeters += leg.distanceMeters;
    totalDurationSeconds += leg.durationSeconds;
  }
  return immutable({
    dayId,
    defaultMode,
    stops,
    unlocatedCount,
    legs,
    totalDistanceMeters,
    totalDurationSeconds,
    conflicts: detectScheduleConflicts(stops, legs),
  });
}

export function decodePolyline(encoded: string): readonly Coordinates[] {
  requireCondition(encoded.length <= 100_000, 'Encoded polyline exceeds maximum length.');
  const points: Coordinates[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      requireCondition(index < encoded.length, 'Malformed encoded polyline.');
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      requireCondition(index < encoded.length, 'Malformed encoded polyline.');
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    const latitude = lat / 1e5;
    const longitude = lng / 1e5;
    requireCondition(
      Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180,
      'Decoded coordinate out of bounds.',
    );
    points.push({ latitude, longitude });
  }
  return immutable(points);
}

export function encodePolyline(points: readonly Coordinates[]): string {
  let previousLat = 0;
  let previousLng = 0;
  let output = '';
  const encodeValue = (delta: number) => {
    let value = delta < 0 ? ~(delta << 1) : delta << 1;
    while (value >= 0x20) {
      output += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
      value >>= 5;
    }
    output += String.fromCharCode(value + 63);
  };
  for (const point of points) {
    const lat = Math.round(point.latitude * 1e5);
    const lng = Math.round(point.longitude * 1e5);
    encodeValue(lat - previousLat);
    encodeValue(lng - previousLng);
    previousLat = lat;
    previousLng = lng;
  }
  return output;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 min';
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}
