/** Side of a daily outbreak's map, in metres. */
export const DAILY_SIZE_M = 1600;

/** Where the scheduled build publishes a day's map, relative to the site. */
export const dailyMapPath = (date: string) => `maps/daily/${date}.json`;

export interface City {
  name: string;
  lat: number;
  lon: number;
}

export interface DailyChallenge {
  date: string;
  city: City;
  seed: number;
}

/** Dense, well-mapped city centres. Append freely; DAILY_STEP must stay coprime with the length. */
export const CITIES: readonly City[] = [
  { name: 'London — Soho', lat: 51.5136, lon: -0.1365 },
  { name: 'York', lat: 53.96, lon: -1.082 },
  { name: 'Edinburgh — Old Town', lat: 55.9495, lon: -3.1905 },
  { name: 'Manchester', lat: 53.4808, lon: -2.2426 },
  { name: 'Bristol', lat: 51.4545, lon: -2.5879 },
  { name: 'Glasgow', lat: 55.8609, lon: -4.2514 },
  { name: 'Liverpool', lat: 53.406, lon: -2.984 },
  { name: 'Leeds', lat: 53.7965, lon: -1.5478 },
  { name: 'Bath', lat: 51.3811, lon: -2.359 },
  { name: 'Oxford', lat: 51.752, lon: -1.2577 },
  { name: 'Cambridge', lat: 52.2053, lon: 0.1218 },
  { name: 'Brighton', lat: 50.8225, lon: -0.1372 },
  { name: 'Cardiff', lat: 51.4816, lon: -3.1791 },
  { name: 'Belfast', lat: 54.5973, lon: -5.9301 },
  { name: 'Dublin', lat: 53.3478, lon: -6.2597 },
  { name: 'Paris — Le Marais', lat: 48.8575, lon: 2.358 },
  { name: 'Amsterdam', lat: 52.373, lon: 4.893 },
  { name: 'Berlin — Mitte', lat: 52.52, lon: 13.405 },
  { name: 'Prague', lat: 50.087, lon: 14.421 },
  { name: 'Vienna', lat: 48.2082, lon: 16.3738 },
  { name: 'Barcelona — Gothic Quarter', lat: 41.383, lon: 2.177 },
  { name: 'Madrid', lat: 40.4168, lon: -3.7038 },
  { name: 'Lisbon', lat: 38.711, lon: -9.139 },
  { name: 'Rome', lat: 41.8986, lon: 12.4769 },
  { name: 'Venice', lat: 45.438, lon: 12.336 },
  { name: 'Copenhagen', lat: 55.6761, lon: 12.5683 },
  { name: 'Stockholm — Gamla stan', lat: 59.325, lon: 18.071 },
  { name: 'Oslo', lat: 59.9127, lon: 10.7461 },
  { name: 'Helsinki', lat: 60.1699, lon: 24.9384 },
  { name: 'Brussels', lat: 50.8467, lon: 4.3525 },
  { name: 'Bruges', lat: 51.2093, lon: 3.2247 },
  { name: 'Munich', lat: 48.1374, lon: 11.5755 },
  { name: 'Zurich', lat: 47.3717, lon: 8.5423 },
  { name: 'Budapest', lat: 47.4979, lon: 19.0402 },
  { name: 'Kraków', lat: 50.0614, lon: 19.9366 },
  { name: 'New York — Lower Manhattan', lat: 40.713, lon: -74.006 },
  { name: 'Boston', lat: 42.3601, lon: -71.0589 },
  { name: 'San Francisco', lat: 37.788, lon: -122.4075 },
  { name: 'Chicago — The Loop', lat: 41.8837, lon: -87.6325 },
  { name: 'Toronto', lat: 43.651, lon: -79.383 },
  { name: 'Montréal', lat: 45.5019, lon: -73.5674 },
  { name: 'Seattle', lat: 47.6062, lon: -122.3321 },
  { name: 'Melbourne', lat: -37.8136, lon: 144.9631 },
  { name: 'Sydney', lat: -33.8688, lon: 151.2093 },
  { name: 'Wellington', lat: -41.2865, lon: 174.7762 },
];

const DAILY_STEP = 17;
const MS_PER_DAY = 86_400_000;

export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function dailyChallenge(date: string): DailyChallenge {
  const [y, m, d] = date.split('-').map(Number);
  const day = Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
  const index = (((day * DAILY_STEP) % CITIES.length) + CITIES.length) % CITIES.length;
  return { date, city: CITIES[index], seed: fnv1a(`zone-zero:${date}`) };
}

export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
