import type { World } from '../../core/world.ts';
import type { District, Home, Shelter } from '../city/types.ts';
import { virusMod } from '../virus/queries.ts';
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

/** People in a place fall sick, each with their own time to turn. */
export function fallSick(w: World, p: Place, n: number): void {
  const pace = INFECTION_PACE(w);
  for (let i = 0; i < n; i++) p.ill.push({ since: w.t, turnsAt: w.t + w.rng.range(...INFECTION.sickSeconds) * pace });
}

/** Healthy people in a place are bitten: they know, and fall sick at once. */
export function bite(w: World, p: Place, n: number): void {
  fallSick(w, p, takeHealthy(p, n));
}

/** Takes up to `n` infected or sick people out of a district, as testing isolates them; returns how many. */
export function isolate(w: World, d: District, n: number): number {
  let done = 0;
  const here = placesByDistrict(w)[d.id];
  while (done < n) {
    const p = weightedPick(w, here, (x) => x.infected + x.ill.length);
    if (!p) break;
    if (p.ill.length > 0) p.ill.shift();
    else p.infected--;
    done++;
  }
  return done;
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
