import { distance } from '../../core/movement.ts';
import type { World } from '../../core/world.ts';
import type { Home, Shelter } from '../city/types.ts';
import { spendFunds } from '../measures/api.ts';
import { deploy } from '../squads/api.ts';
import { squadToSend } from '../squads/queries.ts';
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
export function quarantineHome(w: World, h: Home, using?: Squad): boolean {
  if (!canQuarantine(h)) {
    w.note('measure', 'Nobody known to carry it there to take in');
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
  if (!using && !squadToSend(w)) return false;
  if (!spendFunds(w, WARDS.cost, 'A quarantine team')) return false;
  const s = deploy(w, doorOf(w, h), null, 'car', using);
  s.collect = h.id;
  return true;
}

/**
 * At the door: the whole household goes in the car, the sick and everyone living with them, and it
 * drives for the nearest hospital. Anyone carrying it unseen is caught with them.
 */
export function collect(w: World, s: Squad): void {
  const h = w.city.homes[s.collect as number];
  s.collect = null;
  const hospital = nearestHospital(w, h);
  if (!canQuarantine(h) || !hospital) {
    w.note('measure', `Nobody left to take into quarantine ${w.places.describe(h.x, h.y)}`, h, h.district);
    standDown(w, s);
    return;
  }
  s.patients = h.ill;
  s.carriers = h.infected;
  s.household = h.residents;
  h.ill = [];
  h.infected = 0;
  h.residents = 0;
  h.suspect = 0;
  h.traced = false;
  s.collectedFrom = h.id;
  const m = w.measures.byDistrict[h.district];
  m.trust = Math.max(0, m.trust - WARDS.trust);
  const n = s.patients.length;
  const rest = s.carriers + s.household;
  w.note('measure', `A team has taken ${n} sick${rest ? ` and ${rest} of their household` : ''} into quarantine, driving for ${hospital.name}`, h, h.district);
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
  const sick = s.patients.length;
  const carriers = s.carriers;
  const well = s.household;
  s.patients = [];
  s.carriers = 0;
  s.household = 0;
  if (!hospital) {
    standDown(w, s);
    return;
  }
  const n = sick + carriers;
  w.wards.held[hospital.id] = (w.wards.held[hospital.id] ?? 0) + n;
  w.wards.admitted += n;
  // The well wait out their quarantine on the hospital's other wards.
  hospital.occupants += well;
  w.cure.samples += sick * SCIENTISTS.perSick + (carriers > 0 ? SCIENTISTS.fromHidden : 0);
  const caught = carriers > 0 ? `: tests found ${carriers} of their household carrying it too, caught before it showed` : '';
  w.note('measure', `${n} ${n === 1 ? 'patient is' : 'patients are'} in quarantine at ${hospital.name}${caught}`, hospital, hospital.district);
  if (carriers > 0) w.say('ward', 'good', `Caught early: ${carriers} of the household taken in at ${hospital.name} ${carriers === 1 ? 'was' : 'were'} carrying it without showing it`, hospital, hospital.district);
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
