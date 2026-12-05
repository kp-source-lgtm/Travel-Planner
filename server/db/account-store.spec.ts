import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDemoTrip } from '../../src/app/core/data/demo-trip';
import { verifyPassword } from '../auth/password';
import { AccountStore, SESSION_REFRESH_MS, SESSION_TTL_MS } from './account-store';
import { openDatabase } from './connection';
import { MIGRATIONS, migrate } from './migrations';
import { SqliteTripStore } from './sqlite-trip-store';

const amy = { username: 'Amy', password: 'correct horse battery' };

describe('AccountStore', () => {
  let db: DatabaseSync;
  let clock: number;
  let accounts: AccountStore;
  beforeEach(() => {
    db = openDatabase(':memory:');
    clock = Date.parse('2027-01-01T00:00:00Z');
    accounts = new AccountStore(db, () => clock);
  });
  afterEach(() => db.close());

  it('stores only a salted scrypt hash and verifies the password', async () => {
    const user = await accounts.register(amy);
    const row = db.prepare('SELECT password_hash FROM users').get();
    const hash = String(row?.['password_hash']);
    expect(hash.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(hash).not.toContain(amy.password);
    expect(await verifyPassword(amy.password, hash)).toBe(true);
    expect(await accounts.verify({ username: 'amy', password: amy.password })).toEqual(user);
    expect(await accounts.verify({ username: 'Amy', password: 'wrong password' })).toBeNull();
    expect(await accounts.verify({ username: 'nobody', password: amy.password })).toBeNull();
  });

  it('rejects usernames that differ only in case', async () => {
    await accounts.register(amy);
    await expect(
      accounts.register({ username: 'AMY', password: 'another password' }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('lets only the first account claim trips saved before accounts existed', async () => {
    const trips = new SqliteTripStore(db);
    trips.save('', createDemoTrip(), null);
    const first = await accounts.register(amy);
    const second = await accounts.register({ username: 'ben', password: 'another password' });
    expect(trips.list(first.id).trips).toHaveLength(1);
    expect(trips.load(first.id, createDemoTrip().id)?.trip.activities.length).toBeGreaterThan(0);
    expect(trips.list(second.id).trips).toHaveLength(0);
    expect(trips.list('').trips).toHaveLength(0);
  });

  it('creates sessions that expire, slide forward and can be deleted', async () => {
    const user = await accounts.register(amy);
    const token = accounts.createSession(user);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(db.prepare('SELECT * FROM sessions').all())).not.toContain(token);
    expect(accounts.findSession(token)).toEqual({ user, refreshed: false });

    clock += SESSION_TTL_MS - SESSION_REFRESH_MS + 1000;
    expect(accounts.findSession(token)?.refreshed).toBe(true);
    clock += SESSION_TTL_MS - 1000;
    expect(accounts.findSession(token)?.user).toEqual(user);
    clock += SESSION_TTL_MS + 1;
    expect(accounts.findSession(token)).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });

    const other = accounts.createSession(user);
    accounts.deleteSession(other);
    expect(accounts.findSession(other)).toBeNull();
    expect(accounts.findSession('not-a-token')).toBeNull();
  });

  it('purges expired sessions', async () => {
    const user = await accounts.register(amy);
    accounts.createSession(user);
    clock += SESSION_TTL_MS + 1;
    expect(accounts.purgeExpiredSessions()).toBe(1);
  });

  it('resets a password and signs the user out everywhere', async () => {
    const user = await accounts.register(amy);
    const token = accounts.createSession(user);
    expect(await accounts.resetPassword('amy', 'a brand new password')).toBe(true);
    expect(accounts.findSession(token)).toBeNull();
    expect(await accounts.verify(amy)).toBeNull();
    expect(await accounts.verify({ username: 'amy', password: 'a brand new password' })).toEqual(
      user,
    );
    expect(await accounts.resetPassword('nobody', 'a brand new password')).toBe(false);
  });
});

describe('migration v2', () => {
  it('keeps every v1 trip, day and activity as unclaimed rows', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db, MIGRATIONS.slice(0, 1));
    const v1 = MIGRATIONS[0];
    expect(v1?.version).toBe(1);
    const demo = createDemoTrip();
    db.exec(`INSERT INTO trips VALUES ('${demo.id}', 'T', 'D', 'Asia/Tokyo', 'JPY', 0, 3, 'x', 'y');
             INSERT INTO itinerary_days VALUES ('${demo.id}', 'd1', '2027-01-01', 'Day 1');
             INSERT INTO activities (trip_id, id, day_id, title, time, category, cost_minor, position,
                                     place_name, latitude, longitude)
             VALUES ('${demo.id}', 'a1', 'd1', 'Sushi', '12:00', 'food', 500, 0, 'Shop', 35.6, 139.7);`);
    expect(migrate(db)).toBe(2);
    expect(db.prepare('SELECT owner_id, id, revision FROM trips').all()).toEqual([
      { owner_id: '', id: demo.id, revision: 3 },
    ]);
    expect(db.prepare('SELECT owner_id, trip_id, id FROM itinerary_days').all()).toEqual([
      { owner_id: '', trip_id: demo.id, id: 'd1' },
    ]);
    expect(db.prepare('SELECT owner_id, id, latitude FROM activities').all()).toEqual([
      { owner_id: '', id: 'a1', latitude: 35.6 },
    ]);
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    db.close();
  });
});
