import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Sim } from '../src/game/sim.ts';
import { lostShare } from '../src/game/features/campaign/queries.ts';
import { cityPeople } from '../src/game/features/city/queries.ts';
import { buildGrid } from '../src/map/grid.ts';
import type { MapData } from '../src/map/types.ts';

/**
 * Plays a run headlessly and prints how it goes minute by minute, for balancing. With --respond a
 * simple scripted player opens labs, tests and quarantines districts with reported cases, sends
 * response teams and funds the cure; without it nobody acts at all.
 */
const { values } = parseArgs({
  options: {
    map: { type: 'string', default: 'york' },
    seed: { type: 'string', default: '4' },
    minutes: { type: 'string', default: '40' },
    respond: { type: 'boolean', default: false },
  },
});

const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maps', `${values.map}.json`);
const map = JSON.parse(await readFile(path, 'utf8')) as MapData;
const sim = new Sim(map, buildGrid(map), Number(values.seed));
const w = sim.world;
sim.apply({ kind: 'begin' });
console.log(`${map.name}: ${w.city.districts.length} districts, ${w.city.startPopulation} people, ${w.city.shelters.filter((s) => s.kind === 'hospital').length} hospitals`);

const TICKS_PER_10S = 200;
for (let minute = 1; minute <= Number(values.minutes) && w.status === 'running'; minute++) {
  for (let k = 0; k < 6; k++) {
    sim.runUntil(w.ticks + TICKS_PER_10S);
    if (values.respond) respond();
  }
  const p = cityPeople(w);
  const turned = w.infection.byDistrict.reduce((n, s) => n + s.turned, 0);
  console.log(
    `${String(minute).padStart(2)}m  infected ${p.infected}  turned ${turned}  zombies ${w.zombies.list.length}  lost ${Math.round(lostShare(w) * 100)}%  cure ${Math.round(w.cure.research * 100)}%  authority ${Math.round(w.measures.authority)}  ${w.status}`,
  );
}
if (w.campaign.outcome) console.log(`${w.campaign.outcome} ${w.campaign.saved} saved.`);

function respond(): void {
  for (const h of w.city.shelters) if (h.kind === 'hospital' && !w.cure.labs.includes(h.id)) sim.apply({ kind: 'open-lab', shelter: h.id });
  for (const d of w.city.districts) {
    const s = w.infection.byDistrict[d.id];
    const m = w.measures.byDistrict[d.id];
    if (s.turned + s.found === 0) continue;
    if (!m.testing) sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    if (!m.quarantine) sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    if (s.turned > 3 && w.squads.list.filter((q) => q.hunt === d.id).length < 2) sim.apply({ kind: 'team', district: d.id, team: 'car' });
  }
  if (w.measures.authority > 200) sim.apply({ kind: 'fund' });
}
