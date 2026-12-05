import { TestBed } from '@angular/core/testing';
import { createDemoTrip } from '../data/demo-trip';
import { TripListing } from '../data-access/trip-repository';
import { AppError } from '../domain/errors';
import { tripId } from '../domain/primitives';
import { Trip } from '../domain/trip';
import { createTrip } from '../domain/trip-creation';
import { MemoryTripRepository } from '../../testing/memory-trip-repository';
import { TripRepository } from '../data-access/trip-repository';
import { LEGACY_TRIP_REPOSITORY, LegacyTripImport } from './legacy-trip-import';

class BrowserRepository extends MemoryTripRepository {
  unreadableCount = 0;
  override async list(): Promise<TripListing> {
    return { ...(await super.list()), unreadableCount: this.unreadableCount };
  }
}
const trip = (id: string, title = id): Trip =>
  createTrip(tripId(id), {
    title,
    destination: 'Melbourne, Australia',
    startDate: '2027-01-01',
    endDate: '2027-01-02',
    timeZone: 'Australia/Melbourne',
    currency: 'AUD',
    budgetMinor: 1000,
  });

describe('LegacyTripImport', () => {
  let browser: BrowserRepository;
  let server: MemoryTripRepository;
  let importer: LegacyTripImport;
  const setup = (legacy: BrowserRepository | null) => {
    TestBed.configureTestingModule({
      providers: [
        LegacyTripImport,
        { provide: TripRepository, useValue: server },
        { provide: LEGACY_TRIP_REPOSITORY, useValue: legacy },
      ],
    });
    importer = TestBed.inject(LegacyTripImport);
  };
  beforeEach(async () => {
    browser = new BrowserRepository();
    server = new MemoryTripRepository();
    await browser.save(trip('rome', 'Rome'), null);
    await browser.save(trip('oslo', 'Oslo'), null);
    await browser.save(createDemoTrip(), null);
    await server.save(createDemoTrip(), null);
  });

  it('offers only browser trips that the server does not have yet', async () => {
    browser.unreadableCount = 2;
    setup(browser);
    expect(importer.pending()).toBe(0);
    await importer.scan();
    expect(importer.pending()).toBe(2);
    expect(importer.unreadable()).toBe(2);
  });

  it('imports missing trips, keeps every browser copy and clears the prompt', async () => {
    browser.unreadableCount = 1;
    setup(browser);
    await importer.scan();
    const result = await importer.importAll();
    expect(result).toEqual({
      ok: true,
      value: { imported: 2, skipped: 1, failed: 0, unreadable: 1 },
    });
    expect((await server.load(tripId('rome')))?.trip).toEqual(trip('rome', 'Rome'));
    expect((await server.load(tripId('oslo')))?.revision).toBe(1);
    expect((await browser.list()).trips).toHaveLength(3);
    expect(importer.pending()).toBe(0);
    expect(importer.importing()).toBe(false);
  });

  it('skips trips created on the server meanwhile and counts other failures', async () => {
    setup(browser);
    const save = server.save.bind(server);
    vi.spyOn(server, 'save').mockImplementation(async (value, expected) => {
      if (value.id === 'rome') throw new AppError('conflict', 'Exists.');
      if (value.id === 'oslo') throw new AppError('storage', 'Down.');
      return save(value, expected);
    });
    const result = await importer.importAll();
    expect(result).toEqual({
      ok: true,
      value: { imported: 0, skipped: 2, failed: 1, unreadable: 0 },
    });
    expect(importer.pending()).toBe(2);
    expect((await browser.list()).trips).toHaveLength(3);
  });

  it('offers nothing when either store cannot be read, and reports import errors', async () => {
    setup(browser);
    vi.spyOn(server, 'list').mockRejectedValue(new AppError('storage', 'Server offline.'));
    await importer.scan();
    expect(importer.pending()).toBe(0);
    expect(await importer.importAll()).toEqual({
      ok: false,
      error: { code: 'storage', message: 'Server offline.' },
    });
    expect(importer.importing()).toBe(false);
  });

  it('rejects overlapping imports', async () => {
    setup(browser);
    const first = importer.importAll();
    expect(await importer.importAll()).toMatchObject({ ok: false, error: { code: 'busy' } });
    expect((await first).ok).toBe(true);
  });

  it('does nothing without a browser store', async () => {
    setup(null);
    await importer.scan();
    expect(importer.pending()).toBe(0);
    expect(await importer.importAll()).toEqual({
      ok: true,
      value: { imported: 0, skipped: 0, failed: 0, unreadable: 0 },
    });
  });
});
