import { signedInAuthProvider } from '../../../testing/signed-in-auth';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import {
  CURRENT_SCHEMA_VERSION,
  LocalTripRepository,
  StoragePort,
  TRIP_STORAGE,
  storageKey,
} from '../../../core/data-access/local-trip-repository';
import { TripRepository } from '../../../core/data-access/trip-repository';
import { AppError } from '../../../core/domain/errors';
import { tripId } from '../../../core/domain/primitives';
import { createTrip } from '../../../core/domain/trip-creation';
import { LEGACY_TRIP_REPOSITORY } from '../../../core/state/legacy-trip-import';
import { MemoryTripRepository } from '../../../testing/memory-trip-repository';

describe('Importing browser trips from the catalog', () => {
  const legacyTrip = createTrip(tripId('browser-trip'), {
    title: 'Browser trip',
    destination: 'Kyoto',
    startDate: '2027-04-01',
    endDate: '2027-04-02',
    timeZone: 'Asia/Tokyo',
    currency: 'JPY',
    budgetMinor: 50000,
  });
  const existingTrip = { ...legacyTrip, id: tripId('saved-trip'), title: 'Original browser title' };
  const raw = (trip: typeof legacyTrip) =>
    JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, revision: 6, trip });

  let destination: MemoryTripRepository;
  let records: Map<string, string>;

  beforeEach(() => {
    destination = new MemoryTripRepository();
    records = new Map([
      [storageKey(legacyTrip.id), raw(legacyTrip)],
      [storageKey(existingTrip.id), raw(existingTrip)],
      [storageKey(tripId('unreadable')), '{broken'],
    ]);
    const storage: StoragePort = {
      keys: () => [...records.keys()],
      getItem: (key) => records.get(key) ?? null,
      setItem: (key, value) => {
        records.set(key, value);
      },
      removeItem: (key) => {
        records.delete(key);
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        signedInAuthProvider,
        { provide: TripRepository, useValue: destination },
        { provide: LEGACY_TRIP_REPOSITORY, useClass: LocalTripRepository },
        { provide: TRIP_STORAGE, useValue: storage },
      ],
    });
  });

  async function catalog() {
    const harness = await RouterTestingHarness.create('/trips');
    const settle = async () => {
      await harness.fixture.whenStable();
      harness.detectChanges();
    };
    await settle();
    const page = harness.routeNativeElement!;
    const importButton = () => page.querySelector<HTMLButtonElement>('.import-banner button');
    const report = () =>
      page.querySelector('[aria-label="Browser trip import result"]')?.textContent;
    return { page, importButton, report, settle };
  }

  it('offers only missing trips, updates the catalog, and preserves every browser record', async () => {
    await destination.save({ ...existingTrip, title: 'Server title' }, null);
    const originalRecords = [...records];
    const { page, importButton, report, settle } = await catalog();

    expect(page.querySelector('.import-banner')?.textContent).toContain('1 trip');
    expect(page.querySelector('.warning')?.textContent).toContain('Unreadable browser records');
    expect(page.querySelector('[href="/trips/browser-trip"]')).toBeNull();

    importButton()!.click();
    await settle();

    expect(importButton()).toBeNull();
    expect(report()).toContain('Imported: 1');
    expect(report()).toContain('Already in the catalog: 1');
    expect(report()).toContain('Unreadable browser records: 1');
    expect(page.querySelector('[href="/trips/browser-trip"]')?.textContent).toContain(
      'Browser trip',
    );
    expect(page.querySelector('[href="/trips/saved-trip"]')?.textContent).toContain('Server title');
    expect([...records]).toEqual(originalRecords);
  });

  it('closes a stale delete confirmation and requires a fresh review of the changed trip', async () => {
    await destination.save(existingTrip, null);
    const { page, settle } = await catalog();

    page.querySelector<HTMLButtonElement>('.delete-link')!.click();
    await settle();
    expect(page.querySelector('.confirmation')?.textContent).toContain(existingTrip.title);

    const changed = { ...existingTrip, title: 'Updated in another tab' };
    await destination.save(changed, 1);
    page.querySelector<HTMLButtonElement>('.confirmation .danger-btn')!.click();
    await settle();

    expect(page.querySelector('.confirmation')).toBeNull();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'This trip changed since the list loaded. Check it and delete again.',
    );
    expect(page.querySelector('[href="/trips/saved-trip"]')?.textContent).toContain(changed.title);
    expect(await destination.load(existingTrip.id)).toMatchObject({ revision: 2 });

    page.querySelector<HTMLButtonElement>('.delete-link')!.click();
    await settle();
    expect(page.querySelector('.confirmation')?.textContent).toContain(changed.title);
    page.querySelector<HTMLButtonElement>('.confirmation .danger-btn')!.click();
    await settle();

    expect(await destination.load(existingTrip.id)).toBeNull();
  });

  it('keeps a failed copy available for retry and reports success after retrying', async () => {
    records.delete(storageKey(existingTrip.id));
    const save = vi.spyOn(destination, 'save');
    save.mockRejectedValueOnce(new AppError('storage', 'Could not save.'));
    const { importButton, report, settle } = await catalog();

    importButton()!.click();
    await settle();
    expect(report()).toContain('Could not import: 1');
    expect(importButton()?.disabled).toBe(false);
    expect(records.get(storageKey(legacyTrip.id))).toBe(raw(legacyTrip));

    importButton()!.click();
    await settle();
    expect(report()).toContain('Imported: 1');
    expect(importButton()).toBeNull();
  });
});
