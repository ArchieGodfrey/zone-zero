import { TRANSPORT } from '../transport/config.ts';
import type { World } from '../../core/world.ts';
import { peopleIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { MEASURES } from './config.ts';
import type { DistrictMeasures, MeasureId } from './types.ts';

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

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/** Trust a district loses each second to its standing measures, as they are or with `flip` switched the other way. */
export function trustDrain(w: World, d: District, flip?: MeasureId): number {
  const m = w.measures.byDistrict[d.id];
  // A measure about to be started has had no time to tire people yet.
  const standing = STANDING.reduce((n, id) => n + ((id === flip ? !m[id] : m[id]) ? MEASURES.standing[id].trust * (id === flip ? 1 : fatigue(w, m, id)) : 0), 0);
  // A closed station wears trust down too, while it is heeded.
  const closed = w.transport?.lines.some((l, i) => l.district === d.id && w.transport.stations[i]?.mode === 'closed') && !isCutOff(w, d);
  return standing + (closed ? TRANSPORT.stations.closeTrust : 0);
}

/** What starting a standing measure costs in a district: more the less people trust you there. */
export function startCost(w: World, d: District, id: MeasureId): number {
  const spec = MEASURES.standing[id];
  return Math.round(spec.start + spec.distrust * (1 - w.measures.byDistrict[d.id].trust));
}

/** Test teams the city has. */
export const testTeams = (w: World): number => Math.max(MEASURES.testTeams.min, Math.ceil(w.city.districts.length / MEASURES.testTeams.districtsPer));

/** Test teams not testing a district or screening a departure. */
export function testTeamsFree(w: World): number {
  const testing = w.measures.byDistrict.filter((m) => m.testing).length;
  const screening = w.transport?.stations.filter((s) => s.screened).length ?? 0;
  return Math.max(0, testTeams(w) - testing - screening);
}

/** How much faster a curfew or quarantine wears trust down for having run so long: 1 when new. */
export function fatigue(w: World, m: DistrictMeasures, id: MeasureId): number {
  if (id === 'testing' || !m[id]) return 1;
  return 1 + Math.max(0, w.t - m.since[id]) / MEASURES.fatigueSeconds;
}
