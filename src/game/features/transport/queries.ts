import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import { reported } from '../infection/queries.ts';
import { isCutOff } from '../measures/queries.ts';
import { TRANSPORT } from './config.ts';
import type { Line } from './types.ts';

/** The stations and bus stops in a district where people come in from outside. */
export const linesInto = (w: World, d: District): Line[] => w.transport.lines.filter((l) => l.district === d.id);

/** People from a district still out on foot, or driving to or from it: who a quarantine waits for. */
export const outAndAbout = (w: World, d: District): number =>
  w.transport.walkers.filter((c) => c.district === d.id).length + w.transport.vehicles.filter((v) => v.kind === 'car' && !v.breakout && (v.from === d.id || v.to === d.id)).length;

/** The districts a station's travellers come from: its own and those next door. */
export const catchment = (w: World, id: number): District[] => {
  const d = w.city.districts[w.transport.lines[id].district];
  return [d, ...d.neighbours.map((n) => w.city.districts[n])];
};

/** What the station is doing next: a service boarding and when it leaves, one on its way, or nothing while shut. */
export function nextDeparture(w: World, id: number, shut: boolean): { state: 'boarding' | 'due' | 'shut'; seconds: number } {
  const s = w.transport.stations[id];
  if (s.boarding) return { state: 'boarding', seconds: Math.max(0, s.departsAt - w.t) };
  if (shut) return { state: 'shut', seconds: 0 };
  return { state: 'due', seconds: Math.max(0, s.nextAt - w.t) + TRANSPORT.stations.dwellSeconds };
}

/** Shut to travellers: its district quarantined or cut off, or closed and still heeded. */
export function isStationShut(w: World, id: number): boolean {
  const s = w.transport.stations[id];
  return closedByQuarantine(w, id) || (s.mode === 'closed' && !s.ignored);
}

/** A quarantine ordered (or barricades up) in the station's district closes it, whatever it was set to. */
export function closedByQuarantine(w: World, id: number): boolean {
  const d = w.city.districts[w.transport.lines[id].district];
  return w.measures.byDistrict[d.id].quarantine || isCutOff(w, d);
}

/** Whether anything is known of the virus in a district: cases reported, turned, or found by testing. */
export function knownCases(w: World, d: District): boolean {
  const r = reported(w, d);
  return r.sick + r.unwell + r.turned > 0 || (r.share !== null && r.share > 0);
}
