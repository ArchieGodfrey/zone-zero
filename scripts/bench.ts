import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Feature } from '../src/game/core/feature.ts';
import { Sim, TICK } from '../src/game/sim.ts';
import { city } from '../src/game/features/city/feature.ts';
import { noise } from '../src/game/features/noise/feature.ts';
import { zombies } from '../src/game/features/zombies/feature.ts';
import { virus } from '../src/game/features/virus/feature.ts';
import { cure } from '../src/game/features/cure/feature.ts';
import { infection } from '../src/game/features/infection/feature.ts';
import { measures } from '../src/game/features/measures/feature.ts';
import { squads } from '../src/game/features/squads/feature.ts';
import { scientists } from '../src/game/features/scientists/feature.ts';
import { transport } from '../src/game/features/transport/feature.ts';
import { testing } from '../src/game/features/testing/feature.ts';
import { campaign } from '../src/game/features/campaign/feature.ts';
import { wards } from '../src/game/features/wards/feature.ts';
import { buildGrid } from '../src/map/grid.ts';
import type { MapData } from '../src/map/types.ts';

/**
 * Times the simulation headlessly: milliseconds of work per second of game time, the worst tick,
 * and where the time goes by feature, with nobody acting so the outbreak grows as it would.
 */
const { values } = parseArgs({
  options: {
    maps: { type: 'string', default: 'york,edinburgh,soho' },
    seed: { type: 'string', default: '4' },
    minutes: { type: 'string', default: '6' },
  },
});

const FEATURES: Feature[] = [city, noise, zombies, virus, cure, infection, measures, squads, wards, scientists, transport, testing, campaign];
const spent = new Map<string, number>();
const worstBy = new Map<string, { ms: number; at: number }>();
for (const f of FEATURES) {
  const tick = f.tick;
  if (!tick) continue;
  f.tick = (w, dt) => {
    const s = performance.now();
    tick(w, dt);
    const d = performance.now() - s;
    spent.set(f.name, (spent.get(f.name) ?? 0) + d);
    if (d > (worstBy.get(f.name)?.ms ?? 0)) worstBy.set(f.name, { ms: d, at: w.t });
  };
}

for (const name of values.maps.split(',')) {
  const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maps', `${name}.json`);
  const map = JSON.parse(await readFile(path, 'utf8')) as MapData;
  const built = performance.now();
  const sim = new Sim(map, buildGrid(map), Number(values.seed));
  const setup = performance.now() - built;
  const w = sim.world;
  sim.apply({ kind: 'begin' });
  spent.clear();
  worstBy.clear();
  let total = 0;
  let worst = 0;
  let peakWalkers = 0;
  let peakCars = 0;
  const end = Number(values.minutes) * 60;
  while (w.t < end && w.status === 'running') {
    const s = performance.now();
    sim.step(TICK);
    const d = performance.now() - s;
    total += d;
    worst = Math.max(worst, d);
    peakWalkers = Math.max(peakWalkers, w.transport.walkers.length);
    peakCars = Math.max(peakCars, w.transport.vehicles.filter((v) => v.kind === 'car').length);
  }
  const perSecond = total / w.t;
  const parts = [...spent.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / w.t).toFixed(2)}`).join(', ');
  console.log(
    `${map.name}: setup ${setup.toFixed(0)} ms; ${perSecond.toFixed(2)} ms per game second (${((perSecond / 1000) * 100).toFixed(1)}% of a core), worst tick ${worst.toFixed(1)} ms; peak ${peakWalkers} on foot, ${peakCars} cars, ${w.zombies.list.length} zombies at the end`,
  );
  console.log(`  by feature (ms per game second): ${parts}`);
  const spikes = [...worstBy.entries()].filter(([, v]) => v.ms > 4).sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => `${k} ${v.ms.toFixed(1)} ms at ${v.at.toFixed(0)} s`);
  if (spikes.length) console.log(`  worst ticks: ${spikes.join(', ')}`);
}
