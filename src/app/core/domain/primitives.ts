import { requireCondition } from './errors';

declare const brand: unique symbol;
export type Branded<T, Name extends string> = T & { readonly [brand]: Name };
export type TripId = Branded<string, 'TripId'>;
export type DayId = Branded<string, 'DayId'>;
export type ActivityId = Branded<string, 'ActivityId'>;
export type LocalDate = Branded<string, 'LocalDate'>;
export type LocalTime = Branded<string, 'LocalTime'>;

function id<T extends string>(value: unknown): Branded<string, T> {
  requireCondition(
    typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value),
    'Invalid identifier.',
  );
  return value as Branded<string, T>;
}
export const tripId = (value: unknown): TripId => id<'TripId'>(value);
export const dayId = (value: unknown): DayId => id<'DayId'>(value);
export const activityId = (value: unknown): ActivityId => id<'ActivityId'>(value);

export function isTitle(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 200;
}
export function title(value: unknown): string {
  requireCondition(isTitle(value), 'Enter a title between 1 and 200 characters.');
  return value.trim();
}
export function isLocalTime(value: unknown): value is LocalTime {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
export function localTime(value: unknown): LocalTime {
  requireCondition(isLocalTime(value), 'Time must be HH:mm in 24-hour format.');
  return value;
}
export function localDate(value: unknown): LocalDate {
  requireCondition(
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
    'Date must be YYYY-MM-DD.',
  );
  const parsed = new Date(value + 'T00:00:00Z');
  requireCondition(
    Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value,
    'Date does not exist.',
  );
  return value as LocalDate;
}

/** Freeze newly created data; shared frozen branches are skipped. No mutation escapes the domain. */
export function immutable<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(immutable);
    Object.freeze(value);
  }
  return value;
}
