import type { World } from '../../core/world.ts';
import type { Home, Shelter } from '../city/types.ts';
import { virusMod } from '../virus/queries.ts';
import { cureMod } from '../cure/queries.ts';
import { INFECTION } from './config.ts';

const INFECTION_PACE = (w: World) => virusMod(w, 'incubation');

export type Place = Home | Shelter;

export const healthyOf = (p: Place) => ('residents' in p ? p.residents : p.occupants);
export const isOpen = (p: Place) => ('breached' in p ? !p.breached : !p.overrun);

function takeHealthy(p: Place, n: number): number {
  if ('residents' in p) {
    const k = Math.min(n, p.residents);
    p.residents -= k;
    return k;
  }
  const k = Math.min(n, p.occupants);
  p.occupants -= k;
  return k;
}

/** Healthy people in a place catch it: hidden at first. */
export function infect(p: Place, n: number): void {
  p.infected += takeHealthy(p, n);
}

/** People in a place fall sick, each with their own time to turn; `confirmed` if it happened where everyone could see. */
export function fallSick(w: World, p: Place, n: number, confirmed = false): void {
  const pace = INFECTION_PACE(w) * cureMod(w, 'turnDelay');
  // Patient zero's household holds on through the opening, so there is time to find it.
  const first = p.x === w.infection.origin.x && p.y === w.infection.origin.y;
  for (let i = 0; i < n; i++) {
    let turnsAt = w.t + w.rng.range(...INFECTION.sickSeconds) * pace;
    if (first) turnsAt = Math.max(turnsAt, w.rng.range(...INFECTION.patientZeroTurnSeconds));
    p.ill.push({ since: w.t, turnsAt, confirmed });
  }
}

/** Healthy people in a place are bitten: everyone knows, and they fall sick at once. */
export function bite(w: World, p: Place, n: number): void {
  fallSick(w, p, takeHealthy(p, n), true);
}

/** A test confirms one sick person in a place who was only unwell; false if there was none. */
export function confirmOne(p: Place): boolean {
  const i = p.ill.find((x) => !x.confirmed);
  if (!i) return false;
  i.confirmed = true;
  return true;
}


export function placesByDistrict(w: World): Place[][] {
  const out: Place[][] = w.city.districts.map(() => []);
  for (const h of w.city.homes) out[h.district].push(h);
  for (const s of w.city.shelters) out[s.district].push(s);
  return out;
}

export function weightedPick(w: World, here: Place[], weight: (p: Place) => number): Place | undefined {
  let total = 0;
  for (const p of here) total += weight(p);
  if (total <= 0) return undefined;
  let r = w.rng.next() * total;
  for (const p of here) {
    r -= weight(p);
    if (r < 0) return p;
  }
  return undefined;
}
