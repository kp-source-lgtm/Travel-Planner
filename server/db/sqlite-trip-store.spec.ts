import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDemoTrip } from '../../src/app/core/data/demo-trip';
import { dayId, tripId } from '../../src/app/core/domain/primitives';
import { Trip } from '../../src/app/core/domain/trip';
import { createTrip } from '../../src/app/core/domain/trip-creation';
import { openDatabase } from './connection';
import { MIGRATIONS, migrate } from './migrations';
import { SqliteTripStore } from './sqlite-trip-store';

const OWNER = 'owner-a';
const custom = (id: string, title: string): Trip =>
  createTrip(tripId(id), {
    title,
    destination: 'Melbourne, Australia',
    startDate: '2027-01-01',
    endDate: '2027-01-03',
    timeZone: 'Australia/Melbourne',
    currency: 'AUD',
    budgetMinor: 50000,
  });

describe('SqliteTripStore', () => {
  let db: DatabaseSync;
  let store: SqliteTripStore;
  beforeEach(() => {
    db = openDatabase(':memory:');
    store = new SqliteTripStore(db);
  });
  afterEach(() => db.close());

  it('applies pragmas and records the schema version', () => {
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    expect(db.prepare('SELECT version FROM schema_migrations').all()).toEqual([
      { version: 1 },
      { version: 2 },
    ]);
    expect(migrate(db)).toBe(2);
    expect(() => migrate(db, [])).toThrow(/newer/);
  });

  it('round trips a trip with places, coordinates, notes and travel modes', () => {
    const demo = createDemoTrip();
    expect(demo.activities.some((activity) => activity.place?.coordinates)).toBe(true);
    expect(store.load(OWNER, demo.id)).toBeNull();
    expect(store.save(OWNER, demo, null).revision).toBe(1);
    const loaded = store.load(OWNER, demo.id);
    expect(loaded?.revision).toBe(1);
    expect(loaded?.trip).toEqual({
      ...demo,
      activities: [...demo.activities].sort(
        (a, b) =>
          demo.days.findIndex((day) => day.id === a.dayId) -
            demo.days.findIndex((day) => day.id === b.dayId) || a.position - b.position,
      ),
    });
    expect(Object.isFrozen(loaded?.trip.activities)).toBe(true);
  });

  it('keeps trips that reuse the same day ids apart', () => {
    const first = custom('first', 'First');
    const second = custom('second', 'Second');
    expect(first.days[0]?.id).toBe(second.days[0]?.id);
    store.save(OWNER, first, null);
    store.save(OWNER, second, null);
    store.save(OWNER, { ...first, title: 'First again', days: first.days.slice(0, 1) }, 1);
    expect(store.load(OWNER, second.id)?.trip.days).toHaveLength(3);
    expect(store.load(OWNER, first.id)?.trip.days).toHaveLength(1);
  });

  it('increments revisions and rejects stale, duplicate or orphaned writes', () => {
    const trip = custom('rome', 'Rome');
    store.save(OWNER, trip, null);
    expect(() => store.save(OWNER, trip, null)).toThrow(
      expect.objectContaining({ code: 'conflict' }),
    );
    expect(store.save(OWNER, { ...trip, title: 'Rome 2' }, 1)).toMatchObject({ revision: 2 });
    expect(() => store.save(OWNER, { ...trip, title: 'Stale' }, 1)).toThrow(
      expect.objectContaining({ code: 'conflict' }),
    );
    expect(store.load(OWNER, trip.id)?.trip.title).toBe('Rome 2');
    expect(() => store.save(OWNER, custom('ghost', 'Ghost'), 1)).toThrow(
      expect.objectContaining({ code: 'not-found' }),
    );
  });

  it('validates trips before writing anything', () => {
    const trip = custom('bad', 'Bad');
    expect(() => store.save(OWNER, { ...trip, budgetMinor: -5 as never }, null)).toThrow(
      expect.objectContaining({ code: 'validation' }),
    );
    expect(store.load(OWNER, trip.id)).toBeNull();
  });

  it('rolls back the whole save when a child row fails', () => {
    const demo = createDemoTrip();
    store.save(OWNER, demo, null);
    db.exec(`CREATE TRIGGER fail_activity BEFORE INSERT ON activities
             BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    expect(() => store.save(OWNER, { ...demo, title: 'Changed' }, 1)).toThrow(/boom/);
    db.exec('DROP TRIGGER fail_activity');
    const loaded = store.load(OWNER, demo.id);
    expect(loaded?.revision).toBe(1);
    expect(loaded?.trip.title).toBe(demo.title);
    expect(loaded?.trip.activities).toHaveLength(demo.activities.length);
    expect(db.isTransaction).toBe(false);
  });

  it('deletes with an optional revision check and cascades to child rows', () => {
    const demo = createDemoTrip();
    store.save(OWNER, demo, null);
    expect(() => store.delete(OWNER, demo.id, 7)).toThrow(
      expect.objectContaining({ code: 'conflict' }),
    );
    store.delete(OWNER, demo.id, 1);
    expect(store.load(OWNER, demo.id)).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM activities').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM itinerary_days').get()).toEqual({ n: 0 });
    expect(() => store.delete(OWNER, demo.id)).toThrow(
      expect.objectContaining({ code: 'not-found' }),
    );
  });

  it('lists summaries from SQL, including trips without days', () => {
    store.save(OWNER, custom('b', 'Bravo'), null);
    store.save(OWNER, { ...custom('a', 'Alpha'), days: [], activities: [] }, null);
    const listing = store.list(OWNER);
    expect(listing.unreadableCount).toBe(0);
    expect(listing.trips.find((trip) => trip.id === 'b')).toEqual({
      id: 'b',
      title: 'Bravo',
      destination: 'Melbourne, Australia',
      startDate: '2027-01-01',
      endDate: '2027-01-03',
      dayCount: 3,
      revision: 1,
    });
    expect(listing.trips.find((trip) => trip.id === 'a')).toMatchObject({
      startDate: null,
      endDate: null,
      dayCount: 0,
    });
  });

  it('reports corrupt rows as storage errors instead of validation errors', () => {
    const trip = custom('corrupt', 'Corrupt');
    store.save(OWNER, trip, null);
    db.prepare("UPDATE itinerary_days SET date = '2027-02-30' WHERE id = ?").run(
      dayId('day-2027-01-01'),
    );
    expect(() => store.load(OWNER, trip.id)).toThrow(expect.objectContaining({ code: 'storage' }));
  });

  it('enforces the composite day link and coordinate pairing at the SQL layer', () => {
    store.save(OWNER, custom('fk', 'FK'), null);
    expect(() =>
      db
        .prepare(
          `INSERT INTO activities (owner_id, trip_id, id, day_id, title, time, category, cost_minor, position)
           VALUES ('owner-a', 'fk', 'x', 'day-2099-01-01', 'X', '09:00', 'food', 0, 0)`,
        )
        .run(),
    ).toThrow(/FOREIGN KEY/);
    expect(() =>
      db
        .prepare(
          `INSERT INTO activities (owner_id, trip_id, id, day_id, title, time, category, cost_minor,
                                   position, place_name, latitude)
           VALUES ('owner-a', 'fk', 'y', 'day-2027-01-01', 'Y', '09:00', 'food', 0, 0, 'Somewhere', 1.5)`,
        )
        .run(),
    ).toThrow(/CHECK/);
    expect(MIGRATIONS).toHaveLength(2);
  });

  it('keeps owners apart, even for the same trip id', () => {
    const demo = createDemoTrip();
    store.save(OWNER, demo, null);
    expect(store.load('owner-b', demo.id)).toBeNull();
    expect(store.list('owner-b').trips).toEqual([]);
    expect(() => store.save('owner-b', demo, 1)).toThrow(
      expect.objectContaining({ code: 'not-found' }),
    );
    expect(() => store.delete('owner-b', demo.id)).toThrow(
      expect.objectContaining({ code: 'not-found' }),
    );
    expect(store.save('owner-b', { ...demo, title: 'Mine' }, null).revision).toBe(1);
    expect(store.load(OWNER, demo.id)?.trip.title).toBe(demo.title);
    store.delete('owner-b', demo.id);
    expect(store.load(OWNER, demo.id)?.revision).toBe(1);
  });
});
