import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { isCured } from '../cure/queries.ts';
import type { District } from '../city/types.ts';
import { healthyOf, infect, placesByDistrict, weightedPick, type Place } from './api.ts';
import { borderFactor, contactFactor, isSealed } from '../measures/queries.ts';
import { spawnZombie } from '../zombies/api.ts';
import { INFECTION } from './config.ts';
import { virusMod } from '../virus/queries.ts';

const isOpen = (p: Place) => ('breached' in p ? !p.breached : !p.overrun);

/**
 * The outbreak: infected people pass it to those they live alongside and, more weakly, to the
 * districts next door; after incubating they turn, break out as zombies, and bite whoever is
 * with them. Measures and the cure slow or stop it.
 */
export const infection: Feature = {
  name: 'infection',
  init(w) {
    w.infection = {
      byDistrict: w.city.districts.map(() => ({ turned: 0, found: 0, measured: 0, measuredAt: -1, spreadCarry: 0, turnCarry: 0 })),
      origin: { x: w.city.hq.x, y: w.city.hq.y, district: -1 },
    };
    seedPatientZero(w);
  },
  tick(w, dt) {
    const places = placesByDistrict(w);
    const stats = w.city.districts.map((d) => count(places[d.id]));
    for (const d of w.city.districts) {
      const here = places[d.id];
      const s = w.infection.byDistrict[d.id];
      if (isCured(w, d)) {
        recover(here, dt);
        continue;
      }
      const { healthy, infected, all } = stats[d.id];
      const people = healthy + infected;
      const rate = INFECTION.contactRate * virusMod(w, 'contact');
      let pressure = people > 0 ? (rate * contactFactor(w, d) * infected * healthy) / people : 0;
      if (!isSealed(w, d)) {
        for (const id of d.neighbours) {
          const nb = w.city.districts[id];
          if (isSealed(w, nb) || isCured(w, nb)) continue;
          const o = stats[id];
          const theirs = o.healthy + o.infected;
          if (theirs > 0) pressure += (INFECTION.crossShare * rate * contactFactor(w, nb) * borderFactor(w, d) * borderFactor(w, nb) * o.infected * healthy) / theirs;
        }
      }
      s.spreadCarry += pressure * dt;
      while (s.spreadCarry >= 1) {
        s.spreadCarry -= 1;
        const p = weightedPick(w, here, healthyOf);
        if (!p) break;
        infect(p, 1);
      }
      s.turnCarry += (all * dt) / (INFECTION.incubationSeconds * virusMod(w, 'incubation'));
      while (s.turnCarry >= 1) {
        s.turnCarry -= 1;
        const p = weightedPick(w, here, (x) => x.infected);
        if (!p) break;
        turn(w, d, p);
      }
    }
  },
};



function turn(w: World, d: District, p: Place): void {
  p.infected--;
  w.infection.byDistrict[d.id].turned++;
  const door = p.doors[0];
  spawnZombie(w, w.grid.centreX(door), w.grid.centreY(door));
  if (isOpen(p)) infect(p, Math.round(healthyOf(p) * INFECTION.housemateBite));
}

function recover(here: Place[], dt: number): void {
  for (const p of here) {
    if (p.infected === 0) continue;
    const k = Math.min(p.infected, Math.max(1, Math.round(p.infected * dt)));
    p.infected -= k;
    if ('residents' in p) p.residents += k;
    else p.occupants += k;
  }
}


/** Healthy and infected people in open buildings (who mix), and every infected person (who turn). */
function count(here: Place[]): { healthy: number; infected: number; all: number } {
  let healthy = 0;
  let infected = 0;
  let all = 0;
  for (const p of here) {
    all += p.infected;
    if (!isOpen(p)) continue;
    healthy += healthyOf(p);
    infected += p.infected;
  }
  return { healthy, infected, all };
}


/** The first cases: a few people in one home, away from the command post. */
function seedPatientZero(w: World): void {
  const hq = w.city.hq;
  const far = w.city.homes.filter((h) => h.residents >= INFECTION.patientZero && Math.hypot(h.x - hq.x, h.y - hq.y) > 150);
  const home = far.length ? w.rng.pick(far) : w.city.homes.find((h) => h.residents > 0);
  if (!home) return;
  infect(home, INFECTION.patientZero);
  w.infection.origin = { x: home.x, y: home.y, district: home.district };
  // The first to turn is what sets the response going: one reported case, out on the street.
  w.infection.byDistrict[home.district].turned = 1;
  const door = home.doors[0];
  spawnZombie(w, w.grid.centreX(door), w.grid.centreY(door));
  w.say('outbreak', 'danger', `Someone has turned violent ${w.places.describe(home.x, home.y)}. There will be others nobody knows about yet.`, home);
}
