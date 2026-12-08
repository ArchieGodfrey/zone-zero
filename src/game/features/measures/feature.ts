import type { Feature } from '../../core/feature.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { hasRoom, headcount, homesIn } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { knownCases, outAndAbout } from '../transport/queries.ts';
import { trueInfection } from '../infection/queries.ts';
import { damageSquad, deploy } from '../squads/api.ts';
import type { Squad } from '../squads/types.ts';
import { isUnlocked, squadsReady, squadToSend } from '../squads/queries.ts';
import { cityIncome, coveredByQuarantine, isTesting, patrolsIn, squadsFor, startCost, stationClosedIn, testTeamsFree } from './queries.ts';
import { damageZombie } from '../zombies/api.ts';
import { spendFunds } from './api.ts';
import { MEASURES } from './config.ts';
import { barricadeCells, barricadeCost, evacueesLeft, fortifyTrust, isCutOff } from './queries.ts';
import { makeNoise } from '../noise/api.ts';
import { virusIdentified } from '../cure/queries.ts';
import type { Incident, IncidentAnswer, MeasureId, Strike, TeamId } from './types.ts';

/**
 * The response, district by district: standing measures that take teams or squads and cut what
 * the district earns, and things done at once (evacuate, fortify, strike, send a team). Funds
 * pay once; trust (shown as the district's authority) decides how well any of it works.
 */
export const measures: Feature = {
  name: 'measures',
  init(w) {
    w.measures = {
      funds: MEASURES.startFunds,
      population: 0,
      incidents: [],
      byDistrict: w.city.districts.map(() => ({ testing: false, curfew: false, quarantine: false, trust: MEASURES.startTrust, turnedSeen: 0, sealedAt: null, orderedAt: 0, evacuatingAt: null, evacuated: false, fortifiedAt: null, fortifying: [], fortifyCarry: 0, incidentAt: 0, lowWarned: false, panicking: false })),
      strikes: [],
      struck: 0,
      barricades: 0,
    };
  },
  tick(w, dt) {
    const st = w.measures;
    if (st.population === 0) st.population = w.city.homes.reduce((n, h) => n + headcount(h), 0) + w.city.shelters.reduce((n, s) => n + headcount(s), 0);
    st.funds += cityIncome(w) * dt;
    for (const d of w.city.districts) {
      const m = st.byDistrict[d.id];
      holdPatrols(w, d);
      const turned = w.infection.byDistrict[d.id].turned;
      m.trust -= (turned - m.turnedSeen) * MEASURES.trustPerTurned;
      m.turnedSeen = turned;
      if (!m.curfew && !m.quarantine && m.fortifiedAt === null && !stationClosedIn(w, d)) m.trust += (MEASURES.restingTrust - m.trust) * MEASURES.trustRecovery * dt;
      m.trust = Math.max(0, Math.min(1, m.trust));
      watchTrust(w, d);
      if (isTesting(w, d.id)) measure(w, d);
      if (m.quarantine && m.sealedAt === null) seal(w, d);
      if (m.evacuatingAt !== null) evacuateStep(w, d, dt);
      if (m.fortifying.length > 0) buildBarricade(w, d, dt);
      if (m.curfew || m.quarantine) raiseIncident(w, d);
    }
    settleIncidents(w);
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

/**
 * Orders a standing measure, or lifts it. Testing takes a test team; a curfew or quarantine takes
 * squads, who drive there and patrol, and lifting it stands them down. A quarantine takes over the
 * district's testing and curfew, and its squads. Starting one costs funds and trust at once.
 */
export function setMeasure(w: World, d: District, id: MeasureId, on: boolean, using: Squad[] = [], priceShare = 1): boolean {
  const m = w.measures.byDistrict[d.id];
  if (m[id] === on) return false;
  const spec = MEASURES.standing[id];
  if (!on) {
    m[id] = false;
    if (id === 'quarantine') m.sealedAt = null;
    if (id !== 'testing') releasePatrols(w, d);
    w.note('measure', `${spec.name} lifted in ${d.name}`, d, d.id);
    return true;
  }
  if (m.evacuatingAt !== null) {
    w.note('measure', `${d.name} is being evacuated: standing measures wait until it is done`);
    return false;
  }
  if (coveredByQuarantine(w, d, id)) {
    w.note('measure', `${d.name} is quarantined: ${spec.name.toLowerCase()} is already part of it`);
    return false;
  }
  if (id === 'testing' && !virusIdentified(w)) {
    w.note('measure', 'Nothing to test for yet: the first samples will identify the virus');
    return false;
  }
  if (id === 'testing' && testTeamsFree(w) === 0) {
    w.note('measure', 'Every test team is busy: lift testing somewhere, or wait for a screening to finish');
    return false;
  }
  const more = id === 'testing' ? 0 : Math.max(0, squadsFor(w, d) - patrolsIn(w, d).length);
  if (more > squadsReady(w) + using.length) {
    w.note('measure', `${spec.name} in ${d.name} needs ${more} ${more === 1 ? 'squad' : 'squads'} to patrol, and ${squadsReady(w)} ${squadsReady(w) === 1 ? 'is' : 'are'} ready: stand one down, or lift a curfew elsewhere`);
    return false;
  }
  if (!spendFunds(w, Math.round(startCost(w, d, id) * priceShare), spec.name)) return false;
  m[id] = true;
  m.trust = Math.max(0, m.trust - spec.trust);
  for (let k = 0; k < more; k++) {
    const s = deploy(w, d, d.id, using[k]?.team ?? 'car', using[k]);
    s.patrol = d.id;
  }
  if (id === 'quarantine') {
    m.sealedAt = null;
    m.orderedAt = w.t;
    // The quarantine takes over: its own testing and stay-at-home order replace these.
    m.testing = false;
    m.curfew = false;
  }
  if (m.incidentAt < w.t) m.incidentAt = w.t + w.rng.range(...MEASURES.incidents.everySeconds);
  w.note('measure', id === 'quarantine' ? `Quarantine ordered in ${d.name}: everyone is heading home` : `${spec.name} ordered in ${d.name}`, d, d.id);
  return true;
}

/**
 * Zoning: a measure ordered in every district with known cases at once, as far as teams, squads
 * and funds go; or lifted everywhere. How many districts changed.
 */
export function measureEverywhere(w: World, id: MeasureId, on: boolean): number {
  if (!isUnlocked(w, 'zoning')) {
    w.note('measure', 'Zoning is not unlocked yet');
    return 0;
  }
  let n = 0;
  for (const d of w.city.districts) {
    const m = w.measures.byDistrict[d.id];
    if (on ? m[id] || coveredByQuarantine(w, d, id) || !knownCases(w, d) : !m[id]) continue;
    if (setMeasure(w, d, id, on, [], MEASURES.zoningShare)) n++;
    else if (on) break;
  }
  return n;
}

/** A curfew or quarantine holds only while its squads patrol: lose one, or send it elsewhere, and the measure ends. */
function holdPatrols(w: World, d: District): void {
  const m = w.measures.byDistrict[d.id];
  if (!m.curfew && !m.quarantine) return;
  if (patrolsIn(w, d).length >= squadsFor(w, d)) return;
  const id: MeasureId = m.quarantine ? 'quarantine' : 'curfew';
  m[id] = false;
  if (id === 'quarantine') m.sealedAt = null;
  releasePatrols(w, d);
  w.say('measure', 'warn', `The ${id} in ${d.name} has ended: not enough squads are left patrolling it`, d, d.id);
}

/** The district's patrols stand down, back to the command post. */
function releasePatrols(w: World, d: District): void {
  for (const s of patrolsIn(w, d)) {
    s.patrol = null;
    s.hunt = null;
    s.post = { ...w.city.hq };
    s.path = null;
    s.route = null;
    s.at = 1;
    s.transit = true;
    s.returning = true;
  }
}

/** Every so often under a curfew or quarantine, something comes up: a crowd gathering, or a quarantine running short. */
function raiseIncident(w: World, d: District): void {
  const m = w.measures.byDistrict[d.id];
  const spec = MEASURES.incidents;
  if (w.t < m.incidentAt) return;
  m.incidentAt = w.t + w.rng.range(...spec.everySeconds);
  if (w.measures.incidents.some((i) => i.district === d.id)) return;
  const supplies = m.quarantine && m.sealedAt !== null && w.rng.next() < 0.5;
  const homes = homesIn(w, d).filter((h) => !h.breached && headcount(h) > 0);
  if (homes.length === 0) return;
  const at = supplies ? { x: d.x, y: d.y } : w.rng.pick(homes);
  const incident = { id: w.newId(), kind: supplies ? ('supplies' as const) : ('gathering' as const), district: d.id, x: at.x, y: at.y, until: w.t + spec.answerSeconds };
  w.measures.incidents.push(incident);
  const text = supplies
    ? `${d.name} is running short under the quarantine. Send supplies (${spec.supplies.cost} funds), or authority there falls ${Math.round(spec.supplies.trust * 100)}%.`
    : `A crowd is gathering ${w.places.describe(at.x, at.y)} in ${d.name}, ${m.quarantine ? 'quarantine' : 'curfew'} or not. Break it up (authority −${Math.round(spec.gathering.trust * 100)}%), or let it be and risk it spreading among them.`;
  w.say('incident', 'warn', text, at, d.id, incident.id);
}

/** Answers an incident: act on it (break up the crowd, send supplies), or let it be. */
export function answerIncident(w: World, id: number, answer: IncidentAnswer): boolean {
  const k = w.measures.incidents.findIndex((i) => i.id === id);
  if (k < 0) return false;
  const i = w.measures.incidents[k];
  const spec = MEASURES.incidents;
  const d = w.city.districts[i.district];
  const m = w.measures.byDistrict[d.id];
  if (answer === 'act' && i.kind === 'supplies' && !spendFunds(w, spec.supplies.cost, 'Supplies')) return false;
  w.measures.incidents.splice(k, 1);
  if (i.kind === 'supplies') {
    if (answer === 'act') w.note('measure', `Supplies are on their way into ${d.name}`, i, d.id);
    else {
      m.trust = Math.max(0, m.trust - spec.supplies.trust);
      w.note('measure', `${d.name} went without: authority there fell`, i, d.id);
    }
    return true;
  }
  if (answer === 'act') {
    m.trust = Math.max(0, m.trust - spec.gathering.trust);
    w.note('measure', `The crowd in ${d.name} was broken up`, i, d.id);
    return true;
  }
  const caught = gather(w, i);
  w.note('measure', `The crowd in ${d.name} broke up by itself${caught > 0 ? '' : ', and nothing came of it that anyone can see'}`, i, d.id);
  return true;
}

/** Incidents nobody answered in time: the default, letting it be. */
function settleIncidents(w: World): void {
  for (const i of [...w.measures.incidents]) if (w.t >= i.until) answerIncident(w, i.id, 'leave');
}

/** A crowd met: the healthy among them catch it from whoever there carries it, in proportion. */
function gather(w: World, i: Incident): number {
  const spec = MEASURES.incidents.gathering;
  const near = homesIn(w, w.city.districts[i.district]).filter((h) => !h.breached && Math.hypot(h.x - i.x, h.y - i.y) <= spec.radiusM);
  const people = near.reduce((n, h) => n + headcount(h), 0);
  const carrying = near.reduce((n, h) => n + h.infected + h.ill.length, 0);
  if (people === 0 || carrying === 0) return 0;
  let caught = Math.round(spec.size * Math.min(1, (carrying / people) * 4));
  let tries = caught * 4;
  while (caught > 0 && tries-- > 0) {
    const h = w.rng.pick(near);
    if (h.residents <= 0) continue;
    h.residents--;
    h.infected++;
    caught--;
  }
  return 1;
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
    w.say('measure', 'danger', `Authority in ${d.name} is almost gone (${Math.round(m.trust * 100)}%). If it runs out, people will panic and flee into the districts around it, carrying whatever they have: only fortifying ${d.name} will hold them.`, d, d.id);
  }
  if (!m.panicking && m.trust <= p.at && m.fortifiedAt === null) {
    m.panicking = true;
    w.say('breakout', 'danger', `Panic in ${d.name}: authority is gone and people are fleeing into the districts around it. Fortify it to hold them, or win back some authority.`, d, d.id);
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
  if (m.evacuated) return false;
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
  if (!spendFunds(w, spec.cost, spec.name)) return false;
  m.evacuatingAt = w.t;
  m.evacuated = true;
  m.trust = Math.max(0, m.trust - spec.trust);
  // Everyone is leaving: the standing measures stop while they do.
  for (const id of ['quarantine', 'curfew', 'testing'] as const) if (m[id]) setMeasure(w, d, id, false);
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
  const m = w.measures.byDistrict[d.id];
  if (m.fortifying.length > 0) {
    w.note('measure', `${d.name} is already being barricaded`);
    return false;
  }
  if (!spendFunds(w, cost, MEASURES.actions.fortify.name)) return false;
  m.fortifying = buildOrder(w, d);
  m.fortifyCarry = 0;
  w.note('measure', `Barricades going up round ${d.name}: until they close, people can still get out`, d, d.id);
  return true;
}

/**
 * The order a district's barricade goes up: its border split by what lies across it (each
 * neighbour, or the open edge), each stretch built from its middle outwards, all at once. Each
 * entry is one piece; pieces of the same rank on different stretches go up together.
 */
function buildOrder(w: World, d: District): number[] {
  const { grid } = w;
  const of = w.city.districtOf;
  const stretches = new Map<number, number[]>();
  for (const i of barricadeCells(w, d)) {
    if (grid.barricade[i]) continue;
    const x = i % grid.w;
    const y = Math.floor(i / grid.w);
    let across = -1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const o = of[ny * grid.w + nx];
      if (o !== d.id && o >= 0) across = o;
    }
    const list = stretches.get(across) ?? [];
    list.push(i);
    stretches.set(across, list);
  }
  const ranked: { i: number; rank: number }[] = [];
  for (const cells of stretches.values()) {
    const cx = cells.reduce((n, i) => n + (i % grid.w), 0) / cells.length;
    const cy = cells.reduce((n, i) => n + Math.floor(i / grid.w), 0) / cells.length;
    // The piece nearest the stretch's middle first, then outwards from it.
    const mid = cells.reduce((a, b) => (Math.hypot((b % grid.w) - cx, Math.floor(b / grid.w) - cy) < Math.hypot((a % grid.w) - cx, Math.floor(a / grid.w) - cy) ? b : a));
    const dist = (i: number) => Math.hypot((i % grid.w) - (mid % grid.w), Math.floor(i / grid.w) - Math.floor(mid / grid.w));
    cells.sort((a, b) => dist(a) - dist(b)).forEach((i, rank) => ranked.push({ i, rank }));
  }
  return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.i);
}

/** Barricades going up, a piece on every stretch at a time; once closed, nothing gets in or out. */
function buildBarricade(w: World, d: District, dt: number): void {
  const m = w.measures.byDistrict[d.id];
  const spec = MEASURES.actions.fortify;
  m.fortifyCarry += dt;
  const stretches = stretchCount(d);
  while (m.fortifyCarry >= (spec.secondsPerCell) && m.fortifying.length > 0) {
    m.fortifyCarry -= spec.secondsPerCell;
    for (const i of m.fortifying.splice(0, stretches)) {
      if (w.grid.barricade[i]) continue;
      w.grid.barricade[i] = 1;
      w.measures.barricades++;
    }
  }
  if (m.fortifying.length > 0) return;
  // Closed: whoever is still inside is shut in with the dead.
  const loss = fortifyTrust(w, d);
  m.fortifiedAt = w.t;
  m.evacuatingAt = null;
  m.trust = Math.max(0, m.trust - loss.here);
  for (const o of w.measures.byDistrict) if (o !== m) o.trust = Math.max(0, o.trust - loss.elsewhere);
  w.say('measure', 'warn', `${d.name} is barricaded${loss.trapped > 0 ? ` with ${loss.trapped.toLocaleString()} people still inside` : ''}`, d, d.id);
}

/** How many stretches a district's border has: one for each neighbour across it, and one for the open edge. */
function stretchCount(d: District): number {
  return d.neighbours.length + 1;
}

/** A siren on the road nearest a spot: the dead within earshot go to it while it sounds. */
export function siren(w: World, at: Point): boolean {
  const spec = MEASURES.actions.siren;
  const road = w.roads.nearest(at);
  const spot = road >= 0 ? w.roads.pts[road] : at;
  if (w.grid.cellAt(spot.x, spot.y) < 0) return false;
  if (!spendFunds(w, spec.cost, spec.name)) return false;
  makeNoise(w, 'siren', spot.x, spot.y);
  w.note('measure', `Siren sounding ${w.places.describe(spot.x, spot.y)}`, spot);
  return true;
}

/** A team sent to hunt the dead in a district: the faster it gets there, the more it costs. */
export function sendTeam(w: World, d: District, team: TeamId, using?: Squad): boolean {
  const spec = MEASURES.teams[team];
  if (team === 'heli' && !isUnlocked(w, 'heli')) {
    w.note('squad', 'Helicopters are not unlocked yet');
    return false;
  }
  if (!using && !squadToSend(w)) return false;
  if (!spendFunds(w, spec.cost, `A team ${spec.name.toLowerCase()}`)) return false;
  deploy(w, d, d.id, team, using);
  return true;
}

/** Sends a squad by car to clear a sick home: nobody inside lives, and trust in the district takes a heavy blow. */
export function terminate(w: World, h: Home, using?: Squad): boolean {
  if (h.breached || headcount(h) === 0) return false;
  if (w.squads.list.some((s) => !s.dead && s.clear === h.id)) {
    w.note('measure', 'A squad is already on its way there');
    return false;
  }
  if (!using && !squadToSend(w)) return false;
  if (!spendFunds(w, MEASURES.terminate.cost, MEASURES.terminate.name)) return false;
  const door = h.doors[0];
  const s = deploy(w, { x: w.grid.centreX(door), y: w.grid.centreY(door) }, null, 'car', using);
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
  if (w.measures.strikes.some((x) => x.district === d.id)) {
    w.note('measure', `A strike is already on its way to ${d.name}`);
    return false;
  }
  const target = biggestHorde(w, d);
  if (!target) {
    w.note('measure', `No horde in ${d.name} to strike`);
    return false;
  }
  if (!spendFunds(w, spec.cost, spec.name)) return false;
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
