import { LANDMARKS } from './config.ts';
import { storeOf } from './supplies.ts';
import { grant, type UnlockId } from './unlocks.ts';
import { createVehicle } from './vehicles.ts';
import type { Landmark, Shelter, World } from './world.ts';
import type { Resource } from './types.ts';

export const LANDMARK_TEXT: Record<Landmark, { name: string; reward: string }> = {
  radio: { name: 'Radio mast', reward: 'Repair, power and broadcast for rescue' },
  armoury: { name: 'Armoury', reward: 'Ammunition, materials and plans for sniper teams' },
  depot: { name: 'Fuel depot', reward: 'Fuel, a lorry and a car' },
};

/** Picks the armoury and the fuel depot: a building of the right kind, out of easy reach of home. */
export function chooseLandmarks(w: World): void {
  for (const key of ['armoury', 'depot'] as const) {
    const spec = LANDMARKS[key];
    const free = w.shelters.filter((s) => s.active && !s.secured && !s.landmark);
    // Small maps scale the distance down, so there is always somewhere to put one.
    const min = Math.min(spec.minDistance, w.map.size * 0.25);
    const far = (s: Shelter) => Math.hypot(s.x - w.hq.x, s.y - w.hq.y) >= min;
    const kinds = spec.kinds as readonly string[];
    const pool = free.filter((s) => far(s) && kinds.includes(s.kind));
    const fallback = free.filter(far);
    const from = pool.length ? pool : fallback;
    if (from.length === 0) continue;
    // The nearest that qualifies: a goal for the first days, not the last.
    const pick = from.reduce((a, b) => (Math.hypot(b.x - w.hq.x, b.y - w.hq.y) < Math.hypot(a.x - w.hq.x, a.y - w.hq.y) ? b : a));
    pick.landmark = key;
  }
}

export function announceLandmark(w: World, s: Shelter): void {
  if (!s.landmark) return;
  w.say('find', 'good', `${LANDMARK_TEXT[s.landmark].name} found: ${s.name}. Clear it to take what is inside.`, s);
}

/** The first time a landmark is cleared it pays out. */
export function claimLandmark(w: World, s: Shelter): void {
  if (!s.landmark || s.landmark === 'radio' || s.landmarkClaimed) return;
  s.landmarkClaimed = true;
  const into = storeOf(w, s);
  if (s.landmark === 'armoury') {
    const spec = LANDMARKS.armoury;
    for (const [r, n] of Object.entries(spec.store) as [Resource, number][]) into[r] += n;
    w.say('secured', 'good', `The armoury at ${s.name} is yours: racks of ammunition and the plans to train snipers`, s);
    grant(w, spec.unlock as UnlockId, 'the armoury');
  } else {
    const spec = LANDMARKS.depot;
    for (const [r, n] of Object.entries(spec.store) as [Resource, number][]) into[r] += n;
    const door = s.doors.find((d) => w.grid.open(d)) ?? s.doors[0];
    for (const kind of spec.vehicles) createVehicle(w, kind, { x: w.grid.centreX(door), y: w.grid.centreY(door) });
    w.say('secured', 'good', `The fuel depot at ${s.name} is yours: full tanks, and a lorry and a car that still run`, s);
  }
}
