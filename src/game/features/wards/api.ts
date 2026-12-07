import { distance } from '../../core/movement.ts';
import type { World } from '../../core/world.ts';
import type { Home, Shelter } from '../city/types.ts';
import { spendAuthority } from '../measures/api.ts';
import { createSquad } from '../squads/api.ts';
import type { Squad } from '../squads/types.ts';
import { SCIENTISTS } from '../scientists/config.ts';
import { WARDS } from './config.ts';
import { canQuarantine, wardTeamFor } from './queries.ts';

const doorOf = (w: World, p: Home | Shelter) => ({ x: w.grid.centreX(p.doors[0]), y: w.grid.centreY(p.doors[0]) });

export function nearestHospital(w: World, from: { x: number; y: number }): Shelter | undefined {
  let best: Shelter | undefined;
  for (const s of w.city.shelters) {
    if (s.kind !== 'hospital' || s.overrun) continue;
    if (!best || distance(s, from) < distance(best, from)) best = s;
  }
  return best;
}

/** Sends a team by car to take a home's confirmed sick to quarantine at the nearest hospital. */
export function quarantineHome(w: World, h: Home): boolean {
  if (!canQuarantine(h)) {
    w.note('measure', 'Nobody confirmed sick there to take in');
    return false;
  }
  if (wardTeamFor(w, h) || w.squads.list.some((s) => !s.dead && s.clear === h.id)) {
    w.note('measure', 'A team is already on its way there');
    return false;
  }
  if (!nearestHospital(w, h)) {
    w.note('measure', 'No hospital is left to take them');
    return false;
  }
  if (!spendAuthority(w, WARDS.cost, 'A quarantine team')) return false;
  const s = createSquad(w, doorOf(w, h), null, 'car');
  s.collect = h.id;
  return true;
}

/** At the door: the confirmed sick go in the car, and it drives for the nearest hospital. */
export function collect(w: World, s: Squad): void {
  const h = w.city.homes[s.collect as number];
  s.collect = null;
  const hospital = nearestHospital(w, h);
  if (!canQuarantine(h) || !hospital) {
    w.note('measure', `Nobody left to take into quarantine ${w.places.describe(h.x, h.y)}`, h, h.district);
    standDown(w, s);
    return;
  }
  s.patients = h.ill.filter((i) => i.confirmed);
  h.ill = h.ill.filter((i) => !i.confirmed);
  s.collectedFrom = h.id;
  const m = w.measures.byDistrict[h.district];
  m.trust = Math.max(0, m.trust - WARDS.trust);
  const n = s.patients.length;
  w.note('measure', `A team has taken ${n} ${n === 1 ? 'patient' : 'patients'} into quarantine, driving for ${hospital.name}`, h, h.district);
  sendTo(s, hospital.id, doorOf(w, hospital));
}

/** At the hospital: the patients are held there, studied by its doctors, and the team stands down. */
export function admit(w: World, s: Squad): void {
  let hospital: Shelter | undefined = w.city.shelters[s.ward as number];
  if (hospital.overrun) {
    hospital = nearestHospital(w, s);
    if (hospital) return sendTo(s, hospital.id, doorOf(w, hospital));
  }
  s.ward = null;
  s.collectedFrom = null;
  const n = s.patients.length;
  s.patients = [];
  if (!hospital) {
    standDown(w, s);
    return;
  }
  w.wards.held[hospital.id] = (w.wards.held[hospital.id] ?? 0) + n;
  w.wards.admitted += n;
  w.cure.samples += n * SCIENTISTS.perSick;
  w.note('measure', `${n} ${n === 1 ? 'patient is' : 'patients are'} in quarantine at ${hospital.name}`, hospital, hospital.district);
  standDown(w, s);
}

function sendTo(s: Squad, ward: number, door: { x: number; y: number }): void {
  s.ward = ward;
  s.post = door;
  s.transit = true;
  s.route = null;
  s.path = null;
  s.at = 1;
}

function standDown(w: World, s: Squad): void {
  s.post = { ...w.city.hq };
  s.transit = true;
  s.returning = true;
  s.route = null;
  s.path = null;
  s.at = 1;
}
