import type { World } from '../../core/world.ts';
import type { District, Home, Shelter } from '../city/types.ts';

export type Place = Home | Shelter;

export const healthyOf = (p: Place) => ('residents' in p ? p.residents : p.occupants);

/** Moves healthy people in a place to infected. */
export function infect(p: Place, n: number): void {
  if ('residents' in p) {
    const k = Math.min(n, p.residents);
    p.residents -= k;
    p.infected += k;
  } else {
    const k = Math.min(n, p.occupants);
    p.occupants -= k;
    p.infected += k;
  }
}

/** Takes up to `n` infected people out of a district, as testing isolates them; returns how many. */
export function isolate(w: World, d: District, n: number): number {
  let done = 0;
  const here = placesByDistrict(w)[d.id];
  while (done < n) {
    const p = weightedPick(w, here, (x) => x.infected);
    if (!p) break;
    p.infected--;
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
