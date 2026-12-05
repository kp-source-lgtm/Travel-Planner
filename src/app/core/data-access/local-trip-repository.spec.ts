import { TestBed } from '@angular/core/testing';
import { createDemoTrip } from '../data/demo-trip';
import { AppError } from '../domain/errors';
import {
  LocalTripRepository,
  TRIP_STORAGE,
  decodeStoredTrip,
  storageKey,
} from './local-trip-repository';

describe('LocalTripRepository', () => {
  let storage: Map<string, string>;
  let repository: LocalTripRepository;
  beforeEach(() => {
    storage = new Map();
    TestBed.configureTestingModule({
      providers: [
        LocalTripRepository,
        {
          provide: TRIP_STORAGE,
          useValue: {
            keys: () => [...storage.keys()],
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => {
              storage.set(key, value);
            },
            removeItem: (key: string) => {
              storage.delete(key);
            },
          },
        },
      ],
    });
    repository = TestBed.inject(LocalTripRepository);
  });

  it('round trips a validated, versioned trip and increments its revision', async () => {
    const demo = createDemoTrip();
    expect(await repository.load(demo.id)).toBeNull();
    const first = await repository.save(demo, null);
    expect(first.revision).toBe(1);
    const loaded = await repository.load(demo.id);
    expect(loaded?.trip).toEqual(demo);
    expect(Object.isFrozen(loaded?.trip.activities)).toBe(true);
    expect((await repository.save(demo, 1)).revision).toBe(2);
    await expect(repository.save(demo, 1)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('lists valid trips without overwriting or hiding unreadable records', async () => {
    await repository.save(createDemoTrip(), null);
    storage.set('unrelated-setting', 'value');
    storage.set('travel-planner:trip:broken', '{broken');
    const listing = await repository.list();
    expect(listing.trips.map((trip) => trip.id)).toEqual(['tokyo-demo']);
    expect(listing.unreadableCount).toBe(1);
    expect(storage.get('travel-planner:trip:broken')).toBe('{broken');
  });

  it('reports enumeration failures instead of showing a misleading empty catalog', async () => {
    vi.spyOn(TestBed.inject(TRIP_STORAGE), 'keys').mockImplementation(() => {
      throw new Error('Denied');
    });
    await expect(repository.list()).rejects.toMatchObject({ code: 'storage' });
  });

  it('preserves corrupt and newer-schema records on both reads and writes', async () => {
    const demo = createDemoTrip(),
      key = storageKey(demo.id);
    for (const raw of [
      '{broken',
      JSON.stringify({ schemaVersion: 99, revision: 1, trip: demo }),
      JSON.stringify({ schemaVersion: 1, revision: 1, trip: { ...demo, days: [] } }),
    ]) {
      storage.set(key, raw);
      await expect(repository.load(demo.id)).rejects.toBeInstanceOf(AppError);
      await expect(repository.save(demo, null)).rejects.toBeInstanceOf(AppError);
      expect(storage.get(key)).toBe(raw);
    }
  });

  it('reports storage failures without claiming a successful save', async () => {
    const port = TestBed.inject(TRIP_STORAGE);
    vi.spyOn(port, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await expect(repository.save(createDemoTrip(), null)).rejects.toMatchObject({
      code: 'storage',
    });
    expect(storage.size).toBe(0);
    vi.spyOn(port, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    await expect(repository.load(createDemoTrip().id)).rejects.toMatchObject({ code: 'storage' });
  });

  it('rejects wrong identities and invalid envelopes and migrates v1 records on save', async () => {
    const trip = createDemoTrip();
    storage.set(
      storageKey(trip.id),
      JSON.stringify({ schemaVersion: 1, revision: 1, trip }),
    );
    const migrated = await repository.load(trip.id);
    expect(migrated?.revision).toBe(1);
    expect((await repository.save(trip, 1)).revision).toBe(2);
    expect(JSON.parse(storage.get(storageKey(trip.id))!)['schemaVersion']).toBe(2);

    storage.set(
      storageKey(trip.id),
      JSON.stringify({ schemaVersion: 1, revision: 1, trip: { ...trip, id: 'another-trip' } }),
    );
    await expect(repository.load(trip.id)).rejects.toMatchObject({ code: 'storage' });
    expect(() =>
      decodeStoredTrip(JSON.stringify({ schemaVersion: 1, revision: -1, trip })),
    ).toThrow();
  });

  it('deletes saved trips and enforces expectedRevision while preserving corrupt records', async () => {
    const demo = createDemoTrip();
    await repository.save(demo, null);
    await expect(repository.delete(demo.id, 99)).rejects.toMatchObject({ code: 'conflict' });
    expect(await repository.load(demo.id)).not.toBeNull();

    await repository.delete(demo.id, 1);
    expect(await repository.load(demo.id)).toBeNull();
    await expect(repository.delete(demo.id)).rejects.toMatchObject({ code: 'not-found' });

    storage.set(storageKey(demo.id), '{broken');
    await expect(repository.delete(demo.id)).rejects.toMatchObject({ code: 'storage' });
    expect(storage.get(storageKey(demo.id))).toBe('{broken');
  });
});
