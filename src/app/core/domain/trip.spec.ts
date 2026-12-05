import { createDemoTrip } from '../data/demo-trip';
import {
  addActivity,
  moveActivity,
  removeActivity,
  replaceDays,
  updateActivity,
  updateTripDetails,
} from './trip-commands';
import { activityId, dayId, localDate, tripId } from './primitives';
import { MAX_MONEY_MINOR, addMoney, parseCostMinor } from './money';
import { parseTrip } from './trip-validation';
import { indexActivities, spendingByCategory, summarizeBudget } from './trip-selectors';
import { ActivityDraft } from './trip';

const coffee: ActivityDraft = {
  title: ' Coffee ',
  time: '10:00',
  category: 'food',
  costMinor: 600,
};

describe('trip domain', () => {
  it('validates data and freezes nested entities while preserving untouched branches', () => {
    const trip = createDemoTrip();
    const changed = addActivity(trip, dayId('day-5'), coffee, activityId('coffee'));
    expect(changed.activities.at(-1)?.title).toBe('Coffee');
    expect(trip.activities).toHaveLength(7);
    expect(changed.days).toBe(trip.days);
    expect(changed.activities[0]).toBe(trip.activities[0]);
    expect(Object.isFrozen(changed.activities)).toBe(true);
    expect(Object.isFrozen(changed.activities[0]?.place?.coordinates)).toBe(true);
    expect(() => Reflect.set(changed, 'title', 'mutated')).not.toThrow();
    expect(changed.title).toBe('Five days in Tokyo');
  });

  it('updates, moves, reorders and deletes without losing day order or changing time', () => {
    let trip = createDemoTrip();
    trip = moveActivity(trip, activityId('hotel'), dayId('day-2'), 0);
    const index = indexActivities(trip.activities);
    expect(index.get(dayId('day-2'))?.map((activity) => activity.id)).toEqual([
      'hotel',
      'train',
      'crossing',
    ]);
    expect(index.get(dayId('day-1'))?.map((activity) => activity.position)).toEqual([0, 1]);
    trip = moveActivity(trip, activityId('crossing'), dayId('day-2'), 0);
    expect(
      indexActivities(trip.activities)
        .get(dayId('day-2'))
        ?.map((activity) => activity.id),
    ).toEqual(['crossing', 'hotel', 'train']);
    trip = updateActivity(trip, activityId('crossing'), { costMinor: 400, time: '07:00' });
    expect(trip.activities.find((activity) => activity.id === 'hotel')?.time).toBe('15:00');
    trip = removeActivity(trip, activityId('hotel'));
    expect(
      indexActivities(trip.activities)
        .get(dayId('day-2'))
        ?.map((activity) => activity.position),
    ).toEqual([0, 1]);
    expect(
      summarizeBudget(trip.budgetMinor, spendingByCategory(trip.activities)).plannedMinor,
    ).toBe(5200);
  });

  it('rejects invalid commands atomically', () => {
    const trip = createDemoTrip();
    for (const patch of [
      { title: ' ' },
      { time: '24:00' },
      { costMinor: -1 },
      { costMinor: 1.1 },
    ]) {
      expect(() =>
        addActivity(trip, dayId('day-1'), { ...coffee, ...patch }, activityId('new')),
      ).toThrow();
    }
    expect(() => addActivity(trip, dayId('missing'), coffee, activityId('new'))).toThrow();
    expect(() => addActivity(trip, dayId('day-1'), coffee, activityId('temple'))).toThrow();
    expect(() => moveActivity(trip, activityId('temple'), dayId('day-2'), 100)).toThrow();
    expect(() => replaceDays(trip, [])).toThrow();
    expect(() => updateTripDetails(trip, { timeZone: 'Not/AZone' })).toThrow();
    expect(trip.activities).toHaveLength(7);
  });

  it('supports empty trips and rejects orphan references and impossible dates', () => {
    const trip = createDemoTrip();
    expect(parseTrip({ ...trip, days: [], activities: [] }).days).toHaveLength(0);
    expect(() => parseTrip({ ...trip, days: [] })).toThrow();
    expect(() => localDate('2027-02-29')).toThrow();
    expect(localDate('2028-02-29')).toBe('2028-02-29');
    expect(() => parseTrip({ ...trip, days: [...trip.days].reverse() })).toThrow();
    expect(() =>
      parseTrip({ ...trip, activities: [...trip.activities, trip.activities[0]] }),
    ).toThrow();
    expect(() => tripId('../elsewhere')).toThrow();
  });

  it('rejects malformed external objects instead of trusting their TypeScript cast', () => {
    const trip = createDemoTrip();
    const activity = trip.activities[0]!;
    for (const invalid of [
      null,
      {},
      { ...trip, currency: 'UNKNOWN' },
      { ...trip, activities: [{ ...activity, category: 'invalid' }] },
      { ...trip, activities: [{ ...activity, position: 9 }] },
      {
        ...trip,
        activities: [
          { ...activity, place: { name: 'X', coordinates: { latitude: 91, longitude: 0 } } },
        ],
      },
    ])
      expect(() => parseTrip(invalid)).toThrow();
  });

  it('keeps exact amounts and detects both individual limits and total overflow', () => {
    expect(parseCostMinor('0.29', 'AUD')).toBe(29);
    expect(parseCostMinor('15.5', 'EUR')).toBe(1550);
    expect(parseCostMinor('600', 'JPY')).toBe(600);
    for (const text of ['', '-1', '1e3', '1,000', '0.001', String(MAX_MONEY_MINOR + 1)]) {
      expect(parseCostMinor(text, 'JPY')).toBeNull();
    }
    expect(parseCostMinor('1.001', 'USD')).toBeNull();
    expect(() => addMoney(Number.MAX_SAFE_INTEGER, 1)).toThrow();
    const trip = updateTripDetails(createDemoTrip(), { budgetMinor: 100 });
    expect(
      summarizeBudget(trip.budgetMinor, spendingByCategory(trip.activities)).remainingMinor,
    ).toBe(-44700);
  });

  it('prevents accidental mixing of entity identifiers at compile time', () => {
    if (false) {
      // @ts-expect-error TripId must not be used as a DayId.
      addActivity(createDemoTrip(), tripId('trip'), coffee, activityId('activity'));
    }
    expect(true).toBe(true);
  });
});
