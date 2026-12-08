import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { isCured } from '../cure/queries.ts';
import { bite } from '../infection/api.ts';
import { INFECTION } from '../infection/config.ts';
import type { Squad } from '../squads/types.ts';
import { spawnZombie } from '../zombies/api.ts';
import { WARDS } from './config.ts';
import { canQuarantine, outbreakRate, wardTeamFor } from './queries.ts';
import { nearestHospital, quarantineHome } from './api.ts';
import { isUnlocked, squadsReady } from '../squads/queries.ts';

/**
 * Quarantine at the hospitals: teams take confirmed sick from their homes to be held there. A patient
 * whose time runs out on the way turns in the car, and takes the team with them. The more held at
 * one hospital, the likelier an outbreak there.
 */
export const wards: Feature = {
  name: 'wards',
  init(w) {
    w.wards = { held: {}, admitted: 0, teamsLost: 0 };
  },
  tick(w, dt) {
    if (Math.floor(w.t) !== Math.floor(w.t - dt)) standingOrders(w);
    if (w.t >= INFECTION.graceSeconds) {
      for (const s of w.squads.list) if (!s.dead && s.patients.length > 0 && s.patients.some((i) => i.turnsAt <= w.t)) turnInTheCar(w, s);
    }
    for (const key of Object.keys(w.wards.held)) {
      const id = Number(key);
      const n = w.wards.held[id];
      const hospital = w.city.shelters[id];
      if (n <= 0) continue;
      if (isCured(w, w.city.districts[hospital.district])) {
        hospital.occupants += n;
        w.wards.held[id] = 0;
        continue;
      }
      if (w.rng.next() < 1 - Math.exp(-outbreakRate(n) * dt)) breakOut(w, id);
    }
  },
};

/** Standing orders, once unlocked: a known household with nobody sent for it is taken into quarantine, one a second, while a squad is ready. */
function standingOrders(w: World): void {
  if (!isUnlocked(w, 'orders') || squadsReady(w) === 0 || w.measures.authority < WARDS.cost) return;
  const h = w.city.homes.find((x) => canQuarantine(x) && !wardTeamFor(w, x) && !w.squads.list.some((s) => !s.dead && s.clear === x.id));
  if (h && nearestHospital(w, h)) quarantineHome(w, h);
}

function turnInTheCar(w: World, s: Squad): void {
  const n = s.patients.length + s.carriers + s.household + WARDS.crew;
  for (let i = 0; i < n; i++) spawnZombie(w, s.x + w.rng.range(-1.5, 1.5), s.y + w.rng.range(-1.5, 1.5));
  const cell = w.grid.cellAt(s.x, s.y);
  const district = cell >= 0 ? w.city.districtOf[cell] : -1;
  if (district >= 0) w.infection.byDistrict[district].turned += n;
  s.dead = true;
  w.squads.lost++;
  s.patients = [];
  s.carriers = 0;
  s.household = 0;
  w.wards.teamsLost++;
  w.say('squad', 'danger', `A patient turned in the back of a quarantine car ${w.places.describe(s.x, s.y)}: everyone aboard turned with them`, s, district >= 0 ? district : undefined);
}

function breakOut(w: World, id: number): void {
  const hospital = w.city.shelters[id];
  const n = w.wards.held[id];
  w.wards.held[id] = 0;
  const door = hospital.doors[0];
  for (let i = 0; i < n; i++) spawnZombie(w, w.grid.centreX(door) + w.rng.range(-1.5, 1.5), w.grid.centreY(door) + w.rng.range(-1.5, 1.5));
  w.infection.byDistrict[hospital.district].turned += n;
  bite(w, hospital, Math.round(hospital.occupants * WARDS.outbreakBite));
  w.say('breach', 'danger', `An outbreak at ${hospital.name}: ${n} quarantined ${n === 1 ? 'patient has' : 'patients have'} turned`, hospital, hospital.district);
}
