import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { tripId } from '../domain/primitives';
import { createTrip, tripSummary } from '../domain/trip-creation';
import { TripStore } from '../state/trip-store';
import { TRIP_REQUEST_TIMEOUT } from './http-request';
import { HttpTripRepository } from './http-trip-repository';
import { TripRepository } from './trip-repository';

describe('HttpTripRepository', () => {
  const url = '/api/trips';
  const id = tripId('test-trip');
  const trip = createTrip(id, {
    title: 'Seoul',
    destination: 'Seoul',
    startDate: '2029-04-01',
    endDate: '2029-04-02',
    timeZone: 'Asia/Seoul',
    currency: 'AUD',
    budgetMinor: 0,
  });
  let repository: TripRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        TripStore,
        { provide: TRIP_REQUEST_TIMEOUT, useValue: 100 },
        { provide: TripRepository, useClass: HttpTripRepository },
      ],
    });
    repository = TestBed.inject(TripRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sorts and freezes decoded summaries using the local catalog ordering', async () => {
    const list = repository.list();
    const row = { ...tripSummary(trip), revision: 4 };
    http.expectOne({ method: 'GET', url }).flush({
      trips: [
        { ...row, id: 'z', title: 'Zebra' },
        { ...row, id: 'b', title: 'apple' },
        { ...row, id: 'a', title: 'apple' },
      ],
      unreadableCount: 0,
    });
    const result = await list;
    expect(result.trips.map((item) => item.id)).toEqual(['a', 'b', 'z']);
    expect(result.trips[0]?.revision).toBe(4);
    expect(Object.isFrozen(result.trips)).toBe(true);
    expect(Object.isFrozen(result.trips[0])).toBe(true);
  });

  it.each([
    { trips: {}, unreadableCount: 0 },
    { trips: [], unreadableCount: -1 },
    { trips: [{ ...tripSummary(trip), startDate: '2029-02-30', revision: 1 }], unreadableCount: 0 },
    { trips: [tripSummary(trip)], unreadableCount: 0 },
    { trips: [{ ...tripSummary(trip), revision: 0 }], unreadableCount: 0 },
  ])('rejects invalid catalog data', async (body) => {
    const list = repository.list();
    http.expectOne(url).flush(body);
    await expect(list).rejects.toMatchObject({ code: 'storage' });
  });

  it('returns null from load on 404 so the demo can seed', async () => {
    const load = repository.load(id);
    http.expectOne(url + '/' + id).flush(null, { status: 404, statusText: 'Not found' });
    await expect(load).resolves.toBeNull();
  });

  it.each([
    { trip, revision: 0 },
    { trip, revision: 1.5 },
    { trip: { ...trip, id: 'another-trip' }, revision: 1 },
    { trip: { ...trip, currency: 'invalid' }, revision: 1 },
  ])('rejects invalid stored-trip envelopes', async (body) => {
    const load = repository.load(id);
    http.expectOne(url + '/' + id).flush(body);
    await expect(load).rejects.toMatchObject({ code: 'storage' });
  });

  it('sends create and update preconditions and returns the decoded server result', async () => {
    const create = repository.save(trip, null);
    const put = http.expectOne({ method: 'PUT', url: url + '/' + id });
    expect(put.request.headers.get('If-None-Match')).toBe('*');
    expect(put.request.headers.has('If-Match')).toBe(false);
    expect(put.request.body).toEqual(trip);
    put.flush({ trip, revision: 1 }, { status: 201, statusText: 'Created' });
    await expect(create).resolves.toEqual({ trip, revision: 1 });

    const update = repository.save(trip, 1);
    const edit = http.expectOne({ method: 'PUT', url: url + '/' + id });
    expect(edit.request.headers.get('If-Match')).toBe('"v1"');
    expect(edit.request.headers.has('If-None-Match')).toBe(false);
    const stored = { trip: { ...trip, title: 'Canonical title' }, revision: 2 };
    edit.flush(stored);
    await expect(update).resolves.toEqual(stored);
  });

  it.each([undefined, 3])(
    'deletes with the expected condition for revision %s',
    async (revision) => {
      const remove = repository.delete(id, revision);
      const request = http.expectOne({ method: 'DELETE', url: url + '/' + id });
      expect(request.request.headers.get('If-Match')).toBe(revision === 3 ? '"v3"' : null);
      request.flush(null, { status: 204, statusText: 'No Content' });
      await expect(remove).resolves.toBeUndefined();
    },
  );

  it.each([
    [400, 'validation'],
    [404, 'not-found'],
    [409, 'conflict'],
    [412, 'conflict'],
    [413, 'validation'],
    [428, 'storage'],
    [500, 'storage'],
  ])('maps HTTP %s to %s and uses typed server messages', async (status, code) => {
    const save = repository.save(trip, 1);
    http
      .expectOne(url + '/' + id)
      .flush({ code: 'server-code', message: 'Server detail' }, { status, statusText: 'Error' });
    await expect(save).rejects.toMatchObject({ code, message: 'Server detail' });
  });

  it('maps 403 to a consistent refusal message', async () => {
    const list = repository.list();
    http
      .expectOne(url)
      .flush(
        { code: 'forbidden-host', message: 'Internal policy detail' },
        { status: 403, statusText: 'Forbidden' },
      );
    await expect(list).rejects.toMatchObject({
      code: 'storage',
      message: 'The trip server refused this request.',
    });
  });

  it('cancels an unanswered save at the deadline and clears the saving state', async () => {
    vi.useFakeTimers();
    try {
      const store = TestBed.inject(TripStore);
      const loading = store.load(id);
      http.expectOne(url + '/' + id).flush({ trip, revision: 1 });
      await loading;

      const saving = store.updateDetails({ title: 'Edited title' });
      const request = http.expectOne({ method: 'PUT', url: url + '/' + id });
      await vi.advanceTimersByTimeAsync(99);
      expect(store.saving()).toBe(true);
      await vi.advanceTimersByTimeAsync(1);

      expect(await saving).toEqual({
        ok: false,
        error: {
          code: 'storage',
          message: 'The trip server took too long to respond. Check that it is running and retry.',
        },
      });
      expect(request.cancelled).toBe(true);
      expect(store.saving()).toBe(false);
      expect(store.trip()?.title).toBe(trip.title);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports useful fallback messages for network failures and oversized trips', async () => {
    const list = repository.list();
    http.expectOne(url).error(new ProgressEvent('error'));
    await expect(list).rejects.toMatchObject({
      code: 'storage',
      message: expect.stringContaining("Can't reach"),
    });
    const save = repository.save(trip, 1);
    http.expectOne(url + '/' + id).flush(null, { status: 413, statusText: 'Too large' });
    await expect(save).rejects.toMatchObject({
      code: 'validation',
      message: expect.stringContaining('too large'),
    });
  });
});
