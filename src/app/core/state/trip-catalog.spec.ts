import { TestBed } from '@angular/core/testing';
import { TripCatalog, TRIP_ID_FACTORY } from './trip-catalog';
import { MemoryTripRepository } from '../../testing/memory-trip-repository';
import { TripRepository } from '../data-access/trip-repository';
import { tripId } from '../domain/primitives';
import { AppError } from '../domain/errors';

describe('TripCatalog', () => {
  const input = {
    title: 'Rome',
    destination: 'Italy',
    startDate: '2027-04-01',
    endDate: '2027-04-03',
    timeZone: 'Europe/Rome',
    currency: 'EUR' as const,
    budgetMinor: 150000,
  };
  let repository: MemoryTripRepository, catalog: TripCatalog;
  beforeEach(() => {
    repository = new MemoryTripRepository();
    TestBed.configureTestingModule({
      providers: [
        TripCatalog,
        { provide: TripRepository, useValue: repository },
        { provide: TRIP_ID_FACTORY, useValue: () => tripId('custom') },
      ],
    });
    catalog = TestBed.inject(TripCatalog);
  });
  it('creates a new trip and exposes it in the catalog without overwriting on ID conflicts', async () => {
    expect(await catalog.create(input)).toEqual({ ok: true, value: 'custom' });
    await catalog.load();
    expect(catalog.state()).toMatchObject({
      status: 'ready',
      listing: { trips: [{ id: 'custom', title: 'Rome', dayCount: 3 }] },
    });
    expect(await catalog.create({ ...input, title: 'Replacement' })).toMatchObject({
      ok: false,
      error: { code: 'conflict' },
    });
    expect((await repository.load(tripId('custom')))?.trip.title).toBe('Rome');
  });
  it('blocks duplicate submissions and returns persistence errors without a success result', async () => {
    let reject!: (error: unknown) => void;
    vi.spyOn(repository, 'save').mockImplementation(
      () =>
        new Promise((_, no) => {
          reject = no;
        }),
    );
    const pending = catalog.create(input);
    expect(catalog.creating()).toBe(true);
    expect(await catalog.create(input)).toMatchObject({ ok: false, error: { code: 'busy' } });
    reject(new AppError('storage', 'Storage full'));
    expect(await pending).toMatchObject({ ok: false, error: { code: 'storage' } });
    expect(catalog.creating()).toBe(false);
  });
  it('deletes a saved trip from storage and updates the catalog listing', async () => {
    await catalog.create(input);
    await catalog.load();
    expect(await catalog.remove(tripId('custom'))).toEqual({ ok: true, value: undefined });
    expect(catalog.state()).toMatchObject({
      status: 'ready',
      listing: { trips: [] },
    });
    expect(await repository.load(tripId('custom'))).toBeNull();
  });
});
