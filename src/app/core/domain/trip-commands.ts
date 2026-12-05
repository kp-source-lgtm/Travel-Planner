import { AppError, requireCondition } from './errors';
import { ActivityId, DayId, immutable, title } from './primitives';
import { minorUnits } from './money';
import { ActivityDraft, ActivityPatch, DayDraft, Trip, TripDetailsPatch } from './trip';
import { assertTripInvariants, parseActivity, parseDay, timeZone } from './trip-validation';

function commit(trip: Trip): Trip {
  assertTripInvariants(trip);
  return immutable(trip);
}
function requireDay(trip: Trip, id: DayId): void {
  if (!trip.days.some((day) => day.id === id))
    throw new AppError('not-found', 'The destination day no longer exists.');
}
function requireActivity(trip: Trip, id: ActivityId) {
  const activity = trip.activities.find((item) => item.id === id);
  if (!activity) throw new AppError('not-found', 'The activity no longer exists.');
  return activity;
}
function compact(trip: Trip, activities: Trip['activities']): Trip {
  const counts = new Map<DayId, number>();
  const ordered = [...activities].sort((a, b) => a.position - b.position);
  const positions = new Map<ActivityId, number>();
  for (const activity of ordered) {
    const next = counts.get(activity.dayId) ?? 0;
    positions.set(activity.id, next);
    counts.set(activity.dayId, next + 1);
  }
  return commit({
    ...trip,
    activities: activities.map((activity) =>
      activity.position === positions.get(activity.id)
        ? activity
        : { ...activity, position: positions.get(activity.id) ?? 0 },
    ),
  });
}
export function addActivity(trip: Trip, dayId: DayId, draft: ActivityDraft, id: ActivityId): Trip {
  requireDay(trip, dayId);
  const position = trip.activities.filter((activity) => activity.dayId === dayId).length;
  const activity = parseActivity({ ...draft, id, dayId, position });
  return commit({ ...trip, activities: [...trip.activities, activity] });
}
export function updateActivity(trip: Trip, id: ActivityId, patch: ActivityPatch): Trip {
  const current = requireActivity(trip, id);
  // Identity, day, and order cannot be overwritten through an edit payload.
  const updated = parseActivity({
    ...current,
    ...patch,
    id: current.id,
    dayId: current.dayId,
    position: current.position,
  });
  return commit({
    ...trip,
    activities: trip.activities.map((activity) => (activity.id === id ? updated : activity)),
  });
}
export function removeActivity(trip: Trip, id: ActivityId): Trip {
  requireActivity(trip, id);
  return compact(
    trip,
    trip.activities.filter((activity) => activity.id !== id),
  );
}
export function moveActivity(
  trip: Trip,
  id: ActivityId,
  destination: DayId,
  position?: number,
): Trip {
  const activity = requireActivity(trip, id);
  requireDay(trip, destination);
  const target = trip.activities
    .filter((item) => item.dayId === destination && item.id !== id)
    .sort((a, b) => a.position - b.position);
  const index = position ?? target.length;
  requireCondition(
    Number.isInteger(index) && index >= 0 && index <= target.length,
    'Invalid destination position.',
  );
  target.splice(index, 0, { ...activity, dayId: destination });
  const replacements = new Map(
    target.map((item, order) => [item.id, { ...item, position: order }]),
  );
  const moved = trip.activities.map((item) => replacements.get(item.id) ?? item);
  // Compact only the source day; target positions are already explicit.
  const source = moved
    .filter((item) => item.dayId === activity.dayId && item.dayId !== destination)
    .sort((a, b) => a.position - b.position);
  const sourcePositions = new Map(source.map((item, order) => [item.id, order]));
  return commit({
    ...trip,
    activities: moved.map((item) =>
      sourcePositions.has(item.id)
        ? { ...item, position: sourcePositions.get(item.id) ?? 0 }
        : item,
    ),
  });
}
export function replaceDays(trip: Trip, drafts: readonly DayDraft[]): Trip {
  // Reject orphaned activities; callers must explicitly move/delete them first.
  return commit({ ...trip, days: drafts.map(parseDay) });
}
export function updateTripDetails(trip: Trip, patch: TripDetailsPatch): Trip {
  return commit({
    ...trip,
    title: patch.title === undefined ? trip.title : title(patch.title),
    destination: patch.destination === undefined ? trip.destination : title(patch.destination),
    timeZone: patch.timeZone === undefined ? trip.timeZone : timeZone(patch.timeZone),
    budgetMinor: patch.budgetMinor === undefined ? trip.budgetMinor : minorUnits(patch.budgetMinor),
  });
}
