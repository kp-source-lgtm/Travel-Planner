import { immutable } from './primitives';
import { Coordinates } from './trip';

export interface CityDirectoryEntry {
  readonly city: string;
  readonly country: string;
  readonly timeZone: string;
  readonly coordinates: Coordinates;
  readonly aliases?: readonly string[];
}

export interface TimeZoneOption {
  readonly id: string;
  readonly timeZone: string;
  readonly gmtOffset: string;
  readonly offsetMinutes: number;
  readonly city: string;
  readonly country: string;
  readonly displayLabel: string;
}

export const CITY_DIRECTORY: readonly CityDirectoryEntry[] = immutable([
  // Asia
  {
    city: 'Bangkok',
    country: 'Thailand',
    timeZone: 'Asia/Bangkok',
    coordinates: { latitude: 13.7563, longitude: 100.5018 },
    aliases: ['krung thep', 'siam'],
  },
  {
    city: 'Chiang Mai',
    country: 'Thailand',
    timeZone: 'Asia/Bangkok',
    coordinates: { latitude: 18.7883, longitude: 98.9853 },
  },
  {
    city: 'Phuket',
    country: 'Thailand',
    timeZone: 'Asia/Bangkok',
    coordinates: { latitude: 7.8804, longitude: 98.3923 },
  },
  {
    city: 'Tokyo',
    country: 'Japan',
    timeZone: 'Asia/Tokyo',
    coordinates: { latitude: 35.6762, longitude: 139.6503 },
  },
  {
    city: 'Osaka',
    country: 'Japan',
    timeZone: 'Asia/Tokyo',
    coordinates: { latitude: 34.6937, longitude: 135.5023 },
  },
  {
    city: 'Kyoto',
    country: 'Japan',
    timeZone: 'Asia/Tokyo',
    coordinates: { latitude: 35.0116, longitude: 135.7681 },
  },
  {
    city: 'Seoul',
    country: 'South Korea',
    timeZone: 'Asia/Seoul',
    coordinates: { latitude: 37.5665, longitude: 126.978 },
    aliases: ['korea'],
  },
  {
    city: 'Singapore',
    country: 'Singapore',
    timeZone: 'Asia/Singapore',
    coordinates: { latitude: 1.3521, longitude: 103.8198 },
  },
  {
    city: 'Ho Chi Minh City',
    country: 'Vietnam',
    timeZone: 'Asia/Ho_Chi_Minh',
    coordinates: { latitude: 10.8231, longitude: 106.6297 },
    aliases: ['saigon', 'hcmc'],
  },
  {
    city: 'Hanoi',
    country: 'Vietnam',
    timeZone: 'Asia/Bangkok',
    coordinates: { latitude: 21.0278, longitude: 105.8342 },
  },
  {
    city: 'Jakarta',
    country: 'Indonesia',
    timeZone: 'Asia/Jakarta',
    coordinates: { latitude: -6.2088, longitude: 106.8456 },
  },
  {
    city: 'Bali',
    country: 'Indonesia',
    timeZone: 'Asia/Makassar',
    coordinates: { latitude: -8.4095, longitude: 115.1889 },
    aliases: ['denpasar', 'ubud'],
  },
  {
    city: 'Kuala Lumpur',
    country: 'Malaysia',
    timeZone: 'Asia/Kuala_Lumpur',
    coordinates: { latitude: 3.139, longitude: 101.6869 },
  },
  {
    city: 'Manila',
    country: 'Philippines',
    timeZone: 'Asia/Manila',
    coordinates: { latitude: 14.5995, longitude: 120.9842 },
  },
  {
    city: 'Hong Kong',
    country: 'China',
    timeZone: 'Asia/Hong_Kong',
    coordinates: { latitude: 22.3193, longitude: 114.1694 },
  },
  {
    city: 'Taipei',
    country: 'Taiwan',
    timeZone: 'Asia/Taipei',
    coordinates: { latitude: 25.033, longitude: 121.5654 },
  },
  {
    city: 'Shanghai',
    country: 'China',
    timeZone: 'Asia/Shanghai',
    coordinates: { latitude: 31.2304, longitude: 121.4737 },
  },
  {
    city: 'Beijing',
    country: 'China',
    timeZone: 'Asia/Shanghai',
    coordinates: { latitude: 39.9042, longitude: 116.4074 },
  },
  {
    city: 'Mumbai',
    country: 'India',
    timeZone: 'Asia/Kolkata',
    coordinates: { latitude: 19.076, longitude: 72.8777 },
  },
  {
    city: 'New Delhi',
    country: 'India',
    timeZone: 'Asia/Kolkata',
    coordinates: { latitude: 28.6139, longitude: 77.209 },
    aliases: ['delhi'],
  },
  {
    city: 'Kathmandu',
    country: 'Nepal',
    timeZone: 'Asia/Kathmandu',
    coordinates: { latitude: 27.7172, longitude: 85.324 },
  },
  {
    city: 'Colombo',
    country: 'Sri Lanka',
    timeZone: 'Asia/Colombo',
    coordinates: { latitude: 6.9271, longitude: 79.8612 },
  },
  {
    city: 'Dubai',
    country: 'United Arab Emirates',
    timeZone: 'Asia/Dubai',
    coordinates: { latitude: 25.2048, longitude: 55.2708 },
    aliases: ['uae', 'abu dhabi'],
  },
  {
    city: 'Doha',
    country: 'Qatar',
    timeZone: 'Asia/Qatar',
    coordinates: { latitude: 25.2854, longitude: 51.531 },
  },
  {
    city: 'Istanbul',
    country: 'Turkey',
    timeZone: 'Europe/Istanbul',
    coordinates: { latitude: 41.0082, longitude: 28.9784 },
    aliases: ['turkiye'],
  },

  // Oceania
  {
    city: 'Sydney',
    country: 'Australia',
    timeZone: 'Australia/Sydney',
    coordinates: { latitude: -33.8688, longitude: 151.2093 },
  },
  {
    city: 'Melbourne',
    country: 'Australia',
    timeZone: 'Australia/Melbourne',
    coordinates: { latitude: -37.8136, longitude: 144.9631 },
  },
  {
    city: 'Brisbane',
    country: 'Australia',
    timeZone: 'Australia/Brisbane',
    coordinates: { latitude: -27.4705, longitude: 153.026 },
  },
  {
    city: 'Adelaide',
    country: 'Australia',
    timeZone: 'Australia/Adelaide',
    coordinates: { latitude: -34.9285, longitude: 138.6007 },
  },
  {
    city: 'Perth',
    country: 'Australia',
    timeZone: 'Australia/Perth',
    coordinates: { latitude: -31.9505, longitude: 115.8605 },
  },
  {
    city: 'Auckland',
    country: 'New Zealand',
    timeZone: 'Pacific/Auckland',
    coordinates: { latitude: -36.8485, longitude: 174.7633 },
    aliases: ['nz', 'queenstown', 'wellington'],
  },
  {
    city: 'Fiji',
    country: 'Fiji',
    timeZone: 'Pacific/Fiji',
    coordinates: { latitude: -17.7134, longitude: 178.065 },
  },

  // Europe
  {
    city: 'London',
    country: 'United Kingdom',
    timeZone: 'Europe/London',
    coordinates: { latitude: 51.5072, longitude: -0.1276 },
    aliases: ['uk', 'britain', 'england', 'edinburgh', 'scotland'],
  },
  {
    city: 'Dublin',
    country: 'Ireland',
    timeZone: 'Europe/Dublin',
    coordinates: { latitude: 53.3498, longitude: -6.2603 },
  },
  {
    city: 'Paris',
    country: 'France',
    timeZone: 'Europe/Paris',
    coordinates: { latitude: 48.8566, longitude: 2.3522 },
    aliases: ['nice', 'lyon'],
  },
  {
    city: 'Rome',
    country: 'Italy',
    timeZone: 'Europe/Rome',
    coordinates: { latitude: 41.9028, longitude: 12.4964 },
    aliases: ['milan', 'florence', 'venice', 'naples'],
  },
  {
    city: 'Madrid',
    country: 'Spain',
    timeZone: 'Europe/Madrid',
    coordinates: { latitude: 40.4168, longitude: -3.7038 },
    aliases: ['barcelona', 'seville'],
  },
  {
    city: 'Lisbon',
    country: 'Portugal',
    timeZone: 'Europe/Lisbon',
    coordinates: { latitude: 38.7223, longitude: -9.1393 },
    aliases: ['porto'],
  },
  {
    city: 'Amsterdam',
    country: 'Netherlands',
    timeZone: 'Europe/Amsterdam',
    coordinates: { latitude: 52.3676, longitude: 4.9041 },
    aliases: ['holland'],
  },
  {
    city: 'Berlin',
    country: 'Germany',
    timeZone: 'Europe/Berlin',
    coordinates: { latitude: 52.52, longitude: 13.405 },
    aliases: ['munich', 'frankfurt', 'hamburg'],
  },
  {
    city: 'Zurich',
    country: 'Switzerland',
    timeZone: 'Europe/Zurich',
    coordinates: { latitude: 47.3769, longitude: 8.5417 },
    aliases: ['geneva', 'interlaken'],
  },
  {
    city: 'Vienna',
    country: 'Austria',
    timeZone: 'Europe/Vienna',
    coordinates: { latitude: 48.2082, longitude: 16.3738 },
  },
  {
    city: 'Prague',
    country: 'Czechia',
    timeZone: 'Europe/Prague',
    coordinates: { latitude: 50.0755, longitude: 14.4378 },
    aliases: ['czech republic'],
  },
  {
    city: 'Budapest',
    country: 'Hungary',
    timeZone: 'Europe/Budapest',
    coordinates: { latitude: 47.4979, longitude: 19.0402 },
  },
  {
    city: 'Warsaw',
    country: 'Poland',
    timeZone: 'Europe/Warsaw',
    coordinates: { latitude: 52.2297, longitude: 21.0122 },
  },
  {
    city: 'Athens',
    country: 'Greece',
    timeZone: 'Europe/Athens',
    coordinates: { latitude: 37.9838, longitude: 23.7275 },
    aliases: ['santorini'],
  },
  {
    city: 'Stockholm',
    country: 'Sweden',
    timeZone: 'Europe/Stockholm',
    coordinates: { latitude: 59.3293, longitude: 18.0686 },
  },
  {
    city: 'Oslo',
    country: 'Norway',
    timeZone: 'Europe/Oslo',
    coordinates: { latitude: 59.9139, longitude: 10.7522 },
  },
  {
    city: 'Copenhagen',
    country: 'Denmark',
    timeZone: 'Europe/Copenhagen',
    coordinates: { latitude: 55.6761, longitude: 12.5683 },
  },
  {
    city: 'Reykjavik',
    country: 'Iceland',
    timeZone: 'Atlantic/Reykjavik',
    coordinates: { latitude: 64.1466, longitude: -21.9426 },
  },

  // Africa & Middle East
  {
    city: 'Cairo',
    country: 'Egypt',
    timeZone: 'Africa/Cairo',
    coordinates: { latitude: 30.0444, longitude: 31.2357 },
  },
  {
    city: 'Marrakech',
    country: 'Morocco',
    timeZone: 'Africa/Casablanca',
    coordinates: { latitude: 31.6295, longitude: -7.9811 },
    aliases: ['casablanca'],
  },
  {
    city: 'Nairobi',
    country: 'Kenya',
    timeZone: 'Africa/Nairobi',
    coordinates: { latitude: -1.2921, longitude: 36.8219 },
  },
  {
    city: 'Cape Town',
    country: 'South Africa',
    timeZone: 'Africa/Johannesburg',
    coordinates: { latitude: -33.9249, longitude: 18.4241 },
    aliases: ['johannesburg'],
  },

  // Americas
  {
    city: 'New York',
    country: 'United States',
    timeZone: 'America/New_York',
    coordinates: { latitude: 40.7128, longitude: -74.006 },
    aliases: ['usa', 'nyc', 'boston', 'miami', 'washington dc'],
  },
  {
    city: 'Chicago',
    country: 'United States',
    timeZone: 'America/Chicago',
    coordinates: { latitude: 41.8781, longitude: -87.6298 },
    aliases: ['austin', 'dallas'],
  },
  {
    city: 'Denver',
    country: 'United States',
    timeZone: 'America/Denver',
    coordinates: { latitude: 39.7392, longitude: -104.9903 },
  },
  {
    city: 'Los Angeles',
    country: 'United States',
    timeZone: 'America/Los_Angeles',
    coordinates: { latitude: 34.0522, longitude: -118.2437 },
    aliases: ['san francisco', 'seattle', 'las vegas'],
  },
  {
    city: 'Honolulu',
    country: 'United States',
    timeZone: 'Pacific/Honolulu',
    coordinates: { latitude: 21.3069, longitude: -157.8583 },
    aliases: ['hawaii'],
  },
  {
    city: 'Toronto',
    country: 'Canada',
    timeZone: 'America/Toronto',
    coordinates: { latitude: 43.6532, longitude: -79.3832 },
    aliases: ['montreal', 'ottawa'],
  },
  {
    city: 'Vancouver',
    country: 'Canada',
    timeZone: 'America/Vancouver',
    coordinates: { latitude: 49.2827, longitude: -123.1207 },
  },
  {
    city: 'Mexico City',
    country: 'Mexico',
    timeZone: 'America/Mexico_City',
    coordinates: { latitude: 19.4326, longitude: -99.1332 },
  },
  {
    city: 'Cancun',
    country: 'Mexico',
    timeZone: 'America/Cancun',
    coordinates: { latitude: 21.1619, longitude: -86.8515 },
  },
  {
    city: 'Lima',
    country: 'Peru',
    timeZone: 'America/Lima',
    coordinates: { latitude: -12.0464, longitude: -77.0428 },
    aliases: ['cusco'],
  },
  {
    city: 'Bogota',
    country: 'Colombia',
    timeZone: 'America/Bogota',
    coordinates: { latitude: 4.711, longitude: -74.0721 },
  },
  {
    city: 'Sao Paulo',
    country: 'Brazil',
    timeZone: 'America/Sao_Paulo',
    coordinates: { latitude: -23.5558, longitude: -46.6396 },
    aliases: ['rio de janeiro'],
  },
  {
    city: 'Buenos Aires',
    country: 'Argentina',
    timeZone: 'America/Argentina/Buenos_Aires',
    coordinates: { latitude: -34.6037, longitude: -58.3816 },
  },
  {
    city: 'UTC',
    country: 'Universal',
    timeZone: 'UTC',
    coordinates: { latitude: 51.4769, longitude: 0 },
    aliases: ['gmt', 'coordinated universal time'],
  },
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_/,-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatGmtOffset(
  zone: string,
  referenceDate: Date = new Date(),
): { readonly label: string; readonly minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'shortOffset',
    }).formatToParts(referenceDate);
    const raw = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
    if (raw === 'GMT' || raw === 'GMT+0' || raw === 'GMT-0') {
      return { label: 'GMT +0', minutes: 0 };
    }
    const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(raw);
    if (!match) return { label: raw, minutes: 0 };
    const sign = match[1] === '-' ? -1 : 1;
    const hours = Number(match[2]);
    const mins = match[3] ? Number(match[3]) : 0;
    const suffix = match[3] ? `${hours}:${match[3]}` : `${hours}`;
    return {
      label: `GMT ${sign < 0 ? '-' : '+'}${suffix}`,
      minutes: sign * (hours * 60 + mins),
    };
  } catch {
    return { label: 'GMT +0', minutes: 0 };
  }
}

function buildAllOptions(referenceDate: Date): readonly TimeZoneOption[] {
  const options: TimeZoneOption[] = [];
  const coveredZones = new Set<string>();

  for (const entry of CITY_DIRECTORY) {
    coveredZones.add(entry.timeZone);
    const offset = formatGmtOffset(entry.timeZone, referenceDate);
    const placeText =
      entry.city === 'UTC'
        ? 'UTC'
        : entry.city === entry.country
          ? entry.city
          : `${entry.city}, ${entry.country}`;
    options.push(
      immutable({
        id: `${entry.city}:${entry.timeZone}`,
        timeZone: entry.timeZone,
        gmtOffset: offset.label,
        offsetMinutes: offset.minutes,
        city: entry.city,
        country: entry.country,
        displayLabel: `${offset.label} · ${placeText} (${entry.timeZone})`,
      }),
    );
  }

  const supported =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  for (const zone of supported) {
    if (coveredZones.has(zone)) continue;
    const segments = zone.split('/');
    const city = (segments.at(-1) ?? zone).replace(/_/g, ' ');
    const region = (segments[0] ?? '').replace(/_/g, ' ');
    const offset = formatGmtOffset(zone, referenceDate);
    options.push(
      immutable({
        id: `iana:${zone}`,
        timeZone: zone,
        gmtOffset: offset.label,
        offsetMinutes: offset.minutes,
        city,
        country: region,
        displayLabel: `${offset.label} · ${city} (${zone})`,
      }),
    );
  }

  return options;
}

export function describeTimeZone(
  zone: string,
  referenceDate: Date = new Date(),
): TimeZoneOption | null {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
  } catch {
    return null;
  }
  const match = CITY_DIRECTORY.find((entry) => entry.timeZone === zone);
  const offset = formatGmtOffset(zone, referenceDate);
  if (match) {
    const placeText =
      match.city === 'UTC'
        ? 'UTC'
        : match.city === match.country
          ? match.city
          : `${match.city}, ${match.country}`;
    return immutable({
      id: `${match.city}:${zone}`,
      timeZone: zone,
      gmtOffset: offset.label,
      offsetMinutes: offset.minutes,
      city: match.city,
      country: match.country,
      displayLabel: `${offset.label} · ${placeText} (${zone})`,
    });
  }
  const city = (zone.split('/').at(-1) ?? zone).replace(/_/g, ' ');
  const region = (zone.split('/')[0] ?? '').replace(/_/g, ' ');
  return immutable({
    id: `iana:${zone}`,
    timeZone: zone,
    gmtOffset: offset.label,
    offsetMinutes: offset.minutes,
    city,
    country: region,
    displayLabel: `${offset.label} · ${city} (${zone})`,
  });
}

export function searchTimeZones(
  query: string,
  referenceDate: Date = new Date(),
  limit = 8,
): readonly TimeZoneOption[] {
  const all = buildAllOptions(referenceDate);
  const needle = normalizeText(query);
  if (!needle) {
    return immutable(all.slice(0, limit));
  }

  const compactNeedle = needle.replace(/\s+/g, '');
  const aliasById = new Map<string, string>(
    CITY_DIRECTORY.map((entry) => [
      `${entry.city}:${entry.timeZone}`,
      normalizeText(
        [entry.city, entry.country, entry.timeZone, ...(entry.aliases ?? [])].join(' '),
      ),
    ]),
  );

  const scored: { readonly option: TimeZoneOption; readonly score: number }[] = [];
  for (const option of all) {
    const cityNorm = normalizeText(option.city);
    const countryNorm = normalizeText(option.country);
    const zoneNorm = normalizeText(option.timeZone);
    const offsetNorm = option.gmtOffset.toLowerCase();
    const offsetCompact = offsetNorm.replace(/\s+/g, '');
    const haystack = aliasById.get(option.id) ?? `${cityNorm} ${countryNorm} ${zoneNorm}`;

    let score = 0;
    if (cityNorm === needle || option.timeZone.toLowerCase() === query.trim().toLowerCase()) {
      score = 100;
    } else if (countryNorm === needle) {
      score = 92;
    } else if (offsetCompact === compactNeedle || offsetCompact === 'gmt' + compactNeedle) {
      score = 90;
    } else if (cityNorm.startsWith(needle)) {
      score = 85;
    } else if (countryNorm.startsWith(needle)) {
      score = 80;
    } else if (zoneNorm.includes(needle)) {
      score = 72;
    } else if (haystack.includes(needle) || offsetCompact.includes(compactNeedle)) {
      score = 65;
    }

    if (score > 0) {
      scored.push({ option, score });
    }
  }

  scored.sort(
    (left, right) => right.score - left.score || left.option.city.localeCompare(right.option.city),
  );
  return immutable(scored.slice(0, limit).map((item) => item.option));
}

export function resolveTimeZoneInput(raw: string, referenceDate: Date = new Date()): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Already a valid IANA time zone identifier (e.g. "Europe/Rome", "Asia/Bangkok", "UTC").
  try {
    new Intl.DateTimeFormat('en', { timeZone: trimmed });
    return trimmed;
  } catch {
    // Continue to city/country/GMT-offset resolution.
  }

  // 2. Formatted label ending in "(Area/Location)".
  const parenMatch = /\(([A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*)\)\s*$/.exec(trimmed);
  if (parenMatch?.[1]) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: parenMatch[1] });
      return parenMatch[1];
    } catch {
      // Ignore malformed parenthetical text.
    }
  }

  // 3. Exact or strong match by city, country, alias, or GMT offset (e.g. "Bangkok", "Thailand", "GMT +7").
  const matches = searchTimeZones(trimmed, referenceDate, 1);
  return matches[0]?.timeZone ?? null;
}

export function lookupDestinationCoordinates(
  destination: string,
  fallbackTimeZone?: string,
): Coordinates | null {
  const needle = normalizeText(destination);
  if (needle) {
    // 1. Exact city match or city word contained inside destination (e.g. "Bangkok, Thailand", "Sydney trip").
    for (const entry of CITY_DIRECTORY) {
      const cityNorm = normalizeText(entry.city);
      if (
        needle === cityNorm ||
        needle.startsWith(cityNorm + ' ') ||
        needle.endsWith(' ' + cityNorm) ||
        needle.includes(' ' + cityNorm + ' ')
      ) {
        return entry.coordinates;
      }
    }
    // 2. Alias match (e.g. "Saigon", "Kyoto", "NYC").
    for (const entry of CITY_DIRECTORY) {
      for (const alias of entry.aliases ?? []) {
        const aliasNorm = normalizeText(alias);
        if (
          needle === aliasNorm ||
          needle.startsWith(aliasNorm + ' ') ||
          needle.endsWith(' ' + aliasNorm)
        ) {
          return entry.coordinates;
        }
      }
    }
    // 3. Country match (e.g. "Thailand" -> Bangkok, "Australia" -> Sydney).
    for (const entry of CITY_DIRECTORY) {
      const countryNorm = normalizeText(entry.country);
      if (needle === countryNorm || needle.endsWith(' ' + countryNorm)) {
        return entry.coordinates;
      }
    }
  }

  if (fallbackTimeZone) {
    const byZone = CITY_DIRECTORY.find((entry) => entry.timeZone === fallbackTimeZone);
    if (byZone) return byZone.coordinates;
  }

  return null;
}
