import { TestBed } from '@angular/core/testing';
import { TripStore, TRIP_SEED } from './trip-store';
import { TripRepository, StoredTrip } from '../data-access/trip-repository';
import { MemoryTripRepository } from '../../testing/memory-trip-repository';
import { createDemoTrip } from '../data/demo-trip';
import { AppError } from '../domain/errors';
import { activityId, dayId, tripId } from '../domain/primitives';
import { parseTrip } from '../domain/trip-validation';
import { ActivityDraft } from '../domain/trip';

const coffee: ActivityDraft = { title: 'Coffee', time: '10:00', category: 'food', costMinor: 600 };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
describe('TripStore', () => {
  let repository: MemoryTripRepository;
  let store: TripStore;
  beforeEach(() => {
    repository = new MemoryTripRepository();
    TestBed.configureTestingModule({
      providers: [
        TripStore,
        { provide: TripRepository, useValue: repository },
        {
          provide: TRIP_SEED,
          useValue: (id: string) => (id === 'tokyo-demo' ? createDemoTrip() : null),
        },
      ],
    });
    store = TestBed.inject(TripStore);
  });

  it('loads once, persists mutations, and restores them in a new store', async () => {
    await store.load(tripId('tokyo-demo'));
    store.selectDay(dayId('day-5'));
    expect((await store.addActivity(dayId('day-5'), coffee)).ok).toBe(true);
    expect(store.activitiesForSelectedDay()).toHaveLength(1);
    expect(store.budget().remainingMinor).toBe(34600);
    const fresh = TestBed.runInInjectionContext(() => new TripStore());
    await fresh.load(tripId('tokyo-demo'));
    expect(fresh.trip()?.activities).toHaveLength(8);
  });

  it('does not publish uncommitted changes and prevents duplicate saves', async () => {
    await store.load(tripId('tokyo-demo'));
    const original = store.trip();
    const pending = deferred<StoredTrip>();
    vi.spyOn(repository, 'save').mockReturnValue(pending.promise);
    const first = store.addActivity(dayId('day-5'), coffee);
    expect(store.saving()).toBe(true);
    expect(store.trip()).toBe(original);
    expect(await store.addActivity(dayId('day-5'), coffee)).toMatchObject({
      ok: false,
      error: { code: 'busy' },
    });
    pending.reject(new AppError('storage', 'Storage is full.'));
    expect(await first).toMatchObject({ ok: false, error: { code: 'storage' } });
    expect(store.trip()).toBe(original);
    expect(store.saving()).toBe(false);
  });

  it('repairs selection after removing an empty day and handles zero-day trips', async () => {
    await store.load(tripId('tokyo-demo'));
    store.selectDay(dayId('day-5'));
    expect((await store.replaceDays(store.trip()!.days.slice(0, 4))).ok).toBe(true);
    expect(store.selectedDayId()).toBe('day-1');
    const empty = parseTrip({ ...createDemoTrip(), id: 'empty', days: [], activities: [] });
    await repository.save(empty, null);
    await store.load(empty.id);
    expect(store.selectedDay()).toBeNull();
    expect(store.activitiesForSelectedDay()).toHaveLength(0);
    expect(store.budget().plannedMinor).toBe(0);
  });

  it('does not recompute spending or recreate day lists just to change selection', async () => {
    await store.load(tripId('tokyo-demo'));
    const totals = store.budget().byCategory;
    const firstDay = store.activitiesForSelectedDay();
    store.selectDay(dayId('day-2'));
    expect(store.budget().byCategory).toBe(totals);
    store.selectDay(dayId('day-1'));
    expect(store.activitiesForSelectedDay()).toBe(firstDay);
  });

  it('ignores stale load responses and reports missing trips', async () => {
    const pending = deferred<StoredTrip | null>();
    vi.spyOn(repository, 'load').mockImplementation((id) =>
      id === 'slow' ? pending.promise : Promise.resolve(null),
    );
    const slow = store.load(tripId('slow'));
    await store.load(tripId('missing'));
    pending.resolve({ trip: createDemoTrip(), revision: 1 });
    await slow;
    expect(store.state()).toMatchObject({ status: 'error', error: { code: 'not-found' } });
    expect(store.trip()).toBeNull();
  });

  it('does not let an old save replace a newly loaded trip', async () => {
    await store.load(tripId('tokyo-demo'));
    const other = parseTrip({ ...createDemoTrip(), id: 'other', title: 'Other trip' });
    await repository.save(other, null);
    const pending = deferred<StoredTrip>();
    vi.spyOn(repository, 'save').mockReturnValue(pending.promise);
    const saving = store.removeActivity(activityId('temple'));
    await store.load(other.id);
    pending.resolve({ trip: createDemoTrip(), revision: 2 });
    expect(await saving).toMatchObject({ ok: false });
    expect(store.trip()?.id).toBe('other');
  });

  it('reports revision conflicts and preserves the active snapshot', async () => {
    await store.load(tripId('tokyo-demo'));
    const before = store.trip();
    await repository.save(createDemoTrip(), 1);
    expect(await store.removeActivity(activityId('temple'))).toMatchObject({
      ok: false,
      error: { code: 'conflict' },
    });
    expect(store.trip()).toBe(before);
  });
});
