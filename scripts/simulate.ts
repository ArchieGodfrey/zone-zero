import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Sim } from '../src/game/sim.ts';
import { lostShare } from '../src/game/features/campaign/queries.ts';
import { cityPeople } from '../src/game/features/city/queries.ts';
import { isClear, reported } from '../src/game/features/infection/queries.ts';
import { linesInto } from '../src/game/features/transport/queries.ts';
import { buildGrid } from '../src/map/grid.ts';
import type { MapData } from '../src/map/types.ts';

/**
 * Plays a run headlessly and prints how it goes minute by minute, for balancing. With --respond a
 * simple scripted player plays the way the game teaches: quarantine and test districts with cases,
 * lift the quarantine once testing is clean, test where people come in from outside, send
 * scientists to sick homes, open labs and send response teams; without it nobody acts at all.
 */
const { values } = parseArgs({
  options: {
    map: { type: 'string', default: 'york' },
    seed: { type: 'string', default: '4' },
    minutes: { type: 'string', default: '40' },
    respond: { type: 'boolean', default: false },
    /** Seconds between the scripted player's turns, to play it slower like a person would. */
    every: { type: 'string', default: '10' },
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
    if (values.respond && (minute * 6 + k) % Math.max(1, Math.round(Number(values.every) / 10)) === 0) respond();
  }
  const p = cityPeople(w);
  const turned = w.infection.byDistrict.reduce((n, s) => n + s.turned, 0);
  const sealed = w.measures.byDistrict.filter((m) => m.quarantine).length;
  const t = w.transport;
  console.log(
    `${String(minute).padStart(2)}m  infected ${p.infected}  sick ${p.sick}  turned ${turned}  zombies ${w.zombies.list.length}  lost ${Math.round(lostShare(w) * 100)}%  cure ${Math.round(w.cure.research * 100)}%  authority ${Math.round(w.measures.authority)}  quarantined ${sealed}  in ${t.arrivals}/${t.imported}  breakouts ${t.breakouts}  samples ${w.scientists.delivered}  ${w.status}`,
  );
}
if (w.campaign.outcome) console.log(`${w.campaign.outcome} ${w.campaign.saved} saved.`);

function respond(): void {
  if (w.cure.labs.length === 0) {
    const lab = w.city.shelters.find((h) => h.kind === 'hospital' && !h.overrun);
    if (lab) sim.apply({ kind: 'open-lab', shelter: lab.id });
  }
  for (const d of w.city.districts) {
    const s = w.infection.byDistrict[d.id];
    const m = w.measures.byDistrict[d.id];
    const r = reported(w, d);
    if (m.quarantine && isClear(w, d)) {
      sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: false });
      continue;
    }
    if (t() && linesInto(w, d).length > 0 && !m.testing) sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    if (r.sick + s.turned === 0 && (r.share ?? 0) === 0) continue;
    if (!m.testing) sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    if (!m.quarantine && r.sick + (r.share ?? 0) * 100 > 0 && s.turned + r.sick > 0) sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    if (s.turned > 3 && w.squads.list.filter((q) => q.hunt === d.id).length < 2) sim.apply({ kind: 'team', district: d.id, team: 'car' });
  }
  for (const h of w.city.homes) {
    if (w.scientists.list.length >= 2) break;
    if (h.ill.length > 0 && !h.breached && !w.scientists.list.some((x) => x.home === h.id)) sim.apply({ kind: 'scientist', home: h.id });
  }
  if (w.measures.authority > 200) sim.apply({ kind: 'fund' });
}

function t(): boolean {
  return w.transport.arrivals > 0;
}
