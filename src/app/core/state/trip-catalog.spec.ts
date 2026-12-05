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
  it('deletes with the listed revision and refreshes the list when the trip changed meanwhile', async () => {
    await catalog.create(input);
    await catalog.load();
    const deleteSpy = vi.spyOn(repository, 'delete');
    const stored = await repository.load(tripId('custom'));
    await repository.save({ ...stored!.trip, title: 'Rome, edited elsewhere' }, 1);

    expect(await catalog.remove(tripId('custom'))).toEqual({
      ok: false,
      error: {
        code: 'conflict',
        message: 'This trip changed since the list loaded. Check it and delete again.',
      },
    });
    expect(deleteSpy).toHaveBeenLastCalledWith('custom', 1);
    expect(await repository.load(tripId('custom'))).not.toBeNull();
    expect(catalog.state()).toMatchObject({
      status: 'ready',
      listing: { trips: [{ id: 'custom', title: 'Rome, edited elsewhere', revision: 2 }] },
    });
    expect(catalog.deleting()).toBeNull();

    expect(await catalog.remove(tripId('custom'))).toEqual({ ok: true, value: undefined });
    expect(deleteSpy).toHaveBeenLastCalledWith('custom', 2);
  });
  it('refreshes the list when the trip was already deleted elsewhere', async () => {
    await catalog.create(input);
    await catalog.load();
    await repository.delete(tripId('custom'));
    expect(await catalog.remove(tripId('custom'))).toMatchObject({
      ok: false,
      error: { code: 'not-found' },
    });
    expect(catalog.state()).toMatchObject({ status: 'ready', listing: { trips: [] } });
  });
  it('refuses to delete a trip that is not in the loaded list', async () => {
    const deleteSpy = vi.spyOn(repository, 'delete');
    expect(await catalog.remove(tripId('unknown'))).toMatchObject({
      ok: false,
      error: { code: 'conflict' },
    });
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
