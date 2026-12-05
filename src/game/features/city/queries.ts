import type { World } from '../../core/world.ts';
import type { District, Home, Shelter } from './types.ts';

export const districtAt = (w: World, x: number, y: number): District | undefined => {
  const cell = w.grid.cellAt(x, y);
  const id = cell < 0 ? -1 : w.city.districtOf[cell];
  return id >= 0 ? w.city.districts[id] : undefined;
};

/** The district at a point, or the nearest one when the point is on water or off the map's districts. */
export const districtNear = (w: World, x: number, y: number): District | undefined => {
  const here = districtAt(w, x, y);
  if (here) return here;
  const cell = w.grid.nearestOpen(w.grid.cellAt(x, y), 40);
  return cell >= 0 && w.city.districtOf[cell] >= 0 ? w.city.districts[w.city.districtOf[cell]] : undefined;
};

export const homesIn = (w: World, d: District): Home[] => w.city.homes.filter((h) => h.district === d.id);
export const sheltersIn = (w: World, d: District): Shelter[] => w.city.shelters.filter((s) => s.district === d.id);

export interface People {
  healthy: number;
  /** Infected but showing nothing yet. */
  infected: number;
  /** Showing symptoms, confirmed or not. */
  sick: number;
  /** Of the sick, those a test has confirmed. */
  confirmed: number;
}

/** The people in a district's standing homes and shelters, by how they are. */
export function peopleIn(w: World, d: District): People {
  const out: People = { healthy: 0, infected: 0, sick: 0, confirmed: 0 };
  for (const h of w.city.homes) {
    if (h.district !== d.id || h.breached) continue;
    out.healthy += h.residents;
    out.infected += h.infected;
    out.sick += h.ill.length;
    out.confirmed += confirmedIn(h);
  }
  for (const s of w.city.shelters) {
    if (s.district !== d.id || s.overrun) continue;
    out.healthy += s.occupants;
    out.infected += s.infected;
    out.sick += s.ill.length;
    out.confirmed += confirmedIn(s);
  }
  return out;
}

export function cityPeople(w: World): People {
  const out: People = { healthy: 0, infected: 0, sick: 0, confirmed: 0 };
  for (const d of w.city.districts) {
    const p = peopleIn(w, d);
    out.healthy += p.healthy;
    out.infected += p.infected;
    out.sick += p.sick;
    out.confirmed += p.confirmed;
  }
  return out;
}

export const confirmedIn = (p: Home | Shelter) => p.ill.reduce((n, i) => n + (i.confirmed ? 1 : 0), 0);

/** Everyone in a place, whatever their state. */
export const headcount = (p: Home | Shelter) => ('residents' in p ? p.residents : p.occupants) + p.infected + p.ill.length;

/** A shelter still taking people in. */
export const hasRoom = (s: Shelter) => !s.overrun && headcount(s) < s.capacity;
