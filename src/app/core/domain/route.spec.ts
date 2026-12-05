import { createDemoTrip } from '../data/demo-trip';
import { activityId, dayId } from './primitives';
import {
  assembleDayRoute,
  buildDayLegRequests,
  decodePolyline,
  encodePolyline,
  estimateRouteLeg,
  extractDayStops,
  formatDistance,
  formatDuration,
  haversineMeters,
} from './route';
import { indexActivities } from './trip-selectors';
import { updateActivity } from './trip-commands';

describe('route domain model', () => {
  it('extracts located stops in position order and respects per-leg travelMode overrides', () => {
    let trip = createDemoTrip();
    trip = updateActivity(trip, activityId('lunch'), { travelMode: 'transit', time: '08:00' });
    const day1 = indexActivities(trip.activities).get(dayId('day-1'))!;
    const { stops, unlocatedCount } = extractDayStops(day1);
    expect(unlocatedCount).toBe(0);
    expect(stops.map((stop) => [stop.id, stop.stopNumber])).toEqual([
      ['temple', 1],
      ['lunch', 2],
      ['hotel', 3],
    ]);
    const requests = buildDayLegRequests(stops, 'driving');
    expect(requests).toHaveLength(2);
    expect(requests[0]?.mode).toBe('walking');
    expect(requests[1]?.mode).toBe('transit');
  });

  it('counts unlocated activities without breaking consecutive leg pairing', () => {
    let trip = createDemoTrip();
    trip = updateActivity(trip, activityId('lunch'), { place: null });
    const day1 = indexActivities(trip.activities).get(dayId('day-1'))!;
    const { stops, unlocatedCount } = extractDayStops(day1);
    expect(unlocatedCount).toBe(1);
    expect(stops.map((stop) => stop.id)).toEqual(['temple', 'hotel']);
    const requests = buildDayLegRequests(stops, 'walking');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.fromActivityId).toBe('temple');
    expect(requests[0]?.toActivityId).toBe('hotel');
  });

  it('estimates Haversine legs and flags impossible schedule gaps', () => {
    let trip = createDemoTrip();
    trip = updateActivity(trip, activityId('crossing'), { time: '09:32' });
    const day2 = indexActivities(trip.activities).get(dayId('day-2'))!;
    const { stops } = extractDayStops(day2);
    const requests = buildDayLegRequests(stops, 'transit');
    const legs = requests.map(estimateRouteLeg);
    const route = assembleDayRoute(dayId('day-2'), day2, legs, 'transit');
    expect(route.totalDistanceMeters).toBeGreaterThan(8000);
    expect(route.totalDurationSeconds).toBeGreaterThan(600);
    expect(route.conflicts).toHaveLength(1);
    expect(route.conflicts[0]).toMatchObject({
      fromActivityId: 'train',
      toActivityId: 'crossing',
      availableSeconds: 120,
    });
  });

  it('round-trips encoded polylines and formats distances and durations', () => {
    const sample = [
      { latitude: 35.7148, longitude: 139.7967 },
      { latitude: 35.7138, longitude: 139.7946 },
      { latitude: 35.6595, longitude: 139.7004 },
    ];
    const encoded = encodePolyline(sample);
    const decoded = decodePolyline(encoded);
    expect(decoded).toHaveLength(3);
    expect(decoded[0]?.latitude).toBeCloseTo(35.7148, 4);
    expect(decoded[2]?.longitude).toBeCloseTo(139.7004, 4);
    expect(haversineMeters(sample[0]!, sample[0]!)).toBe(0);
    expect(formatDistance(420)).toBe('420 m');
    expect(formatDistance(4250)).toBe('4.3 km');
    expect(formatDuration(1080)).toBe('18 min');
    expect(formatDuration(4500)).toBe('1 hr 15 min');
  });
});
