import type { Feature } from '../../core/feature.ts';
import { followRoute, walkPath } from '../../core/movement.ts';
import { SHORT_TRIP, findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { confirmedIn, headcount, peopleIn } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { contactFactor, isCutOff, isSealed, trustOf } from '../measures/queries.ts';
import { virusMod } from '../virus/queries.ts';
import { TRANSPORT } from './config.ts';
import { findLines } from './lines.ts';
import { roadBetween } from './api.ts';
import type { Line, Load, Vehicle, VehicleKind } from './types.ts';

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
      nextArrivalAt: TRANSPORT.arrivals.firstAt,
      arrivals: 0,
      arrived: 0,
      imported: 0,
      breakoutCarry: w.city.districts.map(() => 0),
      breakouts: 0,
    };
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
    }
    if (w.t >= w.transport.nextArrivalAt) arrive(w);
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
  w.say('breakout', 'warn', `A carload broke out of the quarantine in ${d.name}, heading for ${w.city.districts[to].name}. Trust there is too low to hold it.`, from, d.id);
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
  const d = w.city.districts[v.to];
  if (v.load && isSealed(w, d)) w.say('arrival', 'info', `The ${v.kind} into ${d.name} was turned back at the quarantine`, v, d.id);
  else if (v.load) {
    alight(w, v.to, v, v.load);
    w.transport.arrived += v.load.healthy + v.load.infected + v.load.ill.length;
    w.transport.imported += v.load.infected;
  }
  v.load = null;
  v.dwell = TRANSPORT.arrivals.dwellSeconds;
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

/** A bus or train comes in from outside; a quarantined stop sends it on to the next one open. */
function arrive(w: World): void {
  const st = w.transport;
  const spec = TRANSPORT.arrivals;
  st.nextArrivalAt = w.t + w.rng.range(...spec.everySeconds);
  if (st.lines.length === 0) return;
  const chosen = w.rng.pick(st.lines);
  const open = st.lines.filter((l) => !isCutOff(w, w.city.districts[l.district]));
  if (open.length === 0) {
    w.say('arrival', 'info', `The ${chosen.kind === 'bus' ? 'bus' : 'train'} from outside was turned away: every stop is closed off`);
    return;
  }
  const line = open.includes(chosen) ? chosen : open.reduce((a, b) => (Math.hypot(b.stop.x - chosen.stop.x, b.stop.y - chosen.stop.y) < Math.hypot(a.stop.x - chosen.stop.x, a.stop.y - chosen.stop.y) ? b : a));
  const d = w.city.districts[line.district];
  if (line !== chosen) w.say('arrival', 'info', `${chosen.name} is under quarantine: the passengers came in at ${line.name} instead`, line.stop, d.id);
  const since = w.t - spec.cleanSeconds;
  const share = since < 0 ? 0 : Math.min(spec.maxShare, (spec.infectedShare + (spec.sharePerMinute * since) / 60) * virusMod(w, 'contact'));
  const n = Math.round(w.rng.range(...spec.passengers));
  const load: Load = { healthy: 0, infected: 0, ill: [] };
  for (let k = 0; k < n; k++) {
    if (w.rng.next() < share) load.infected++;
    else load.healthy++;
  }
  st.arrivals++;
  if (st.arrivals === 1) w.say('arrival', 'info', `People are arriving from outside the city at ${line.name}, in ${d.name}. Some may carry it without knowing.`, line.stop, d.id);
  if (line.kind === 'tube') {
    alight(w, line.district, line.stop, load);
    st.arrived += n;
    st.imported += load.infected;
    comeUp(w, line, n);
    return;
  }
  addVehicle(w, line.kind, line.route, -1, line.district, load, false, false, st.lines.indexOf(line));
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
