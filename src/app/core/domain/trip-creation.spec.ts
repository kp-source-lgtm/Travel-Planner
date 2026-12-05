import { createTrip, itineraryDates } from './trip-creation';
import { tripId } from './primitives';

describe('custom trip creation', () => {
  const input = {
    title: ' Rome holiday ',
    destination: 'Rome, Italy',
    startDate: '2028-02-28',
    endDate: '2028-03-01',
    timeZone: 'Europe/Rome',
    currency: 'EUR' as const,
    budgetMinor: 150000,
  };
  it('creates inclusive dates across leap days with no demo activities', () => {
    const trip = createTrip(tripId('custom'), input);
    expect(trip.title).toBe('Rome holiday');
    expect(trip.days.map((day) => day.date)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
    expect(new Set(trip.days.map((day) => day.id)).size).toBe(3);
    expect(trip.activities).toHaveLength(0);
    expect(trip.currency).toBe('EUR');
    expect(trip.budgetMinor).toBe(150000);
    expect(Object.isFrozen(trip.days)).toBe(true);
  });
  it('supports single-day trips and enumerates dates without daylight-saving shifts', () => {
    expect(itineraryDates('2027-03-14', '2027-03-14')).toEqual(['2027-03-14']);
    expect(itineraryDates('2027-03-13', '2027-03-15')).toEqual([
      '2027-03-13',
      '2027-03-14',
      '2027-03-15',
    ]);
  });
  it('rejects reversed, impossible, oversized or invalid trip inputs', () => {
    expect(() => itineraryDates('2027-02-29', '2027-03-01')).toThrow();
    expect(() => itineraryDates('2027-03-02', '2027-03-01')).toThrow();
    expect(() => itineraryDates('2027-01-01', '2050-01-01')).toThrow();
    expect(() => createTrip(tripId('custom'), { ...input, title: ' ' })).toThrow();
    expect(() => createTrip(tripId('custom'), { ...input, timeZone: 'No/SuchZone' })).toThrow();
    expect(() => createTrip(tripId('custom'), { ...input, budgetMinor: -1 })).toThrow();
  });
});
