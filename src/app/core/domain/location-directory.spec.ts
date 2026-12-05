import {
  describeTimeZone,
  formatGmtOffset,
  lookupDestinationCoordinates,
  resolveTimeZoneInput,
  searchTimeZones,
} from './location-directory';

describe('location and time-zone directory', () => {
  const reference = new Date('2027-04-05T12:00:00Z');

  it('finds GMT +7 options when searching by city (Bangkok), country (Thailand), or offset', () => {
    const byCity = searchTimeZones('Bangkok', reference);
    expect(byCity[0]).toMatchObject({
      city: 'Bangkok',
      country: 'Thailand',
      timeZone: 'Asia/Bangkok',
      gmtOffset: 'GMT +7',
    });
    expect(byCity[0]?.displayLabel).toContain('GMT +7');

    const byCountry = searchTimeZones('Thailand', reference);
    expect(byCountry.some((item) => item.city === 'Bangkok' && item.gmtOffset === 'GMT +7')).toBe(
      true,
    );

    const byOffset = searchTimeZones('GMT +7', reference);
    expect(byOffset.some((item) => item.timeZone === 'Asia/Bangkok')).toBe(true);
  });

  it('resolves city, country, GMT offset, and canonical IANA strings into valid time zones', () => {
    expect(resolveTimeZoneInput('Europe/Rome', reference)).toBe('Europe/Rome');
    expect(resolveTimeZoneInput('Bangkok', reference)).toBe('Asia/Bangkok');
    expect(resolveTimeZoneInput('Sydney', reference)).toBe('Australia/Sydney');
    expect(resolveTimeZoneInput('GMT +7', reference)).toBe('Asia/Bangkok');
    expect(
      resolveTimeZoneInput('GMT +7 · Bangkok, Thailand (Asia/Bangkok)', reference),
    ).toBe('Asia/Bangkok');
    expect(resolveTimeZoneInput('NotRealPlaceXYZ123', reference)).toBeNull();
    expect(formatGmtOffset('UTC', reference).label).toBe('GMT +0');
    expect(describeTimeZone('Asia/Bangkok', reference)?.gmtOffset).toBe('GMT +7');
  });

  it('resolves destination coordinates for cities like Bangkok and Sydney', () => {
    const bangkok = lookupDestinationCoordinates('Bangkok, Thailand');
    expect(bangkok?.latitude).toBeCloseTo(13.7563, 2);
    expect(bangkok?.longitude).toBeCloseTo(100.5018, 2);

    const sydney = lookupDestinationCoordinates('Sydney');
    expect(sydney?.latitude).toBeCloseTo(-33.8688, 2);
    expect(sydney?.longitude).toBeCloseTo(151.2093, 2);

    const byFallbackZone = lookupDestinationCoordinates('Custom Neighborhood', 'Asia/Bangkok');
    expect(byFallbackZone?.latitude).toBeCloseTo(13.7563, 2);
  });
});
