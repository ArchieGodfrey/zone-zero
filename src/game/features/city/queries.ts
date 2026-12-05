import type { World } from '../../core/world.ts';
import type { District, Home, Shelter } from './types.ts';

export const districtAt = (w: World, x: number, y: number): District | undefined => {
  const cell = w.grid.cellAt(x, y);
  const id = cell < 0 ? -1 : w.city.districtOf[cell];
  return id >= 0 ? w.city.districts[id] : undefined;
};

export const homesIn = (w: World, d: District): Home[] => w.city.homes.filter((h) => h.district === d.id);
export const sheltersIn = (w: World, d: District): Shelter[] => w.city.shelters.filter((s) => s.district === d.id);

/** Healthy and infected people in a district's homes and shelters. */
export function peopleIn(w: World, d: District): { healthy: number; infected: number } {
  let healthy = 0;
  let infected = 0;
  for (const h of w.city.homes) {
    if (h.district !== d.id || h.breached) continue;
    healthy += h.residents;
    infected += h.infected;
  }
  for (const s of w.city.shelters) {
    if (s.district !== d.id || s.overrun) continue;
    healthy += s.occupants;
    infected += s.infected;
  }
  return { healthy, infected };
}

export function cityPeople(w: World): { healthy: number; infected: number } {
  let healthy = 0;
  let infected = 0;
  for (const d of w.city.districts) {
    const p = peopleIn(w, d);
    healthy += p.healthy;
    infected += p.infected;
  }
  return { healthy, infected };
}

/** A shelter still taking people in. */
export const hasRoom = (s: Shelter) => !s.overrun && s.occupants + s.infected < s.capacity;
