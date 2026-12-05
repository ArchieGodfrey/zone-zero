import type { Feature } from '../../core/feature.ts';
import { walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { headcount, peopleIn } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { contactFactor, isSealed, trustOf } from '../measures/queries.ts';
import { virusMod } from '../virus/queries.ts';
import { TRANSPORT } from './config.ts';
import { findLines } from './lines.ts';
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
      nextArrivalAt: TRANSPORT.arrivals.firstAt,
      arrivals: 0,
      arrived: 0,
      imported: 0,
      breakoutCarry: w.city.districts.map(() => 0),
      breakouts: 0,
    };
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

function setOutOnFoot(w: World, d: District, dt: number): void {
  const st = w.transport;
  const p = peopleIn(w, d);
  const people = p.healthy + p.infected + p.sick;
  st.walkCarry[d.id] += ((TRANSPORT.walk.perThousand * people * contactFactor(w, d)) / 1000) * dt;
  while (st.walkCarry[d.id] >= 1) {
    st.walkCarry[d.id] -= 1;
    if (st.walkers.length >= TRANSPORT.walk.max) continue;
    const from = homeToLeave(w, d);
    if (!from) continue;
    const to = homeNear(w, d.id, from, TRANSPORT.walk.rangeM);
    if (to) walk(w, d.id, from, to, w.rng.next() < from.ill.length / Math.max(1, headcount(from)));
  }
}

function walk(w: World, district: number, from: Point & { doors: number[] }, to: { doors: number[] }, sick: boolean): void {
  const a = from.doors[0];
  const path = findPath(w.grid, a, to.doors[0], false);
  if (!path || path.length === 0) return;
  w.transport.walkers.push({ id: w.newId(), x: w.grid.centreX(a), y: w.grid.centreY(a), dead: false, district, path, pathAt: 0, heading: 0, sick });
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
  if (isSealed(w, d)) return;
  const p = peopleIn(w, d);
  const people = p.healthy + p.infected + p.sick;
  if (people === 0) return;
  const rate = (TRANSPORT.drive.perThousand * people * contactFactor(w, d)) / 1000;
  for (const to of d.neighbours) {
    if (isSealed(w, w.city.districts[to])) continue;
    const key = `${d.id},${to}`;
    let carry = (st.driveCarry.get(key) ?? 0) + rate * dt;
    while (carry >= 1) {
      carry -= 1;
      const cars = st.vehicles.filter((v) => v.kind === 'car').length;
      const route = cars < TRANSPORT.drive.max ? roadBetween(w, d.id, to) : null;
      // A car carries a couple of people: the chance one is visibly sick.
      if (route) addVehicle(w, 'car', route, d.id, to, null, w.rng.next() < (2 * p.sick) / people, false);
    }
    st.driveCarry.set(key, Math.min(carry, 1));
  }
}

/** While a quarantine has lost the people's trust, a carload gets out now and then, taking whatever it carries with it. */
function breakOut(w: World, d: District, dt: number): void {
  const st = w.transport;
  if (!w.measures.byDistrict[d.id].quarantine || trustOf(w, d) >= TRANSPORT.breakout.trustBelow || d.neighbours.length === 0) {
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

function addVehicle(w: World, kind: VehicleKind, route: Point[], from: number, to: number, load: Load | null, sickAboard: boolean, breakout: boolean): Vehicle {
  const v: Vehicle = { id: w.newId(), x: route[0].x, y: route[0].y, dead: false, kind, route, at: 1, heading: 0, from, to, load, sickAboard, breakout, dwell: 0, leaving: false };
  w.transport.vehicles.push(v);
  return v;
}

const SPEED: Record<VehicleKind, number> = { car: TRANSPORT.drive.speed, bus: TRANSPORT.arrivals.busSpeed, train: TRANSPORT.arrivals.trainSpeed };

function moveVehicles(w: World, dt: number): void {
  const st = w.transport;
  for (const v of st.vehicles) {
    if (v.kind === 'car' && !v.breakout && (isSealed(w, w.city.districts[v.from]) || isSealed(w, w.city.districts[v.to]))) {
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
    let step = SPEED[v.kind] * dt;
    while (step > 0 && v.at < v.route.length) {
      const next = v.route[v.at];
      const d = Math.hypot(next.x - v.x, next.y - v.y);
      if (d > 1e-6) v.heading = Math.atan2(next.y - v.y, next.x - v.x);
      if (d <= step) {
        v.x = next.x;
        v.y = next.y;
        v.at++;
        step -= d;
      } else {
        v.x += ((next.x - v.x) / d) * step;
        v.y += ((next.y - v.y) / d) * step;
        step = 0;
      }
    }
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
  const open = st.lines.filter((l) => !isSealed(w, w.city.districts[l.district]));
  if (open.length === 0) {
    w.say('arrival', 'info', `The ${chosen.kind === 'bus' ? 'bus' : 'train'} from outside was turned away: every stop is under quarantine`);
    return;
  }
  const line = open.includes(chosen) ? chosen : open.reduce((a, b) => (Math.hypot(b.stop.x - chosen.stop.x, b.stop.y - chosen.stop.y) < Math.hypot(a.stop.x - chosen.stop.x, a.stop.y - chosen.stop.y) ? b : a));
  const d = w.city.districts[line.district];
  if (line !== chosen) w.say('arrival', 'info', `${chosen.name} is under quarantine: the passengers came in at ${line.name} instead`, line.stop, d.id);
  const share = Math.min(spec.maxShare, (spec.infectedShare + (spec.sharePerMinute * w.t) / 60) * virusMod(w, 'contact'));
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
  addVehicle(w, line.kind, line.route, -1, line.district, load, false, false);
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

/** The street route between the middles of two neighbouring districts, found once and kept. */
function roadBetween(w: World, a: number, b: number): Point[] | null {
  const key = `${a},${b}`;
  const known = w.transport.roads.get(key);
  if (known !== undefined) return known;
  const hub = (id: number) => {
    const d = w.city.districts[id];
    return w.grid.nearestOpen(w.grid.cellAt(d.x, d.y), 15);
  };
  const from = hub(a);
  const to = hub(b);
  const cells = from >= 0 && to >= 0 ? findPath(w.grid, from, to, false) : null;
  const route = cells && cells.length > 0 ? [from, ...cells].map((c) => ({ x: w.grid.centreX(c), y: w.grid.centreY(c) })) : null;
  w.transport.roads.set(key, route);
  return route;
}
