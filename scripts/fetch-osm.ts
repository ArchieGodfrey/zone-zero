import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { convertOsm, fetchOverpass } from '../src/map/osm.ts';
import type { MapEntry } from '../src/map/types.ts';

const MAPS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maps');

const { values } = parseArgs({
  options: {
    id: { type: 'string' },
    name: { type: 'string' },
    lat: { type: 'string' },
    lon: { type: 'string' },
    size: { type: 'string', default: '1200' },
  },
});

if (!values.id || !values.lat || !values.lon || !/^[a-z0-9-]+$/.test(values.id)) {
  console.error('usage: npm run fetch-map -- --id york --lat=53.9600 --lon=-1.0820 [--size 1200] [--name "York"]');
  process.exit(1);
}

const area = { lat: Number(values.lat), lon: Number(values.lon), size: Number(values.size) };
console.log(`fetching ${area.size}m square around ${area.lat},${area.lon}…`);
const elements = await fetchOverpass(area, {
  headers: { 'User-Agent': 'zone-zero-prototype' },
  onRetry: (round, wait) => console.log(`servers busy; retry round ${round} in ${wait / 1000}s…`),
});
const map = convertOsm(elements, area, { id: values.id, name: values.name ?? values.id });

await mkdir(MAPS_DIR, { recursive: true });
await writeFile(join(MAPS_DIR, `${map.id}.json`), JSON.stringify(map));

const indexPath = join(MAPS_DIR, 'index.json');
let index: MapEntry[] = [];
try {
  index = JSON.parse(await readFile(indexPath, 'utf8')) as MapEntry[];
} catch {
  // first map
}
index = [...index.filter((m) => m.id !== map.id), { id: map.id, name: map.name }].sort((a, b) => a.name.localeCompare(b.name));
await writeFile(indexPath, JSON.stringify(index, null, 2) + '\n');

const shelters = map.buildings.filter((b) => b.poi).length;
console.log(
  `wrote public/maps/${map.id}.json: ${map.roads.length} roads, ${map.buildings.length} buildings ` +
    `(${shelters} potential shelters), ${map.water.length + map.rivers.length} water, ${map.parks.length} parks, ` +
    `${map.pois.length} unmatched POIs`,
);
