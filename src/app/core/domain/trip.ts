import { ActivityId, DayId, LocalDate, LocalTime, TripId } from './primitives';
import { CurrencyCode, MinorUnits } from './money';

export const ACTIVITY_CATEGORIES = [
  'food',
  'transport',
  'accommodation',
  'sightseeing',
  'other',
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];
export function isActivityCategory(value: unknown): value is ActivityCategory {
  return typeof value === 'string' && ACTIVITY_CATEGORIES.some((category) => category === value);
}
export const TRAVEL_MODES = ['walking', 'transit', 'driving', 'bicycling'] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];
export function isTravelMode(value: unknown): value is TravelMode {
  return typeof value === 'string' && TRAVEL_MODES.some((mode) => mode === value);
}
export interface Coordinates {
  readonly latitude: number;
  readonly longitude: number;
}
export interface Place {
  readonly name: string;
  readonly address?: string;
  readonly placeId?: string;
  readonly coordinates?: Coordinates;
}
export interface ItineraryDay {
  readonly id: DayId;
  readonly date: LocalDate;
  readonly title: string;
}
export interface Activity {
  readonly id: ActivityId;
  readonly dayId: DayId;
  readonly title: string;
  readonly time: LocalTime;
  readonly category: ActivityCategory;
  readonly costMinor: MinorUnits;
  /** Contiguous, zero-based order within the day; independent of scheduled time. */
  readonly position: number;
  readonly place?: Place;
  readonly notes?: string;
  /** Preferred travel mode from this activity to the next located stop on the same day. */
  readonly travelMode?: TravelMode;
}
export interface Trip {
  readonly id: TripId;
  readonly title: string;
  readonly destination: string;
  readonly timeZone: string;
  readonly currency: CurrencyCode;
  readonly budgetMinor: MinorUnits;
  readonly days: readonly ItineraryDay[];
  readonly activities: readonly Activity[];
}
/** UI/application command inputs are validated before becoming domain entities. */
export interface ActivityDraft {
  readonly title: string;
  readonly time: string;
  readonly category: ActivityCategory;
  readonly costMinor: number;
  readonly place?: Place | null;
  readonly notes?: string | null;
  readonly travelMode?: TravelMode | null;
}
export type ActivityPatch = Partial<ActivityDraft>;
export interface DayDraft {
  readonly id: DayId;
  readonly date: string;
  readonly title: string;
}
export interface TripDetailsPatch {
  readonly title?: string;
  readonly destination?: string;
  readonly timeZone?: string;
  readonly budgetMinor?: number;
}
export interface BudgetSummary {
  readonly plannedMinor: number;
  readonly remainingMinor: number;
  readonly isOverBudget: boolean;
  readonly byCategory: Readonly<Record<ActivityCategory, number>>;
}
