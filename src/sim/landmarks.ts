import { FACILITIES } from './config.ts';
import { storeOf } from './supplies.ts';
import { grant, type UnlockId } from './unlocks.ts';
import { createVehicle } from './vehicles.ts';
import type { Landmark, Shelter, World } from './world.ts';
import type { Resource } from './types.ts';

export const LANDMARK_TEXT: Record<Landmark, { name: string; reward: string }> = {
  hospital: { name: 'City hospital', reward: 'Medicine, and the cure route' },
  armoury: { name: 'Armoury', reward: 'Ammunition, supplies and plans for sniper teams' },
  radio: { name: 'Radio station', reward: 'Waves forecast at dawn instead of dusk, and orders to the public at half the authority' },
  depot: { name: 'Fuel depot', reward: 'Supplies, a lorry and a car' },
};

const ORDER: Landmark[] = ['hospital', 'armoury', 'radio', 'depot'];

/**
 * Picks the city's facilities, each a public building of the right kind away from the command
 * post: prizes for expansion, paid out once, the first time each is secured.
 */
export function chooseLandmarks(w: World): void {
  for (const key of ORDER) {
    const spec = FACILITIES[key];
    const free = w.shelters.filter((s) => s.active && !s.landmark && !(w.hqBuilding?.kind === 'shelter' && w.hqBuilding.id === s.id));
    // Small maps scale the distance down, so there is always somewhere to put one.
    const min = Math.min(spec.minDistance, w.map.size * 0.25);
    const far = (s: Shelter) => Math.hypot(s.x - w.hq.x, s.y - w.hq.y) >= min;
    const kinds = spec.kinds as readonly string[];
    const pool = free.filter((s) => far(s) && kinds.includes(s.kind));
    const from = pool.length ? pool : free.filter((s) => far(s) && key !== 'hospital');
    if (from.length === 0) continue;
    // The nearest that qualifies: a goal for the first days, not the last.
    const pick = from.reduce((a, b) => (Math.hypot(b.x - w.hq.x, b.y - w.hq.y) < Math.hypot(a.x - w.hq.x, a.y - w.hq.y) ? b : a));
    pick.landmark = key;
  }
}

export function announceLandmark(w: World, s: Shelter): void {
  if (!s.landmark) return;
  w.say('find', 'good', `${LANDMARK_TEXT[s.landmark].name} found: ${s.name}. Secure it to take what is inside.`, s);
}

export const holdsFacility = (w: World, key: Landmark) => w.shelters.some((s) => s.landmark === key && s.secured && !s.overrun);

/** The first time a facility is secured it pays out. */
export function claimLandmark(w: World, s: Shelter): void {
  if (!s.landmark || s.landmarkClaimed) return;
  s.landmarkClaimed = true;
  const spec = FACILITIES[s.landmark];
  const into = storeOf(w, s);
  for (const [r, n] of Object.entries(spec.store) as [Resource, number][]) into[r] += n;
  const name = LANDMARK_TEXT[s.landmark].name.toLowerCase();
  if (s.landmark === 'armoury') grant(w, 'sniper' as UnlockId, 'the armoury');
  if (s.landmark === 'depot') {
    const door = s.doors.find((d) => w.grid.open(d)) ?? s.doors[0];
    for (const kind of FACILITIES.depot.vehicles) createVehicle(w, kind, { x: w.grid.centreX(door), y: w.grid.centreY(door) });
  }
  w.say('secured', 'good', `The ${name} at ${s.name} is yours: ${LANDMARK_TEXT[s.landmark].reward.toLowerCase()}`, s);
}
