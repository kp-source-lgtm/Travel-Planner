import { requireCondition } from './errors';
import { activityId, dayId, immutable, localDate, localTime, title, tripId } from './primitives';
import { currencyCode, minorUnits, addMoney } from './money';
import {
  Activity,
  ItineraryDay,
  Place,
  Trip,
  isActivityCategory,
  isTravelMode,
} from './trip';

export function record(value: unknown): Record<string, unknown> {
  requireCondition(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Expected an object.',
  );
  return value as Record<string, unknown>;
}
export function timeZone(value: unknown): string {
  requireCondition(typeof value === 'string' && value.length <= 100, 'Invalid time zone.');
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
  } catch {
    requireCondition(false, 'Unknown time zone.');
  }
  return value;
}
export function parsePlace(value: unknown): Place {
  const item = record(value);
  const result: {
    name: string;
    address?: string;
    placeId?: string;
    coordinates?: { latitude: number; longitude: number };
  } = { name: title(item['name']) };
  if (item['address'] !== undefined && item['address'] !== null) {
    requireCondition(
      typeof item['address'] === 'string' && item['address'].length <= 1000,
      'Invalid address.',
    );
    const trimmed = item['address'].trim();
    if (trimmed.length > 0) result.address = trimmed;
  }
  if (item['placeId'] !== undefined && item['placeId'] !== null) {
    requireCondition(
      typeof item['placeId'] === 'string' && item['placeId'].length <= 300,
      'Invalid place identifier.',
    );
    const trimmed = item['placeId'].trim();
    if (trimmed.length > 0) result.placeId = trimmed;
  }
  if (item['coordinates'] !== undefined && item['coordinates'] !== null) {
    const point = record(item['coordinates']);
    const latitude = point['latitude'],
      longitude = point['longitude'];
    requireCondition(
      typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 90,
      'Invalid latitude.',
    );
    requireCondition(
      typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180,
      'Invalid longitude.',
    );
    result.coordinates = { latitude, longitude };
  }
  return immutable(result);
}
export function parseDay(value: unknown): ItineraryDay {
  const item = record(value);
  return immutable({
    id: dayId(item['id']),
    date: localDate(item['date']),
    title: title(item['title']),
  });
}
export function parseActivity(value: unknown): Activity {
  const item = record(value),
    category = item['category'],
    position = item['position'];
  requireCondition(isActivityCategory(category), 'Unknown activity category.');
  requireCondition(
    typeof position === 'number' && Number.isSafeInteger(position) && position >= 0,
    'Invalid activity order.',
  );
  const notes = item['notes'];
  requireCondition(
    notes === undefined || notes === null || (typeof notes === 'string' && notes.length <= 5000),
    'Notes must be at most 5000 characters.',
  );
  const travelMode = item['travelMode'];
  requireCondition(
    travelMode === undefined || travelMode === null || isTravelMode(travelMode),
    'Unknown travel mode.',
  );
  const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
  return immutable({
    id: activityId(item['id']),
    dayId: dayId(item['dayId']),
    title: title(item['title']),
    time: localTime(item['time']),
    category,
    costMinor: minorUnits(item['costMinor']),
    position,
    ...(item['place'] == null ? {} : { place: parsePlace(item['place']) }),
    ...(trimmedNotes.length > 0 ? { notes: trimmedNotes } : {}),
    ...(isTravelMode(travelMode) ? { travelMode } : {}),
  });
}
export function assertTripInvariants(trip: Trip): void {
  requireCondition(
    trip.days.length <= 3660 && trip.activities.length <= 10000,
    'Trip exceeds the supported size.',
  );
  const days = new Set<string>();
  let previousDate = '';
  for (const day of trip.days) {
    requireCondition(!days.has(day.id), 'Duplicate day identifier.');
    requireCondition(
      day.date > previousDate,
      'Days must have unique dates in chronological order.',
    );
    days.add(day.id);
    previousDate = day.date;
  }
  const ids = new Set<string>();
  const positions = new Map<string, Set<number>>();
  let total = 0;
  for (const activity of trip.activities) {
    requireCondition(days.has(activity.dayId), 'Activity references a missing day.');
    requireCondition(!ids.has(activity.id), 'Duplicate activity identifier.');
    ids.add(activity.id);
    const order = positions.get(activity.dayId) ?? new Set<number>();
    requireCondition(!order.has(activity.position), 'Duplicate activity position.');
    order.add(activity.position);
    positions.set(activity.dayId, order);
    total = addMoney(total, activity.costMinor);
  }
  for (const order of positions.values()) {
    requireCondition(
      [...order].every((position) => position < order.size),
      'Activity positions must be contiguous within each day.',
    );
  }
}
/** Untrusted storage/API JSON enters the app only through this decoder. */
export function parseTrip(value: unknown): Trip {
  const item = record(value);
  const days = item['days'],
    activities = item['activities'];
  requireCondition(Array.isArray(days) && days.length <= 3660, 'Invalid itinerary days.');
  requireCondition(Array.isArray(activities) && activities.length <= 10000, 'Invalid activities.');
  const trip: Trip = {
    id: tripId(item['id']),
    title: title(item['title']),
    destination: title(item['destination']),
    timeZone: timeZone(item['timeZone']),
    currency: currencyCode(item['currency']),
    budgetMinor: minorUnits(item['budgetMinor']),
    days: days.map(parseDay),
    activities: activities.map(parseActivity),
  };
  assertTripInvariants(trip);
  return immutable(trip);
}
