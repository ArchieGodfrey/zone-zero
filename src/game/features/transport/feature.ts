import type { Feature } from '../../core/feature.ts';
import { followRoute, walkPath } from '../../core/movement.ts';
import { SHORT_TRIP, findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { confirmedIn, headcount, peopleIn } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { contactFactor, isCutOff, trustOf } from '../measures/queries.ts';
import { TRANSPORT } from './config.ts';
import { findLines } from './lines.ts';
import { roadBetween } from './api.ts';
import { closedByQuarantine, isStationShut, knownCases } from './queries.ts';
import { testTeamsFree } from '../measures/queries.ts';
import type { Line, Load, Passenger, Station, StationMode, Vehicle, VehicleKind } from './types.ts';
import type { Illness } from '../city/types.ts';
import { cureMod, virusIdentified } from '../cure/queries.ts';

/**
 * People and traffic, in a plain visual language: on foot within their own district; by car between
 * neighbouring ones, which a quarantine stops and a curfew thins; and by bus and train from outside,
 * bringing in people who may carry the infection without knowing it. A quarantine nobody trusts
 * leaks: carloads break out.
 */
export const transport: Feature = {
  name: 'transport',
  init(w) {
    const homesBy: number[][] = w.city.districts.map(() => []);
    for (const h of w.city.homes) homesBy[h.district].push(h.id);
    w.transport = {
      walkers: [],
      vehicles: [],
      lines: findLines(w),
      homesBy,
      walkCarry: w.city.districts.map(() => 0),
      driveCarry: new Map(),
      roads: new Map(),
      deadEnds: new Set(),
      reached: new Set(),
      stations: [],
      arrivals: 0,
      arrived: 0,
      departed: 0,
      escaped: null,
      breakoutCarry: w.city.districts.map(() => 0),
      panicCarry: w.city.districts.map(() => 0),
      fled: 0,
      breakouts: 0,
    };
    w.transport.stations = [];
    for (let id = 0; id < w.transport.lines.length; id++) {
      w.transport.stations.push({ mode: 'open', nextAt: Infinity, inbound: false, boarding: null, screened: false, risky: false, waiting: [], departsAt: 0, ignored: false, departures: 0, caught: 0 });
      w.transport.stations[id].nextAt = spaced(w, id, w.rng.range(...TRANSPORT.stations.firstAt));
    }
    // Every drive between neighbours is worked out now, while the city loads, not mid-game.
    for (const d of w.city.districts) for (const to of d.neighbours) roadBetween(w, d.id, to);
    fillStreets(w);
  },
  tick(w, dt) {
    moveWalkers(w, dt);
    moveVehicles(w, dt);
    for (const d of w.city.districts) {
      setOutOnFoot(w, d, dt);
      drive(w, d, dt);
      breakOut(w, d, dt);
      flee(w, d, dt);
    }
    for (let id = 0; id < w.transport.stations.length; id++) runStation(w, id, dt);
  },
};

function moveWalkers(w: World, dt: number): void {
  const st = w.transport;
  for (const c of st.walkers) {
    if (walkPath(w.grid, c, TRANSPORT.walk.speed * dt)) c.dead = true;
    else if (c.path && c.pathAt < c.path.length) {
      const next = c.path[c.pathAt];
      c.heading = Math.atan2(w.grid.centreY(next) - c.y, w.grid.centreX(next) - c.x);
    }
  }
  st.walkers = st.walkers.filter((c) => !c.dead);
}

/** The morning already under way: trips set off as if the city had been moving for a while, each caught partway. */
function fillStreets(w: World): void {
  const st = w.transport;
  const walkersBefore = st.walkers.length;
  const carsBefore = st.vehicles.length;
  for (const d of w.city.districts) {
    // Each road's trips start out of step with the others'.
    for (const to of d.neighbours) st.driveCarry.set(`${d.id},${to}`, w.rng.next());
    setOutOnFoot(w, d, TRANSPORT.warmSeconds);
    drive(w, d, TRANSPORT.warmSeconds);
  }
  for (const c of st.walkers.slice(walkersBefore)) {
    if (!c.path || c.path.length < 2) continue;
    c.pathAt = Math.floor(w.rng.next() * (c.path.length - 1));
    const at = c.path[c.pathAt];
    c.x = w.grid.centreX(at);
    c.y = w.grid.centreY(at);
    c.pathAt++;
  }
  for (const v of st.vehicles.slice(carsBefore)) {
    if (v.route.length < 3) continue;
    v.at = 1 + Math.floor(w.rng.next() * (v.route.length - 2));
    v.x = v.route[v.at - 1].x;
    v.y = v.route[v.at - 1].y;
    v.heading = Math.atan2(v.route[v.at].y - v.y, v.route[v.at].x - v.x);
  }
}

function setOutOnFoot(w: World, d: District, dt: number): void {
  const st = w.transport;
  if (w.measures.byDistrict[d.id].quarantine) return;
  const p = peopleIn(w, d);
  const people = p.healthy + p.infected + p.sick;
  st.walkCarry[d.id] += ((TRANSPORT.walk.perThousand * people * contactFactor(w, d)) / 1000) * dt;
  while (st.walkCarry[d.id] >= 1) {
    st.walkCarry[d.id] -= 1;
    if (st.walkers.length >= TRANSPORT.walk.max) continue;
    const from = homeToLeave(w, d);
    if (!from) continue;
    const to = homeNear(w, d.id, from, TRANSPORT.walk.rangeM);
    // The confirmed stay isolated at home; those only unwell still go about.
    if (to) walk(w, d.id, from, to, w.rng.next() < (from.ill.length - confirmedIn(from)) / Math.max(1, headcount(from)), from.id);
  }
}

function walk(w: World, district: number, from: Point & { doors: number[]; id?: number }, to: { doors: number[] }, sick: boolean, home = -1): void {
  const a = from.doors[0];
  const b = to.doors[0];
  const { deadEnds: dead, reached } = w.transport;
  if (dead.has(a) || dead.has(b)) return;
  const path = findPath(w.grid, a, b, false, undefined, undefined, SHORT_TRIP);
  if (!path) {
    // One of the two doors is shut in; from a doorway that has reached somewhere before, it is the other.
    dead.add(reached.has(a) ? b : a);
    return;
  }
  reached.add(a);
  if (path.length === 0) return;
  w.transport.walkers.push({ id: w.newId(), x: w.grid.centreX(a), y: w.grid.centreY(a), dead: false, district, home, path, pathAt: 0, heading: 0, sick });
}

/** A home with people in it, more likely the more live there. */
function homeToLeave(w: World, d: District): Home | undefined {
  const ids = w.transport.homesBy[d.id];
  for (let tries = 0; tries < 4; tries++) {
    const h = w.city.homes[w.rng.pick(ids)];
    if (h && !h.breached && headcount(h) > 0 && w.rng.next() < headcount(h) / 8) return h;
  }
  return undefined;
}

function homeNear(w: World, district: number, from: Point, range: number): Home | undefined {
  const ids = w.transport.homesBy[district];
  for (let tries = 0; tries < 6; tries++) {
    const h = w.city.homes[w.rng.pick(ids)];
    if (h && h !== from && Math.hypot(h.x - from.x, h.y - from.y) <= range) return h;
  }
  return undefined;
}

function drive(w: World, d: District, dt: number): void {
  const st = w.transport;
  if (w.measures.byDistrict[d.id].quarantine) return;
  const p = peopleIn(w, d);
  const people = p.healthy + p.infected + p.sick;
  if (people === 0) return;
  const rate = (TRANSPORT.drive.perThousand * people * contactFactor(w, d)) / 1000;
  for (const to of d.neighbours) {
    if (w.measures.byDistrict[to].quarantine) continue;
    const key = `${d.id},${to}`;
    let carry = (st.driveCarry.get(key) ?? 0) + rate * dt;
    while (carry >= 1) {
      carry -= 1;
      const cars = st.vehicles.filter((v) => v.kind === 'car').length;
      const route = cars < TRANSPORT.drive.max ? roadBetween(w, d.id, to) : null;
      // A car carries a couple of people: the chance one is visibly sick.
      if (route) addVehicle(w, 'car', route, d.id, to, null, w.rng.next() < (2 * (p.sick - p.confirmed)) / people, false);
    }
    st.driveCarry.set(key, Math.min(carry, 1));
  }
}

/** With no trust left, people panic and flee by the carload into the districts around, past any border but barricades. */
function flee(w: World, d: District, dt: number): void {
  const st = w.transport;
  const m = w.measures.byDistrict[d.id];
  const away = d.neighbours.filter((n) => w.measures.byDistrict[n].fortifiedAt === null);
  if (!m.panicking || m.fortifiedAt !== null || away.length === 0) {
    st.panicCarry[d.id] = 0;
    return;
  }
  st.panicCarry[d.id] += dt / TRANSPORT.panic.everySeconds;
  if (st.panicCarry[d.id] < 1) return;
  st.panicCarry[d.id] -= 1;
  const from = homeToLeave(w, d);
  const to = w.rng.pick(away);
  const route = roadBetween(w, d.id, to);
  if (!from || !route) return;
  const load = takeAboard(w, from, Math.round(w.rng.range(...TRANSPORT.panic.people)));
  addVehicle(w, 'car', route, d.id, to, load, load.ill.length > 0, true);
  st.fled += load.healthy + load.infected + load.ill.length;
}

/** While a quarantine has lost the people's trust, a carload gets out now and then, taking whatever it carries with it. */
function breakOut(w: World, d: District, dt: number): void {
  const st = w.transport;
  if (!isSealedOrdered(w, d) || trustOf(w, d) >= TRANSPORT.breakout.trustBelow || d.neighbours.length === 0) {
    st.breakoutCarry[d.id] = 0;
    return;
  }
  st.breakoutCarry[d.id] += dt / TRANSPORT.breakout.everySeconds;
  if (st.breakoutCarry[d.id] < 1) return;
  st.breakoutCarry[d.id] -= 1;
  const from = homeToLeave(w, d);
  const to = w.rng.pick(d.neighbours);
  const route = roadBetween(w, d.id, to);
  if (!from || !route) return;
  const load = takeAboard(w, from, Math.round(w.rng.range(...TRANSPORT.breakout.people)));
  addVehicle(w, 'car', route, d.id, to, load, load.ill.length > 0, true);
  st.breakouts++;
  w.say('breakout', 'warn', `A carload broke out of the quarantine in ${d.name}, heading for ${w.city.districts[to].name}. Authority there is too low to hold it.`, from, d.id);
}

/** People from a home get in, picked at random: whoever they are, healthy, hidden infected or sick. */
function takeAboard(w: World, h: Home, n: number): Load {
  const load: Load = { healthy: 0, infected: 0, ill: [] };
  for (let k = 0; k < n; k++) {
    const total = headcount(h);
    if (total === 0) break;
    const r = w.rng.next() * total;
    if (r < h.residents) {
      h.residents--;
      load.healthy++;
    } else if (r < h.residents + h.infected) {
      h.infected--;
      load.infected++;
    } else load.ill.push(...h.ill.splice(0, 1));
  }
  return load;
}

function addVehicle(w: World, kind: VehicleKind, route: Point[], from: number, to: number, load: Load | null, sickAboard: boolean, breakout: boolean, line = -1): Vehicle {
  const v: Vehicle = { id: w.newId(), x: route[0].x, y: route[0].y, dead: false, kind, line, route, at: 1, heading: 0, from, to, load, sickAboard, breakout, checked: false, confirmed: false, dwell: 0, leaving: false };
  w.transport.vehicles.push(v);
  return v;
}

const SPEED: Record<VehicleKind, number> = { car: TRANSPORT.drive.speed, bus: TRANSPORT.arrivals.busSpeed, train: TRANSPORT.arrivals.trainSpeed };

function moveVehicles(w: World, dt: number): void {
  const st = w.transport;
  for (const v of st.vehicles) {
    if (v.kind === 'car' && !v.breakout && (isCutOff(w, w.city.districts[v.from]) || isCutOff(w, w.city.districts[v.to]))) {
      v.dead = true;
      continue;
    }
    if (v.dwell > 0) {
      v.dwell -= dt;
      if (v.dwell <= 0) {
        v.route = [...v.route].reverse();
        v.at = 1;
        v.leaving = true;
      }
      continue;
    }
    followRoute(v, SPEED[v.kind] * dt);
    if (v.at >= v.route.length) reachEnd(w, v);
  }
  st.vehicles = st.vehicles.filter((v) => !v.dead);
}

function reachEnd(w: World, v: Vehicle): void {
  if (v.kind === 'car') {
    if (v.load) alight(w, v.to, v, v.load);
    v.dead = true;
    return;
  }
  if (v.leaving) {
    v.dead = true;
    return;
  }
  const s = w.transport.stations[v.line];
  if (isStationShut(w, v.line)) {
    // Turned back at a station that is shut: it heads straight out again.
    s.inbound = false;
    v.dwell = 1e-6;
    return;
  }
  // It waits at the platform until the station sends it on its way.
  v.dwell = Infinity;
  atPlatform(w, v.line);
}

/** People off a vehicle go to the homes nearest where it stopped. */
function alight(w: World, district: number, at: Point, load: Load): void {
  const homes = w.transport.homesBy[district]
    .map((id) => w.city.homes[id])
    .filter((h) => !h.breached)
    .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
    .slice(0, TRANSPORT.arrivals.homesNearStop);
  if (homes.length === 0) return;
  for (let k = 0; k < load.healthy; k++) w.rng.pick(homes).residents++;
  for (let k = 0; k < load.infected; k++) w.rng.pick(homes).infected++;
  for (const ill of load.ill) w.rng.pick(homes).ill.push(ill);
}

/** How long a bus or train takes along its route from the edge of the map to the stop. */
const travelSeconds = (line: Line) => {
  let m = 0;
  for (let k = 1; k < line.route.length; k++) m += Math.hypot(line.route[k].x - line.route[k - 1].x, line.route[k].y - line.route[k - 1].y);
  return line.kind === 'tube' ? 0 : m / SPEED[line.kind];
};

/** Each station on its own timetable: a service comes in, people get off and on, and it leaves. */
function runStation(w: World, id: number, dt: number): void {
  const spec = TRANSPORT.stations;
  const st = w.transport;
  const s = st.stations[id];
  const line = st.lines[id];
  const d = w.city.districts[line.district];
  const m = w.measures.byDistrict[d.id];
  const quarantined = closedByQuarantine(w, id);
  if (s.mode === 'closed' && !quarantined) {
    const ignored = m.trust < spec.ignoreBelow;
    if (ignored && !s.ignored) w.say('station', 'danger', `People in ${d.name} have stopped heeding the closure of ${line.name}: services are running again, and everyone who was waiting will board`, line.stop, d.id);
    s.ignored = ignored;
  } else s.ignored = false;
  const shut = isStationShut(w, id);
  if (quarantined && s.waiting.length > 0) {
    // Sent home by the quarantine.
    for (const p of s.waiting) goHome(w, p);
    s.waiting = [];
  }
  if (s.boarding) {
    if (shut) {
      // Closed with people aboard: they get off and wait. Quarantined: they go home.
      if (!quarantined) s.waiting.push(...s.boarding);
      else for (const p of s.boarding) goHome(w, p);
      s.boarding = null;
      s.screened = false;
      leave(w, id);
      s.nextAt = spaced(w, id, w.t + w.rng.range(...spec.everySeconds));
    } else if (w.t >= s.departsAt) depart(w, id);
    return;
  }
  if (shut) {
    // Closed, travellers still come and wait on the platform for a service that does not run.
    if (!quarantined && w.t >= s.nextAt) {
      s.waiting.push(...travellers(w, id));
      s.nextAt = spaced(w, id, w.t + w.rng.range(...spec.everySeconds));
    }
    crowd(w, s, dt);
    return;
  }
  if (line.kind === 'tube') {
    if (w.t >= s.nextAt) atPlatform(w, id);
    return;
  }
  if (!s.inbound && w.t >= s.nextAt - travelSeconds(line)) {
    s.inbound = true;
    addVehicle(w, line.kind, line.route, -1, line.district, null, false, false, id);
  }
}

/** A crowd stranded on a platform: those carrying it pass it to the others waiting with them. */
function crowd(w: World, s: Station, dt: number): void {
  const carriers = s.waiting.filter((p) => p.hidden || p.ill !== null).length;
  if (carriers === 0) return;
  for (const p of s.waiting) {
    if (p.hidden || p.ill !== null) continue;
    if (w.rng.next() < 1 - Math.exp(-TRANSPORT.stations.crowdContact * carriers * dt)) p.hidden = true;
  }
}

/** A service at the platform: people from outside get off, healthy, and those leaving get on. */
function atPlatform(w: World, id: number): void {
  const spec = TRANSPORT.stations;
  const st = w.transport;
  const s = st.stations[id];
  const line = st.lines[id];
  s.inbound = false;
  const n = Math.round(w.rng.range(...spec.passengers));
  alight(w, line.district, line.stop, { healthy: n, infected: 0, ill: [] });
  st.arrived += n;
  st.arrivals++;
  if (line.kind === 'tube') comeUp(w, line, n);
  board(w, id);
}

/**
 * People from around the station set off to travel: most from its own district, the rest from next
 * door. The confirmed are isolated and households that called in sick stay home; the unwell travel
 * less than most.
 */
function travellers(w: World, id: number): Passenger[] {
  const spec = TRANSPORT.stations;
  const line = w.transport.lines[id];
  const d = w.city.districts[line.district];
  const near = d.neighbours.filter((n) => !isCutOff(w, w.city.districts[n]));
  const reported = new Set(w.infection.reported);
  const travelling = (h: Home) => !h.breached && !h.traced && !reported.has(h.id) && confirmedIn(h) === 0;
  const want = Math.round(w.rng.range(...spec.passengers) * contactFactor(w, d));
  const out: Passenger[] = [];
  for (let k = 0; k < want; k++) {
    const from = near.length > 0 && w.rng.next() < spec.fromNeighbours ? w.rng.pick(near) : d.id;
    const home = pickTraveller(w, from, travelling);
    if (home) out.push(takeOne(w, home));
  }
  return out;
}

/**
 * Everyone waiting gets on, then the new travellers. A departure carrying people from where cases
 * are known, or someone visibly sick, asks for a decision: screen it, hold the sick, or let it go.
 */
function board(w: World, id: number): void {
  const spec = TRANSPORT.stations;
  const st = w.transport;
  const s = st.stations[id];
  const line = st.lines[id];
  const aboard = [...s.waiting, ...travellers(w, id)];
  s.waiting = [];
  s.boarding = aboard;
  s.screened = false;
  s.departsAt = w.t + spec.dwellSeconds;
  const sick = aboard.filter((p) => p.ill !== null).length;
  const v = vehicleAt(w, id);
  if (v) v.sickAboard = sick > 0;
  const risky = fromKnownCases(w, aboard);
  s.risky = sick > 0 || risky.count > 0;
  if (!s.risky) return;
  const what = line.kind === 'bus' ? 'bus' : 'train';
  const why = [sick ? `${sick} visibly sick` : '', risky.count ? `${risky.count} from ${risky.places}, where cases are known` : ''].filter(Boolean).join('; ');
  w.say('boarding', 'danger', `${line.name}: ${aboard.length} boarding the ${what}, leaving in ${spec.dwellSeconds}s. ${why}.`, line.stop, line.district);
}

/** How many aboard come from districts where cases are known, and where. */
function fromKnownCases(w: World, aboard: Passenger[]): { count: number; places: string } {
  const known = new Map<number, number>();
  for (const p of aboard) {
    const d = w.city.homes[p.home].district;
    if (!knownCases(w, w.city.districts[d])) continue;
    known.set(d, (known.get(d) ?? 0) + 1);
  }
  const names = [...known.keys()].map((d) => w.city.districts[d].name);
  const places = names.length > 2 ? `${names.slice(0, 2).join(', ')} and others` : names.join(' and ');
  return { count: [...known.values()].reduce((a, b) => a + b, 0), places };
}

/**
 * Screens one departure: a test team checks everyone aboard, turning back all the visibly sick and
 * most of those carrying it unseen. It holds the departure a while, and the team is busy until it
 * leaves.
 */
export function screenDeparture(w: World, id: number): boolean {
  const spec = TRANSPORT.stations;
  const s = w.transport.stations[id];
  const line = w.transport.lines[id];
  if (!s?.boarding || s.screened || !virusIdentified(w)) return false;
  if (testTeamsFree(w) === 0) {
    w.note('station', 'Every test team is busy: lift testing somewhere to free one');
    return false;
  }
  s.screened = true;
  const kept: Passenger[] = [];
  let found = 0;
  for (const p of s.boarding) {
    if (p.ill !== null || p.hidden) {
      isolate(w, p);
      found++;
    } else kept.push(p);
  }
  s.boarding = kept;
  s.caught += found;
  s.departsAt = Math.max(s.departsAt, w.t) + spec.screenSeconds / cureMod(w, 'screening');
  const v = vehicleAt(w, id);
  if (v) v.sickAboard = false;
  w.note('station', `A test team is screening the departure at ${line.name}: ${found ? `${found} found carrying it and isolated` : 'nobody found so far'}`, line.stop, line.district);
  return true;
}

/** Opens a station, or closes it: closing costs trust at once and strands travellers, who wait for it to open. */
export function setStationMode(w: World, id: number, mode: StationMode): boolean {
  const s = w.transport.stations[id];
  const line = w.transport.lines[id];
  if (!s || s.mode === mode) return false;
  s.mode = mode;
  if (mode === 'closed') {
    const m = w.measures.byDistrict[line.district];
    m.trust = Math.max(0, m.trust - TRANSPORT.stations.closeTrustAtOnce);
    // Closing it is the decision about the departure waiting there: nobody aboard leaves.
    s.risky = false;
  } else s.ignored = false;
  w.note('station', `${line.name} is ${mode === 'open' ? 'open again' : 'closed: travellers will wait on the platform'}`, line.stop, line.district);
  return true;
}

/** A home to take a traveller from, likelier the more live there; the visibly sick go out less. */
function pickTraveller(w: World, district: number, ok: (h: Home) => boolean): Home | undefined {
  const weight = (h: Home) => (ok(h) ? h.residents + h.infected + (h.ill.length - confirmedIn(h)) * TRANSPORT.stations.unwellTravel : 0);
  const homes = w.transport.homesBy[district];
  let total = 0;
  for (const i of homes) total += weight(w.city.homes[i]);
  if (total <= 0) return undefined;
  let r = w.rng.next() * total;
  for (const i of homes) {
    r -= weight(w.city.homes[i]);
    if (r < 0) return w.city.homes[i];
  }
  return undefined;
}

function takeOne(w: World, h: Home): Passenger {
  const unwell = (h.ill.length - confirmedIn(h)) * TRANSPORT.stations.unwellTravel;
  const r = w.rng.next() * (h.residents + h.infected + unwell);
  if (r < h.residents) {
    h.residents--;
    return { home: h.id, ill: null, hidden: false };
  }
  if (r < h.residents + h.infected) {
    h.infected--;
    return { home: h.id, ill: null, hidden: true };
  }
  const k = h.ill.findIndex((i) => !i.confirmed);
  const [ill] = h.ill.splice(k, 1);
  return { home: h.id, ill, hidden: false };
}

function goHome(w: World, p: Passenger): void {
  const h = w.city.homes[p.home];
  if (p.ill) h.ill.push(p.ill);
  else if (p.hidden) h.infected++;
  else h.residents++;
}

/** A passenger found carrying it: tested, isolated, and counted as found in their district. */
function isolate(w: World, p: Passenger): void {
  const h = w.city.homes[p.home];
  w.infection.byDistrict[h.district].found++;
  w.testing.positives++;
  w.testing.positivesAt.push({ x: h.x, y: h.y, t: w.t });
}

/** Takes the visibly sick off a departure and back home, confirmed; it leaves a little later. False if nobody is aboard to take off. */
export function holdDeparture(w: World, id: number): boolean {
  const spec = TRANSPORT.stations;
  const s = w.transport.stations[id];
  const line = w.transport.lines[id];
  if (!s?.boarding) return false;
  const sick = s.boarding.filter((p) => p.ill !== null);
  if (sick.length === 0) {
    w.note('station', `Nobody visibly sick is aboard at ${line.name}`, line.stop, line.district);
    return false;
  }
  s.boarding = s.boarding.filter((p) => p.ill === null);
  for (const p of sick) {
    (p.ill as Illness).confirmed = true;
    goHome(w, p);
  }
  s.caught += sick.length;
  s.departsAt = Math.max(s.departsAt, w.t + spec.holdSeconds);
  const m = w.measures.byDistrict[line.district];
  m.trust = Math.max(0, m.trust - spec.holdTrust);
  const v = vehicleAt(w, id);
  if (v) v.sickAboard = false;
  w.note('station', `Held at ${line.name}: ${sick.length} sick taken off and home, confirmed`, line.stop, line.district);
  return true;
}

/**
 * The first time from `at` that a station's next service can be due without making more than
 * `perMinute` services due within any minute across the city: later ones wait their turn.
 */
export function spaced(w: World, id: number, at: number): number {
  const { perMinute, stepSeconds } = TRANSPORT.stations.spacing;
  const others = w.transport.stations.filter((_, k) => k !== id).map((s) => s.nextAt).filter((t) => Number.isFinite(t));
  for (let t = at; ; t += stepSeconds) {
    const near = others.filter((o) => Math.abs(o - t) < 60).sort((a, b) => a - b);
    // Every minute-long window holding t must hold fewer than perMinute of the others.
    const crowded = near.some((o, k) => {
      const window = near.slice(k, k + perMinute);
      return window.length === perMinute && Math.max(window[window.length - 1], t) - Math.min(o, t) < 60;
    });
    if (!crowded) return t;
  }
}

/** The service leaves. With anyone aboard carrying it, the virus is out of the city. */
function depart(w: World, id: number): void {
  const spec = TRANSPORT.stations;
  const st = w.transport;
  const s = st.stations[id];
  const aboard = s.boarding ?? [];
  s.boarding = null;
  s.screened = false;
  s.risky = false;
  s.nextAt = spaced(w, id, w.t + w.rng.range(...spec.everySeconds));
  leave(w, id);
  const carriers = aboard.filter((p) => p.hidden || p.ill !== null).length;
  if (carriers > 0 && !st.escaped) st.escaped = { line: id, carriers };
  st.departed += aboard.length;
  s.departures++;
  w.measures.funds += spec.departureFunds;
}

function vehicleAt(w: World, id: number): Vehicle | undefined {
  return w.transport.vehicles.find((v) => v.line === id && !v.leaving && v.dwell > 0);
}

function leave(w: World, id: number): void {
  const v = vehicleAt(w, id);
  if (v) v.dwell = 1e-6;
}

/** Passengers coming up out of an underground station, on foot to the homes nearby. */
function comeUp(w: World, line: Line, n: number): void {
  const door = w.grid.nearestOpen(w.grid.cellAt(line.stop.x, line.stop.y), 15);
  if (door < 0) return;
  const from = { x: line.stop.x, y: line.stop.y, doors: [door] };
  for (let k = 0; k < n && w.transport.walkers.length < TRANSPORT.walk.max; k++) {
    const to = homeNear(w, line.district, from, TRANSPORT.walk.rangeM);
    if (to) walk(w, line.district, from, to, false);
  }
}

/** A quarantine that has taken hold, whether or not trust still holds it. */
const isSealedOrdered = (w: World, d: District) => w.measures.byDistrict[d.id].quarantine && w.measures.byDistrict[d.id].sealedAt !== null;
