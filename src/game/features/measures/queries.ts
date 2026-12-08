import type { World } from '../../core/world.ts';
import { peopleIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { MEASURES } from './config.ts';
import { knownCases } from '../transport/queries.ts';
import type { MeasureId } from './types.ts';

export const measuresOf = (w: World, d: District) => w.measures.byDistrict[d.id];
export const trustOf = (w: World, d: District) => w.measures.byDistrict[d.id].trust;

/** How much contact there is inside a district, against normal life: a curfew cuts it, as far as people keep to it. */
export function contactFactor(w: World, d: District): number {
  const m = w.measures.byDistrict[d.id];
  return m.curfew || m.quarantine ? 1 - MEASURES.curfewCut * m.trust : 1;
}

/** Testing runs here: ordered on its own, or as part of a quarantine. */
export function isTesting(w: World, id: number): boolean {
  const m = w.measures.byDistrict[id];
  return m.testing || m.quarantine;
}

/** Testing and curfew are part of a quarantine: while one runs, they cannot be ordered on their own. */
export const coveredByQuarantine = (w: World, d: District, id: MeasureId): boolean => id !== 'quarantine' && w.measures.byDistrict[d.id].quarantine;

/** A quarantine holds while people trust it; below the unrest line, they slip through. */
export function isSealed(w: World, d: District): boolean {
  const m = w.measures.byDistrict[d.id];
  return m.quarantine && m.sealedAt !== null && m.trust >= MEASURES.unrestBelow;
}

/** A quarantine is ordered but people are still on their way home: the border is not yet closed. */
export function isQuarantining(w: World, d: District): boolean {
  const m = w.measures.byDistrict[d.id];
  return m.quarantine && m.sealedAt === null;
}

export function averageTrust(w: World): number {
  const all = w.measures.byDistrict;
  return all.length ? all.reduce((n, m) => n + m.trust, 0) / all.length : 1;
}

const NDX = [1, -1, 0, 0];
const NDY = [0, 0, 1, -1];

/** The district's open perimeter: cells you could walk out of it from, or into it, on foot. */
export function barricadeCells(w: World, d: District): number[] {
  const { grid } = w;
  const of = w.city.districtOf;
  const out: number[] = [];
  for (let i = 0; i < of.length; i++) {
    if (of[i] !== d.id || grid.blocked[i] !== 0) continue;
    const x = i % grid.w;
    const y = Math.floor(i / grid.w);
    for (let k = 0; k < 4; k++) {
      const nx = x + NDX[k];
      const ny = y + NDY[k];
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const j = ny * grid.w + nx;
      if (of[j] !== d.id && grid.blocked[j] === 0) {
        out.push(i);
        break;
      }
    }
  }
  return out;
}

/** No one crosses its border, living or dead: a quarantine that holds, or barricades. */
export function isCutOff(w: World, d: District): boolean {
  return isSealed(w, d) || w.measures.byDistrict[d.id].fortifiedAt !== null;
}

const perimeters = new WeakMap<World, Map<number, number[]>>();

/** The district's open perimeter, worked out once: the map's cells do not move. */
export function perimeterOf(w: World, d: District): number[] {
  let byWorld = perimeters.get(w);
  if (!byWorld) perimeters.set(w, (byWorld = new Map()));
  let cells = byWorld.get(d.id);
  if (!cells) byWorld.set(d.id, (cells = barricadeCells(w, d)));
  return cells;
}

/** Everyone a fortify would shut in: people at home or in shelters, and anyone out on foot here. */
export function trappedIn(w: World, d: District): number {
  const p = peopleIn(w, d);
  return p.healthy + p.infected + p.sick + w.transport.walkers.filter((c) => !c.dead && c.district === d.id).length;
}

/** The trust a fortify would cost, here and in every other district, for the people it shuts in. */
export function fortifyTrust(w: World, d: District): { trapped: number; here: number; elsewhere: number } {
  const trapped = trappedIn(w, d);
  const spec = MEASURES.fortifyTrust;
  const here = trapped === 0 ? 0 : Math.min(spec.max, MEASURES.actions.fortify.trust + trapped * spec.perTrapped);
  return { trapped, here, elsewhere: here * spec.elsewhere };
}

/** What barricading the district would cost: only the cells not already barricaded. */
export function barricadeCost(w: World, d: District): { cells: number; cost: number } {
  const cells = barricadeCells(w, d).filter((i) => w.grid.barricade[i] === 0).length;
  return { cells, cost: Math.ceil(cells * MEASURES.actions.fortify.perCell) };
}

/** Healthy people, and the hidden infection where no testing sorts it out, still waiting to go. */
export function evacueesLeft(w: World, d: District): number {
  const tested = isTesting(w, d.id);
  let left = 0;
  for (const h of w.city.homes) {
    if (h.district !== d.id || h.breached) continue;
    left += h.residents + (tested ? 0 : h.infected);
  }
  return left;
}

/**
 * What a district earns a second: its share of the city's people, times how far they trust you,
 * less what its measures and a closed station cut. Panicking, or barricaded, it earns nothing.
 */
export function districtIncome(w: World, d: District, flip?: MeasureId): number {
  const m = w.measures.byDistrict[d.id];
  if (m.panicking || m.fortifiedAt !== null || w.measures.population <= 0) return 0;
  const p = peopleIn(w, d);
  const share = (p.healthy + p.infected + p.sick) / w.measures.population;
  return MEASURES.income * share * m.trust * incomeKept(w, d, flip);
}

/** The share of its income a district keeps under its measures, as they are or with `flip` switched the other way. */
export function incomeKept(w: World, d: District, flip?: MeasureId): number {
  const m = w.measures.byDistrict[d.id];
  const on = (id: MeasureId) => (id === flip ? !m[id] : m[id]);
  const quarantined = on('quarantine');
  let kept = 1;
  for (const id of ['testing', 'curfew', 'quarantine'] as MeasureId[]) if (on(id) && (id === 'quarantine' || !quarantined)) kept *= 1 - MEASURES.standing[id].cut;
  if (quarantined || stationClosedIn(w, d)) kept *= 1 - MEASURES.stationCut;
  return kept;
}

/** The whole city's income a second. */
export const cityIncome = (w: World): number => w.city.districts.reduce((n, d) => n + districtIncome(w, d), 0);

/** Whether one of the district's stations is closed by order. */
export const stationClosedIn = (w: World, d: District): boolean =>
  w.transport?.lines.some((l, i) => l.district === d.id && w.transport.stations[i]?.mode === 'closed') ?? false;

/** Squads a curfew or quarantine takes here: one for every so many people living in it. */
export function squadsFor(w: World, d: District): number {
  const p = peopleIn(w, d);
  return Math.max(1, Math.ceil((p.healthy + p.infected + p.sick) / MEASURES.peoplePerSquad));
}

/** Squads on patrol in a district, enforcing its curfew or quarantine. */
export const patrolsIn = (w: World, d: District) => w.squads.list.filter((s) => !s.dead && s.patrol === d.id);

/** What starting a standing measure costs in a district: more the less people trust you there. */
export function startCost(w: World, d: District, id: MeasureId): number {
  const spec = MEASURES.standing[id];
  return Math.round(spec.start + spec.distrust * (1 - w.measures.byDistrict[d.id].trust));
}

/** The districts zoning would order a measure in, and what it would cost there altogether, and singly. */
export function zoningOrder(w: World, id: MeasureId): { districts: District[]; cost: number; full: number } {
  const districts = w.city.districts.filter((x) => knownCases(w, x) && !w.measures.byDistrict[x.id][id] && !coveredByQuarantine(w, x, id));
  const full = districts.reduce((n, x) => n + startCost(w, x, id), 0);
  return { districts, cost: districts.reduce((n, x) => n + Math.round(startCost(w, x, id) * MEASURES.zoningShare), 0), full };
}

/** Test teams the city has. */
export const testTeams = (w: World): number => Math.max(MEASURES.testTeams.min, Math.ceil(w.city.districts.length / MEASURES.testTeams.districtsPer));

/** Test teams not testing a district or screening a departure. */
export function testTeamsFree(w: World): number {
  const testing = w.measures.byDistrict.filter((m) => m.testing).length;
  const screening = w.transport?.stations.filter((s) => s.screened).length ?? 0;
  return Math.max(0, testTeams(w) - testing - screening);
}
