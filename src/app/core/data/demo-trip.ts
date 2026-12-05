import { Trip } from '../domain/trip';
import { parseTrip } from '../domain/trip-validation';

export function createDemoTrip(): Trip {
  const draft = {
    id: 'tokyo-demo',
    title: 'Five days in Tokyo',
    destination: 'Tokyo, Japan',
    timeZone: 'Asia/Tokyo',
    currency: 'JPY',
    budgetMinor: 80000,
    days: [
      { id: 'day-1', date: '2027-04-05', title: 'Arrival & Asakusa' },
      { id: 'day-2', date: '2027-04-06', title: 'Shibuya & Harajuku' },
      { id: 'day-3', date: '2027-04-07', title: 'Art & gardens' },
      { id: 'day-4', date: '2027-04-08', title: 'Markets & museums' },
      { id: 'day-5', date: '2027-04-09', title: 'One last adventure' },
    ],
    activities: [
      {
        id: 'temple',
        dayId: 'day-1',
        title: 'Visit Senso-ji Temple',
        time: '09:00',
        category: 'sightseeing',
        costMinor: 0,
        travelMode: 'walking',
        place: {
          name: 'Senso-ji',
          address: '2-3-1 Asakusa, Taito City, Tokyo',
          coordinates: { latitude: 35.7148, longitude: 139.7967 },
        },
      },
      {
        id: 'lunch',
        dayId: 'day-1',
        title: 'Ramen in Asakusa',
        time: '12:00',
        category: 'food',
        costMinor: 1500,
        travelMode: 'walking',
        place: {
          name: 'Asakusa Hoppy Street',
          address: '2-3 Asakusa, Taito City, Tokyo',
          coordinates: { latitude: 35.7138, longitude: 139.7946 },
        },
      },
      {
        id: 'hotel',
        dayId: 'day-1',
        title: 'Hotel check-in',
        time: '15:00',
        category: 'accommodation',
        costMinor: 40000,
        notes: 'Illustrative total for 4 nights; count this cost once.',
        place: {
          name: 'Asakusa View Hotel',
          address: '3-17-1 Nishiasakusa, Taito City, Tokyo',
          coordinates: { latitude: 35.7155, longitude: 139.7912 },
        },
      },
      {
        id: 'train',
        dayId: 'day-2',
        title: 'Train to Shibuya',
        time: '09:30',
        category: 'transport',
        costMinor: 300,
        travelMode: 'transit',
        place: {
          name: 'Asakusa Station',
          coordinates: { latitude: 35.7119, longitude: 139.7983 },
        },
      },
      {
        id: 'crossing',
        dayId: 'day-2',
        title: 'Explore Shibuya Crossing',
        time: '10:30',
        category: 'sightseeing',
        costMinor: 0,
        place: {
          name: 'Shibuya Crossing',
          coordinates: { latitude: 35.6595, longitude: 139.7004 },
        },
      },
      {
        id: 'garden',
        dayId: 'day-3',
        title: 'Garden afternoon',
        time: '14:00',
        category: 'sightseeing',
        costMinor: 500,
        place: {
          name: 'Shinjuku Gyoen',
          coordinates: { latitude: 35.6852, longitude: 139.7101 },
        },
      },
      {
        id: 'market',
        dayId: 'day-4',
        title: 'Market breakfast',
        time: '08:30',
        category: 'food',
        costMinor: 2500,
        place: {
          name: 'Tsukiji Outer Market',
          coordinates: { latitude: 35.6655, longitude: 139.7707 },
        },
      },
    ],
  };
  const positions = new Map<string, number>();
  return parseTrip({
    ...draft,
    activities: draft.activities.map((activity) => {
      const position = positions.get(activity.dayId) ?? 0;
      positions.set(activity.dayId, position + 1);
      return { ...activity, position };
    }),
  });
}
