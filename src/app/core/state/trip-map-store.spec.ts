import { TestBed } from '@angular/core/testing';
import { createDemoTrip } from '../data/demo-trip';
import {
  MapCanvasGateway,
  PlaceGateway,
  RouteGateway,
} from '../data-access/map-gateways';
import { TripRepository } from '../data-access/trip-repository';
import { activityId, dayId, tripId } from '../domain/primitives';
import { RouteLeg } from '../domain/route';
import {
  MemoryMapCanvasGateway,
  MemoryPlaceGateway,
  MemoryRouteGateway,
} from '../../testing/memory-map-gateways';
import { MemoryTripRepository } from '../../testing/memory-trip-repository';
import { TripMapStore } from './trip-map-store';
import { TRIP_SEED, TripStore } from './trip-store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

describe('TripMapStore', () => {
  let tripStore: TripStore;
  let mapStore: TripMapStore;
  let routeGateway: MemoryRouteGateway;
  let placeGateway: MemoryPlaceGateway;
  let canvasGateway: MemoryMapCanvasGateway;

  beforeEach(() => {
    routeGateway = new MemoryRouteGateway();
    placeGateway = new MemoryPlaceGateway();
    canvasGateway = new MemoryMapCanvasGateway();
    TestBed.configureTestingModule({
      providers: [
        TripStore,
        TripMapStore,
        { provide: TripRepository, useClass: MemoryTripRepository },
        { provide: RouteGateway, useValue: routeGateway },
        { provide: PlaceGateway, useValue: placeGateway },
        { provide: MapCanvasGateway, useValue: canvasGateway },
        {
          provide: TRIP_SEED,
          useValue: (id: string) => (id === 'tokyo-demo' ? createDemoTrip() : null),
        },
      ],
    });
    tripStore = TestBed.inject(TripStore);
    mapStore = TestBed.inject(TripMapStore);
  });

  it('computes numbered stops and legs for the selected day and updates the mounted canvas', async () => {
    await tripStore.load(tripId('tokyo-demo'));
    TestBed.flushEffects();
    await Promise.resolve();

    expect(mapStore.stopNumbers().get(activityId('temple'))).toBe(1);
    expect(mapStore.stopNumbers().get(activityId('lunch'))).toBe(2);
    expect(mapStore.stopNumbers().get(activityId('hotel'))).toBe(3);
    expect(mapStore.dayRoute()?.legs).toHaveLength(2);
    expect(mapStore.dayRoute()?.legs[0]?.estimated).toBe(false);

    const container = document.createElement('div');
    await mapStore.attachCanvas(container);
    expect(mapStore.canvasMode()).toBe('interactive');
    expect(canvasGateway.lastState?.stops).toHaveLength(3);

    mapStore.setPickMode(true);
    TestBed.flushEffects();
    expect(canvasGateway.lastState?.pickMode).toBe(true);
    canvasGateway.callbacks?.onPickCoordinates({ latitude: 35.7, longitude: 139.8 });
    expect(mapStore.pickedCoordinates()).toEqual({ latitude: 35.7, longitude: 139.8 });
    expect(mapStore.pickMode()).toBe(false);
  });

  it('discards stale route responses when switching days rapidly', async () => {
    await tripStore.load(tripId('tokyo-demo'));
    TestBed.flushEffects();
    await Promise.resolve();

    const slowDay2 = deferred<readonly RouteLeg[]>();
    routeGateway.customCompute = async (requests) => {
      if (requests[0]?.fromActivityId === 'train') return slowDay2.promise;
      return [];
    };

    tripStore.selectDay(dayId('day-2'));
    TestBed.flushEffects();
    expect(mapStore.routeLoading()).toBe(true);

    tripStore.selectDay(dayId('day-3'));
    TestBed.flushEffects();
    await Promise.resolve();
    expect(mapStore.dayRoute()?.dayId).toBe('day-3');
    expect(mapStore.dayRoute()?.stops).toHaveLength(1);

    slowDay2.resolve([]);
    await Promise.resolve();
    expect(mapStore.dayRoute()?.dayId).toBe('day-3');
  });

  it('searches and resolves places and falls back cleanly when map SDK is unavailable', async () => {
    placeGateway.suggestions = [
      {
        name: 'Tokyo Tower',
        address: '4-2-8 Shibakoen, Minato City',
        placeId: 'place-tower',
        coordinates: { latitude: 35.6586, longitude: 139.7454 },
      },
    ];
    await mapStore.searchPlaces('Tokyo');
    expect(mapStore.suggestions()).toHaveLength(1);
    const resolved = await mapStore.resolveSuggestion(mapStore.suggestions()[0]!);
    expect(resolved.placeId).toBe('place-tower');
    expect(mapStore.suggestions()).toHaveLength(0);

    canvasGateway.fallbackReason = 'No API key';
    await mapStore.attachCanvas(document.createElement('div'));
    expect(mapStore.canvasMode()).toBe('fallback');
    expect(mapStore.fallbackReason()).toBe('No API key');
  });

  it('starts the map at the trip destination such as Bangkok or Sydney when a trip has no mapped stops yet', async () => {
    const repository = TestBed.inject(TripRepository);
    const { createTrip } = await import('../domain/trip-creation');
    const bangkokTrip = createTrip(tripId('bangkok-trip'), {
      title: 'Weekend in Bangkok',
      destination: 'Bangkok, Thailand',
      startDate: '2027-05-01',
      endDate: '2027-05-03',
      timeZone: 'Asia/Bangkok',
      currency: 'USD',
      budgetMinor: 120000,
    });
    await repository.save(bangkokTrip, null);
    await tripStore.load(bangkokTrip.id);
    await mapStore.attachCanvas(document.createElement('div'));
    TestBed.flushEffects();

    expect(canvasGateway.lastState?.stops).toHaveLength(0);
    expect(canvasGateway.lastState?.defaultCenter?.latitude).toBeCloseTo(13.7563, 2);
    expect(canvasGateway.lastState?.defaultCenter?.longitude).toBeCloseTo(100.5018, 2);

    const sydneyTrip = createTrip(tripId('sydney-trip'), {
      title: 'Sydney harbour',
      destination: 'Sydney, Australia',
      startDate: '2027-06-01',
      endDate: '2027-06-04',
      timeZone: 'Australia/Sydney',
      currency: 'AUD',
      budgetMinor: 200000,
    });
    await repository.save(sydneyTrip, null);
    await tripStore.load(sydneyTrip.id);
    TestBed.flushEffects();

    expect(canvasGateway.lastState?.defaultCenter?.latitude).toBeCloseTo(-33.8688, 2);
    expect(canvasGateway.lastState?.defaultCenter?.longitude).toBeCloseTo(151.2093, 2);
  });
});
