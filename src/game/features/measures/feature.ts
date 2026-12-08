import type { Feature } from '../../core/feature.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { hasRoom, headcount, homesIn } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { outAndAbout } from '../transport/queries.ts';
import { trueInfection } from '../infection/queries.ts';
import { createSquad, damageSquad } from '../squads/api.ts';
import { isUnlocked, squadToSend } from '../squads/queries.ts';
import { coveredByQuarantine, fatigue, isTesting, startCost, testTeamsFree } from './queries.ts';
import { damageZombie } from '../zombies/api.ts';
import { spendAuthority } from './api.ts';
import { MEASURES } from './config.ts';
import { averageTrust, barricadeCells, barricadeCost, evacueesLeft, fortifyTrust, isCutOff } from './queries.ts';
import { makeNoise } from '../noise/api.ts';
import type { MeasureId, Strike, TeamId } from './types.ts';

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/**
 * The response, district by district: standing measures that cost authority while they run and
 * wear trust down, and things done at once (evacuate, fortify, strike, send a team). Trust
 * decides how well any of it works.
 */
export const measures: Feature = {
  name: 'measures',
  init(w) {
    w.measures = {
      authority: MEASURES.startAuthority,
      byDistrict: w.city.districts.map(() => ({ testing: false, curfew: false, quarantine: false, trust: MEASURES.startTrust, turnedSeen: 0, sealedAt: null, orderedAt: 0, evacuatingAt: null, fortifiedAt: null, liftBelow: { testing: null, curfew: null, quarantine: null }, lowWarned: false, panicking: false, since: { testing: 0, curfew: 0, quarantine: 0 } })),
      strikes: [],
      struck: 0,
      barricades: 0,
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
          w.say('measure', 'warn', `${spec.name} in ${d.name} lapsed: no authority left to keep it going`, d, d.id);
          continue;
        }
        st.authority -= spec.perSecond * dt;
        m.trust -= spec.trust * fatigue(w, m, id) * dt;
        const below = m.liftBelow[id];
        if (below !== null && m.trust <= below) {
          m[id] = false;
          w.say('measure', 'info', `${spec.name} in ${d.name} lifted itself: trust fell to ${Math.round(below * 100)}%`, d, d.id);
        }
      }
      const turned = w.infection.byDistrict[d.id].turned;
      m.trust -= (turned - m.turnedSeen) * MEASURES.trustPerTurned;
      m.turnedSeen = turned;
      const stationShut = w.transport.lines.some((l, i) => l.district === d.id && w.transport.stations[i]?.mode === 'closed');
      if (!m.curfew && !m.quarantine && m.fortifiedAt === null && !stationShut) m.trust += (MEASURES.restingTrust - m.trust) * MEASURES.trustRecovery * dt;
      m.trust = Math.max(0, Math.min(1, m.trust));
      watchTrust(w, d);
      if (isTesting(w, d.id)) measure(w, d);
      if (m.quarantine && m.sealedAt === null) seal(w, d);
      if (m.evacuatingAt !== null) evacuateStep(w, d, dt);
    }
    const due = st.strikes.filter((s) => s.at <= w.t);
    if (due.length === 0) return;
    st.strikes = st.strikes.filter((s) => s.at > w.t);
    for (const s of due) land(w, s);
  },
};

/** Testing gives a running estimate of the true infection; finding and confirming cases is the testing feature's. */
function measure(w: World, d: District): void {
  const s = w.infection.byDistrict[d.id];
  s.measured = trueInfection(w, d);
  s.measuredAt = w.t;
}

/** The border holds once everyone who was out is home, or once the wait runs out. */
function seal(w: World, d: District): void {
  const m = w.measures.byDistrict[d.id];
  const out = outAndAbout(w, d);
  if (out > 0 && w.t - m.orderedAt < MEASURES.sealWithinSeconds) return;
  m.sealedAt = w.t;
  w.note('measure', `${d.name} is sealed: the quarantine holds${out > 0 ? `, with ${out} still out` : ''}`, d, d.id);
}

/** Sets the trust level a standing measure lifts itself at, or none. */
export function setAutoLift(w: World, d: District, id: MeasureId, below: number | null): boolean {
  w.measures.byDistrict[d.id].liftBelow[id] = below;
  return true;
}

export function setMeasure(w: World, d: District, id: MeasureId, on: boolean): boolean {
  const m = w.measures.byDistrict[d.id];
  if (m[id] === on) return false;
  const spec = MEASURES.standing[id];
  if (on && coveredByQuarantine(w, d, id)) {
    w.note('measure', `${d.name} is quarantined: ${spec.name.toLowerCase()} is already part of it`);
    return false;
  }
  if (on && id === 'testing' && testTeamsFree(w) === 0) {
    w.note('measure', 'Every test team is busy: lift testing somewhere, or wait for a screening to finish');
    return false;
  }
  if (on && !spendAuthority(w, startCost(w, d, id), spec.name)) return false;
  m[id] = on;
  if (on) m.since[id] = w.t;
  if (id === 'quarantine') {
    m.sealedAt = null;
    m.orderedAt = w.t;
    // The quarantine takes over: its own testing and stay-at-home order replace these.
    if (on) {
      m.testing = false;
      m.curfew = false;
    }
  }
  w.note('measure', id === 'quarantine' && on ? `Quarantine ordered in ${d.name}: everyone is heading home` : `${spec.name} ${on ? 'ordered' : 'lifted'} in ${d.name}`, d, d.id);
  return true;
}

/**
 * Trust nearly gone is a warning; gone is panic: people flee the district, carrying whatever they
 * have, and only barricades hold them. Panic ends once some trust comes back.
 */
function watchTrust(w: World, d: District): void {
  const m = w.measures.byDistrict[d.id];
  const p = MEASURES.panic;
  if (m.trust > p.rearmAbove) m.lowWarned = false;
  if (!m.lowWarned && m.trust <= p.warnAt && m.fortifiedAt === null) {
    m.lowWarned = true;
    w.say('measure', 'danger', `Trust in ${d.name} is almost gone (${Math.round(m.trust * 100)}%). If it runs out, people will panic and flee into the districts around it, carrying whatever they have: only fortifying ${d.name} will hold them.`, d, d.id);
  }
  if (!m.panicking && m.trust <= p.at && m.fortifiedAt === null) {
    m.panicking = true;
    w.say('breakout', 'danger', `Panic in ${d.name}: trust is gone and people are fleeing into the districts around it. Fortify it to hold them, or win back some trust.`, d, d.id);
  } else if (m.panicking && (m.trust >= p.endAbove || m.fortifiedAt !== null)) {
    m.panicking = false;
    w.note('measure', `The panic in ${d.name} has passed`, d, d.id);
  }
}

/**
 * Orders a district emptied: over the next seconds or so its healthy people walk to shelters with
 * room in other districts, the nearest to each home first. The sick stay behind; untested, the
 * hidden infected cannot be told apart and go too.
 */
export function evacuate(w: World, d: District): boolean {
  const m = w.measures.byDistrict[d.id];
  if (m.evacuatingAt !== null) return false;
  if (isCutOff(w, d)) {
    w.note('measure', `${d.name} is cut off: nobody leaves`);
    return false;
  }
  if (evacueesLeft(w, d) === 0) {
    w.note('measure', `No one to evacuate from ${d.name}`);
    return false;
  }
  if (!w.city.shelters.some((s) => s.district !== d.id && hasRoom(s) && !isCutOff(w, w.city.districts[s.district]))) {
    w.note('measure', 'Every shelter outside it is full');
    return false;
  }
  const spec = MEASURES.actions.evacuate;
  if (!spendAuthority(w, spec.cost, spec.name)) return false;
  m.evacuatingAt = w.t;
  m.trust = Math.max(0, m.trust - spec.trust);
  w.note('measure', `Evacuation ordered in ${d.name}: the healthy are heading for shelters elsewhere`, d, d.id);
  return true;
}

/** Moves a few people out of the ordered district each tick, until it is empty or nowhere has room. */
function evacuateStep(w: World, d: District, dt: number): void {
  const m = w.measures.byDistrict[d.id];
  // A quarantine means nobody leaves: the order waits for it to lift.
  if (isCutOff(w, d)) return;
  const tested = isTesting(w, d.id);
  let budget = Math.floor(MEASURES.actions.evacuate.perSecond * dt);
  if (budget <= 0) return;
  for (const h of homesIn(w, d)) {
    if (budget <= 0) break;
    if (h.breached) continue;
    for (const pool of tested ? (['healthy'] as const) : (['healthy', 'infected'] as const)) {
      if (budget <= 0) break;
      const left = pool === 'healthy' ? h.residents : h.infected;
      if (left <= 0) continue;
      // The shelter with room nearest this home.
      const shelter = w.city.shelters
        .filter((s) => s.district !== d.id && hasRoom(s) && !isCutOff(w, w.city.districts[s.district]))
        .sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
      if (!shelter) continue;
      const k = Math.min(budget, left, shelter.capacity - headcount(shelter));
      if (k <= 0) continue;
      if (pool === 'healthy') {
        shelter.occupants += k;
        h.residents -= k;
      } else {
        shelter.infected += k;
        h.infected -= k;
      }
      budget -= k;
    }
  }
  const left = evacueesLeft(w, d);
  if (left === 0) {
    m.evacuatingAt = null;
    w.note('measure', `Evacuation complete in ${d.name}: the healthy are safe in shelters elsewhere`, d, d.id);
  } else if (!w.city.shelters.some((s) => s.district !== d.id && hasRoom(s) && !isCutOff(w, w.city.districts[s.district]))) {
    m.evacuatingAt = null;
    w.note('measure', `Evacuation stopped in ${d.name}: every shelter outside is full, with ${left.toLocaleString()} still to go`, d, d.id);
  }
}

/**
 * Barricades the district's whole perimeter, for good: from then on nothing gets in or out, the
 * dead included. Whoever is left inside is left to them, and trust falls with every one of them.
 */
export function fortify(w: World, d: District): boolean {
  const { cells, cost } = barricadeCost(w, d);
  if (cells === 0) {
    w.note('measure', `${d.name} is already barricaded`);
    return false;
  }
  if (!spendAuthority(w, cost, MEASURES.actions.fortify.name)) return false;
  const loss = fortifyTrust(w, d);
  for (const i of barricadeCells(w, d)) w.grid.barricade[i] = 1;
  w.measures.barricades += cells;
  const m = w.measures.byDistrict[d.id];
  m.fortifiedAt = w.t;
  m.evacuatingAt = null;
  m.trust = Math.max(0, m.trust - loss.here);
  for (const o of w.measures.byDistrict) if (o !== m) o.trust = Math.max(0, o.trust - loss.elsewhere);
  w.note('measure', `${d.name} is barricaded${loss.trapped > 0 ? ` with ${loss.trapped.toLocaleString()} people still inside` : ''}`, d, d.id);
  return true;
}

/** A siren on the road nearest a spot: the dead within earshot go to it while it sounds. */
export function siren(w: World, at: Point): boolean {
  const spec = MEASURES.actions.siren;
  const road = w.roads.nearest(at);
  const spot = road >= 0 ? w.roads.pts[road] : at;
  if (w.grid.cellAt(spot.x, spot.y) < 0) return false;
  if (!spendAuthority(w, spec.cost, spec.name)) return false;
  makeNoise(w, 'siren', spot.x, spot.y);
  w.note('measure', `Siren sounding ${w.places.describe(spot.x, spot.y)}`, spot);
  return true;
}

/** A team sent to hunt the dead in a district: the faster it gets there, the more it costs. */
export function sendTeam(w: World, d: District, team: TeamId): boolean {
  const spec = MEASURES.teams[team];
  if (team === 'heli' && !isUnlocked(w, 'heli')) {
    w.note('squad', 'Helicopters are not unlocked yet');
    return false;
  }
  if (!squadToSend(w)) return false;
  if (!spendAuthority(w, spec.cost, `A team ${spec.name.toLowerCase()}`)) return false;
  createSquad(w, d, d.id, team);
  return true;
}

/** Sends a squad by car to clear a sick home: nobody inside lives, and trust in the district takes a heavy blow. */
export function terminate(w: World, h: Home): boolean {
  if (h.breached || headcount(h) === 0) return false;
  if (w.squads.list.some((s) => s.clear === h.id)) {
    w.note('measure', 'A squad is already on its way there');
    return false;
  }
  if (!squadToSend(w)) return false;
  if (!spendAuthority(w, MEASURES.terminate.cost, MEASURES.terminate.name)) return false;
  const door = h.doors[0];
  const s = createSquad(w, { x: w.grid.centreX(door), y: w.grid.centreY(door) }, null, 'car');
  s.clear = h.id;
  return true;
}

/** Calls a strike on the biggest horde in a district: everything in the blast dies after a short warning. */
export function strike(w: World, d: District): boolean {
  const spec = MEASURES.actions.strike;
  if (!isUnlocked(w, 'strike')) {
    w.note('measure', 'Air strikes are not unlocked yet');
    return false;
  }
  const target = biggestHorde(w, d);
  if (!target) {
    w.note('measure', `No horde in ${d.name} to strike`);
    return false;
  }
  if (!spendAuthority(w, spec.cost, spec.name)) return false;
  w.measures.strikes.push({ ...target, at: w.t + MEASURES.strike.delay, district: d.id });
  w.note('measure', `Strike called ${w.places.describe(target.x, target.y)}: ${MEASURES.strike.delay} seconds`, target, d.id);
  return true;
}

/** The spot in a district with the most of the dead within a strike's reach. */
function biggestHorde(w: World, d: District): Point | undefined {
  const here = w.zombies.list.filter((z) => {
    const cell = w.grid.cellAt(z.x, z.y);
    return !z.dead && cell >= 0 && w.city.districtOf[cell] === d.id;
  });
  let best: Point | undefined;
  let bestN = 0;
  for (const z of here) {
    const n = here.filter((o) => Math.hypot(o.x - z.x, o.y - z.y) <= MEASURES.strike.radius).length;
    if (n > bestN) {
      bestN = n;
      best = { x: z.x, y: z.y };
    }
  }
  return best;
}

function land(w: World, s: Strike): void {
  const near = (p: Point) => Math.hypot(p.x - s.x, p.y - s.y) <= MEASURES.strike.radius;
  let dead = 0;
  for (const z of w.zombies.list) {
    if (z.dead || !near(z)) continue;
    damageZombie(w, z, Infinity);
    dead++;
  }
  for (const q of w.squads.list) if (!q.dead && near(q)) damageSquad(w, q, Infinity);
  let people = 0;
  for (const h of w.city.homes) {
    if (!near(h) || headcount(h) === 0) continue;
    people += headcount(h);
    h.residents = 0;
    h.infected = 0;
    h.ill = [];
  }
  if (people > 0) {
    const m = w.measures.byDistrict[s.district];
    m.trust = Math.max(0, m.trust - MEASURES.actions.strike.trust);
  }
  w.measures.struck += people;
  makeNoise(w, 'blast', s.x, s.y);
  w.note('measure', `Strike ${w.places.describe(s.x, s.y)}: ${dead} of the dead${people > 0 ? `, and ${people} people with them` : ''}`, s, s.district);
}
