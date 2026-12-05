import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { hasRoom, homesIn, peopleIn } from '../city/queries.ts';
import type { District, Home, Shelter } from '../city/types.ts';
import { spendAuthority } from './api.ts';
import { isolate } from '../infection/api.ts';
import { trueInfection } from '../infection/queries.ts';
import { createSquad } from '../squads/api.ts';
import { MEASURES } from './config.ts';
import { averageTrust, isSealed } from './queries.ts';
import type { MeasureId } from './types.ts';

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/**
 * The response, district by district: standing measures that cost authority while they run and
 * wear trust down, one-off evacuations and response teams, and the trust that decides how well
 * any of it works.
 */
export const measures: Feature = {
  name: 'measures',
  init(w) {
    w.measures = {
      authority: MEASURES.startAuthority,
      byDistrict: w.city.districts.map(() => ({ testing: false, curfew: false, quarantine: false, trust: MEASURES.startTrust, turnedSeen: 0, isolateCarry: 0 })),
    };
  },
  tick(w, dt) {
    const st = w.measures;
    st.authority += (MEASURES.income + MEASURES.incomeAtFullTrust * averageTrust(w)) * dt;
    for (const d of w.city.districts) {
      const m = st.byDistrict[d.id];
      for (const id of STANDING) {
        if (!m[id]) continue;
        const spec = MEASURES.standing[id];
        // A measure nobody can pay for lapses.
        if (st.authority < spec.perSecond * dt) {
          m[id] = false;
          w.say('measure', 'warn', `${spec.name} in ${d.name} lapsed: no authority left to keep it going`, d);
          continue;
        }
        st.authority -= spec.perSecond * dt;
        m.trust -= spec.trust * dt;
      }
      const turned = w.infection.byDistrict[d.id].turned;
      m.trust -= (turned - m.turnedSeen) * MEASURES.trustPerTurned;
      m.turnedSeen = turned;
      if (!m.curfew && !m.quarantine) m.trust += (MEASURES.restingTrust - m.trust) * MEASURES.trustRecovery * dt;
      m.trust = Math.max(0, Math.min(1, m.trust));
      if (m.testing) test(w, d, dt);
    }
  },
};

/** Testing measures the true infection and isolates some of the cases it finds. */
function test(w: World, d: District, dt: number): void {
  const m = w.measures.byDistrict[d.id];
  const s = w.infection.byDistrict[d.id];
  s.measured = trueInfection(w, d);
  s.measuredAt = w.t;
  m.isolateCarry += peopleIn(w, d).infected * MEASURES.isolateRate * m.trust * dt;
  const n = Math.floor(m.isolateCarry);
  if (n <= 0) return;
  m.isolateCarry -= n;
  s.found += isolate(w, d, n);
}

export function setMeasure(w: World, d: District, id: MeasureId, on: boolean): boolean {
  const m = w.measures.byDistrict[d.id];
  if (m[id] === on) return false;
  const spec = MEASURES.standing[id];
  if (on) {
    if (w.measures.authority < spec.start) {
      w.say('measure', 'warn', `${spec.name} needs ${spec.start} authority`);
      return false;
    }
    w.measures.authority -= spec.start;
  }
  m[id] = on;
  w.say('measure', 'info', `${spec.name} ${on ? 'ordered' : 'lifted'} in ${d.name}`, d);
  return true;
}

/**
 * Moves a district's healthy people into shelters with room in other districts, nearest first.
 * Nobody knows who is infected without a test, so a share of the infected leave with them.
 */
export function evacuate(w: World, d: District): boolean {
  const spec = MEASURES.evacuate;
  if (w.measures.authority < spec.cost) {
    w.say('measure', 'warn', `${spec.name} needs ${spec.cost} authority`);
    return false;
  }
  if (isSealed(w, d)) {
    w.say('measure', 'warn', `${d.name} is under quarantine: nobody leaves`);
    return false;
  }
  const shelters = w.city.shelters
    .filter((s) => s.district !== d.id && hasRoom(s) && !isSealed(w, w.city.districts[s.district]))
    .sort((a, b) => Math.hypot(a.x - d.x, a.y - d.y) - Math.hypot(b.x - d.x, b.y - d.y));
  if (shelters.length === 0) {
    w.say('measure', 'warn', 'Every shelter outside it is full');
    return false;
  }
  w.measures.authority -= spec.cost;
  const tested = w.measures.byDistrict[d.id].testing;
  let moved = 0;
  for (const h of homesIn(w, d)) {
    if (h.breached) continue;
    // Untested, the infected cannot be told apart and go too.
    const carriers = tested ? 0 : h.infected;
    for (const [pool, n] of [['healthy', h.residents], ['infected', carriers]] as const) {
      let left = n;
      for (const s of shelters) {
        if (left <= 0) break;
        const room = s.capacity - s.occupants - s.infected;
        const k = Math.min(room, left);
        if (k <= 0) continue;
        if (pool === 'healthy') {
          s.occupants += k;
          h.residents -= k;
        } else {
          s.infected += k;
          h.infected -= k;
        }
        left -= k;
        moved += k;
      }
    }
  }
  const m = w.measures.byDistrict[d.id];
  m.trust = Math.max(0, m.trust - spec.trust);
  w.say('measure', 'info', `${moved.toLocaleString()} people evacuated from ${d.name}`, d);
  return true;
}

/** A squad from the command post that hunts the dead in a district until told otherwise. */
export function responseTeam(w: World, d: District): boolean {
  const spec = MEASURES.response;
  if (w.measures.authority < spec.cost) {
    w.say('measure', 'warn', `${spec.name} needs ${spec.cost} authority`);
    return false;
  }
  w.measures.authority -= spec.cost;
  createSquad(w, d, d.id);
  return true;
}

/** Moves one home's people to the nearest shelter with room. Untested, any infected among them go too. */
export function evacuateHome(w: World, home: Home): boolean {
  const spec = MEASURES.evacuateHome;
  if (home.breached || home.residents + home.infected === 0) return false;
  const shelter = w.city.shelters
    .filter((s) => hasRoom(s) && (s.district === home.district || !isSealed(w, w.city.districts[s.district])))
    .sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
  if (!shelter) {
    w.say('measure', 'warn', 'Every shelter is full');
    return false;
  }
  if (!spendAuthority(w, spec.cost, spec.name)) return false;
  const room = shelter.capacity - shelter.occupants - shelter.infected;
  const healthy = Math.min(room, home.residents);
  const carriers = w.measures.byDistrict[home.district].testing ? 0 : Math.min(room - healthy, home.infected);
  shelter.occupants += healthy;
  shelter.infected += carriers;
  home.residents -= healthy;
  home.infected -= carriers;
  w.say('measure', 'info', `${healthy + carriers} people moved to ${shelter.name}`, home);
  return true;
}

/** Strengthens a building's doors: it holds out longer against the dead. */
export function boardUp(w: World, place: Home | Shelter): boolean {
  const spec = MEASURES.boardUp;
  if (('breached' in place && place.breached) || ('overrun' in place && place.overrun)) return false;
  if (!spendAuthority(w, spec.cost, spec.name)) return false;
  place.maxHp = Math.round(place.maxHp * (1 + spec.hpGain));
  place.hp = place.maxHp;
  return true;
}
