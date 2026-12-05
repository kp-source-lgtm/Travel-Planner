import { requireCondition } from './errors';
import { CurrencyCode, minorUnits } from './money';
import { DayId, TripId, dayId, immutable, localDate, title, tripId } from './primitives';
import { Trip } from './trip';
import { parseTrip, record } from './trip-validation';

export const MAX_TRIP_DAYS = 3660;
export interface CreateTripInput {
  readonly title: string;
  readonly destination: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly timeZone: string;
  readonly currency: CurrencyCode;
  readonly budgetMinor: number;
}
export interface TripSummary {
  readonly id: TripId;
  readonly title: string;
  readonly destination: string;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly dayCount: number;
}
export function itineraryDates(start: string, end: string): readonly string[] {
  const first = localDate(start),
    last = localDate(end);
  requireCondition(last >= first, 'End date must be on or after the start date.');
  // UTC arithmetic enumerates calendar dates without local daylight-saving shifts.
  const firstMs = Date.parse(first + 'T00:00:00Z'),
    lastMs = Date.parse(last + 'T00:00:00Z');
  const count = (lastMs - firstMs) / 86_400_000 + 1;
  requireCondition(count <= MAX_TRIP_DAYS, 'Choose a trip of at most ' + MAX_TRIP_DAYS + ' days.');
  return Array.from({ length: count }, (_, index) =>
    new Date(firstMs + index * 86_400_000).toISOString().slice(0, 10),
  );
}
export function createTrip(id: TripId, input: CreateTripInput): Trip {
  const dates = itineraryDates(input.startDate, input.endDate);
  return parseTrip({
    id,
    title: input.title,
    destination: input.destination,
    timeZone: input.timeZone,
    currency: input.currency,
    budgetMinor: minorUnits(input.budgetMinor),
    days: dates.map((date, index) => ({
      id: dayId('day-' + date) satisfies DayId,
      date,
      title: 'Day ' + (index + 1),
    })),
    activities: [],
  });
}
export function tripSummary(trip: Trip): TripSummary {
  return immutable({
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    startDate: trip.days[0]?.date ?? null,
    endDate: trip.days.at(-1)?.date ?? null,
    dayCount: trip.days.length,
  });
}

/** Validate a catalog projection without requiring the full trip. */
export function parseTripSummary(value: unknown): TripSummary {
  const item = record(value);
  const dayCount = item['dayCount'];
  requireCondition(
    typeof dayCount === 'number' &&
      Number.isSafeInteger(dayCount) &&
      dayCount >= 0 &&
      dayCount <= MAX_TRIP_DAYS,
    'Invalid itinerary day count.',
  );

  const startDate = item['startDate'] === null ? null : localDate(item['startDate']);
  const endDate = item['endDate'] === null ? null : localDate(item['endDate']);
  requireCondition(
    dayCount === 0
      ? startDate === null && endDate === null
      : startDate !== null && endDate !== null && startDate <= endDate,
    'Invalid itinerary date range.',
  );

  return immutable({
    id: tripId(item['id']),
    title: title(item['title']),
    destination: title(item['destination']),
    startDate,
    endDate,
    dayCount,
  });
}
/** A catalog row: the summary plus the revision a delete from the list must match. */
export interface CatalogEntry extends TripSummary {
  readonly revision: number;
}
/** Untrusted catalog JSON enters the app only through this decoder. */
export function parseCatalogEntry(value: unknown): CatalogEntry {
  const revision = record(value)['revision'];
  requireCondition(
    typeof revision === 'number' && Number.isSafeInteger(revision) && revision >= 1,
    'Invalid trip revision.',
  );
  return immutable({ ...parseTripSummary(value), revision });
}
