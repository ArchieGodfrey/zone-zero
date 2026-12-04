import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAILY_SIZE_M, dailyChallenge } from '../src/map/daily.ts';
import { convertOsm, fetchOverpass } from '../src/map/osm.ts';

/**
 * Pre-builds the daily outbreak maps a deployed site needs: the past week (for "Previous days"),
 * today and tomorrow (players a time zone ahead are already on it). Maps already on disk are kept,
 * older ones removed. A day that fails to download is skipped: the game fetches it live instead.
 * In CI this runs over a checkout of the daily-maps branch (see .github/workflows/dailies.yml).
 */
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maps', 'daily');
const PAST_DAYS = 8;
const FUTURE_DAYS = 1;
const MS_PER_DAY = 86_400_000;

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const today = Date.now();
const dates: string[] = [];
for (let k = -PAST_DAYS; k <= FUTURE_DAYS; k++) dates.push(iso(today + k * MS_PER_DAY));

await mkdir(DIR, { recursive: true });
const exists = (p: string) => stat(p).then(() => true, () => false);

let failed = 0;
for (const date of dates) {
  const path = join(DIR, `${date}.json`);
  if (await exists(path)) {
    console.log(`${date}: already built`);
    continue;
  }
  const { city } = dailyChallenge(date);
  const area = { lat: city.lat, lon: city.lon, size: DAILY_SIZE_M };
  try {
    const elements = await fetchOverpass(area, {
      headers: { 'User-Agent': 'zone-zero-daily-build' },
      onRetry: (round, wait) => console.log(`${date}: servers busy; retry round ${round} in ${wait / 1000}s…`),
    });
    const map = convertOsm(elements, area, { id: `daily-${date}`, name: city.name });
    await writeFile(path, JSON.stringify(map));
    console.log(`${date}: ${city.name}, ${map.buildings.length} buildings`);
  } catch (err) {
    failed++;
    console.warn(`${date}: ${city.name} failed (${err instanceof Error ? err.message : String(err)}); players will download it live`);
  }
}

const keep = new Set(dates.map((d) => `${d}.json`));
for (const file of await readdir(DIR)) {
  if (file.endsWith('.json') && !keep.has(file)) await rm(join(DIR, file));
}
console.log(`daily maps ready${failed ? ` (${failed} failed)` : ''}`);
