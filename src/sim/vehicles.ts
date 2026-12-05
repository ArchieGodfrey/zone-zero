import { CAR_AMMO, FUEL_TANK } from './config.ts';
import { reportOutbreak } from './outbreaks.ts';
import { ROAD } from '../map/grid.ts';
import { NIGHT, VEHICLES, type VehicleKind } from './config.ts';
import { fire, killZombie } from './combat.ts';
import { orderDefend } from './squads.ts';
import { walkPath } from './movement.ts';
import { findDrivePath } from './pathfind.ts';
import { wardAt, wardRadius } from './wards.ts';
import type { Point, Squad, Vehicle, World, Zombie } from './world.ts';

export const VEHICLE_TEXT: Record<VehicleKind, { name: string; effect: string }> = {
  car: {
    name: 'Patrol car',
    effect: 'Fast and far-sighted: patrols every street of the district you send it to, and collects finds. Its two officers stop to shoot zombies within 18 m, using your ammo. Burns fuel.',
  },
  apc: {
    name: 'Armoured carrier',
    effect: 'Comes with a squad aboard and drives it where you click. Heavily armoured: it ploughs through zombies with barely a scratch.',
  },
  van: {
    name: 'Squad van',
    effect: 'Comes with a squad aboard and drives it to the spot you click, where the squad gets off to hold it and the van waits beside them. Back at base, it carries newly recruited squads to their posts; right-click a squad to pick it up. Burns fuel.',
  },
  lorry: { name: 'Supply lorry', effect: 'Moves supplies between buildings by itself, to wherever is running short. Set priorities and routes from a building\'s Supplies tab. Unarmed.' },
};

export function createVehicle(w: World, kind: VehicleKind, at: Point): Vehicle {
  const cell = w.grid.nearestOpen(w.grid.cellAt(at.x, at.y), 10);
  const v: Vehicle = {
    id: w.newId(),
    kind,
    x: w.grid.centreX(cell),
    y: w.grid.centreY(cell),
    hp: VEHICLES[kind].hp,
    state: 'idle',
    path: null,
    pathIndex: 0,
    pickup: null,
    post: null,
    queue: [],
    fuel: FUEL_TANK,
    ammo: kind === 'car' ? CAR_AMMO : 0,
    job: null,
    escort: -1,
    scouting: false,
    escortTimer: 0,
    patrolRadius: VEHICLES.car.patrolRadius,
    pause: 0,
    engage: true,
    arrival: 'patrol',
    cargo: null,
    liftFrom: -1,
    dropAt: null,
    collect: -1,
    gunCooldown: 0,
    passengers: 0,
    carriers: [],
    boardCarry: 0,
    stranded: false,
    heading: 0,
    vx: 0,
    vy: 0,
    lastHitAt: -Infinity,
    dead: false,
  };
  w.vehicles.push(v);
  return v;
}

/**
 * Cars drive to the spot and then patrol the streets around it; buses start collecting people
 * there and keep shuttling until it is empty.
 */
export function orderVehicle(w: World, v: Vehicle, x: number, y: number): boolean {
  const goal = w.grid.nearestOpen(w.grid.cellAt(x, y), 6);
  if (goal < 0 || !route(w, v, goal)) return false;
  const spot = { x: w.grid.centreX(goal), y: w.grid.centreY(goal) };
  v.state = 'driving';
  v.pickup = null;
  // A patrol car takes on the whole district it is sent to: its streets, end to end.
  const ward = v.kind === 'car' ? wardAt(w, spot) : undefined;
  if (ward) v.patrolRadius = wardRadius(ward);
  v.post = v.kind === 'car' ? spot : null;
  v.dropAt = CARRIERS.has(v.kind) && v.cargo ? spot : null;
  v.liftFrom = -1;
  v.collect = -1;
  return true;
}

/** Sends an empty van to collect a squad, which waits where it is. */
export function orderCollect(w: World, v: Vehicle, squad: Squad): boolean {
  if (!CARRIERS.has(v.kind) || v.cargo || squad.dead) return false;
  const goal = w.grid.nearestOpen(w.grid.cellAt(squad.x, squad.y), 6);
  if (goal < 0 || !route(w, v, goal)) return false;
  orderDefend(w, squad, squad.x, squad.y);
  v.state = 'driving';
  v.collect = squad.id;
  v.dropAt = null;
  return true;
}

/** Takes a squad aboard straight away, e.g. one just recruited at the base the van is parked at. */
export function board(w: World, v: Vehicle, squad: Squad): void {
  w.squads = w.squads.filter((s) => s !== squad);
  squad.path = null;
  v.cargo = squad;
}

export function damageVehicle(w: World, v: Vehicle): void {
  v.hp -= 1;
  v.lastHitAt = w.t;
  if (v.hp > 0) return;
  v.dead = true;
  if (v.cargo) dismount(w, v, null);
  // Everyone on board scatters; carriers among them are still carrying it.
  for (let i = 0; i < v.passengers; i++) {
    const c = w.spawnCivilian(v.x + w.rng.range(-2, 2), v.y + w.rng.range(-2, 2), 'flee');
    if (i < v.carriers.length) c.incubation = v.carriers[i];
  }
  w.say('squad-overrun', 'danger', `A ${VEHICLE_TEXT[v.kind].name.toLowerCase()} was overrun ${w.places.describe(v.x, v.y)}`, v);
}

export function updateVehicles(w: World, dt: number): void {
  for (const v of w.vehicles) {
    if (v.dead) continue;
    const ox = v.x;
    const oy = v.y;
    tickCarriers(w, v, dt);
    if (v.queue.length > 0 && v.path === null && (v.state === 'idle' || v.state === 'patrolling')) {
      const next = v.queue.shift() as Point;
      orderVehicle(w, v, next.x, next.y);
    }
    act(w, v, dt);
    v.vx = (v.x - ox) / dt;
    v.vy = (v.y - oy) / dt;
    if (v.vx !== 0 || v.vy !== 0) v.heading = Math.atan2(v.vy, v.vx);
  }
}

function act(w: World, v: Vehicle, dt: number): void {
  const spec = VEHICLES[v.kind];
  const cell = w.grid.cellAt(v.x, v.y);
  // A patrol car stops to fight anything that gets close.
  if (v.kind === 'car' && shoot(w, v, dt)) return;
  const moving = v.state === 'driving' || v.state === 'evacuating' || (v.state === 'patrolling' && v.path !== null);
  if (moving) {
    const burn = spec.fuelPerSec * dt;
    if (v.fuel < burn) {
      if (!v.stranded) w.say('info', 'warn', `A ${VEHICLE_TEXT[v.kind].name.toLowerCase()} has run out of fuel: a lorry will bring some`, v);
      v.stranded = true;
      return;
    }
    v.stranded = false;
    v.fuel -= burn;
    const arrived = walkPath(w, v, spec.speed * dt, cell, false);
    if (v.kind === 'car' || v.kind === 'apc') ram(w, v);
    if (v.dead || !arrived) return;
    if (v.state === 'patrolling') {
      v.pause = VEHICLES.car.patrolPause;
      return;
    }
  }

  switch (v.state) {
    case 'driving':
      if (CARRIERS.has(v.kind)) {
        arriveVan(w, v);
        return;
      }
      v.state = v.post && v.arrival === 'patrol' ? 'patrolling' : 'idle';
      v.pause = VEHICLES.car.patrolPause;
      return;
    case 'patrolling':
      patrol(w, v, dt);
      return;
  }
}

/** A moving patrol car runs down any zombie in its way, taking damage for each. */
function ram(w: World, v: Vehicle): void {
  const { reach } = VEHICLES.car.ram;
  const damage = v.kind === 'apc' ? VEHICLES.apc.ramDamage : VEHICLES.car.ram.damage;
  const hit: Zombie[] = [];
  w.zombieHash.forEachWithin(v.x, v.y, reach, (z) => {
    if (!z.dead) hit.push(z);
  });
  for (const z of hit) {
    killZombie(w, z);
    v.hp -= damage;
    v.lastHitAt = w.t;
    if (v.hp <= 0) {
      v.hp = 1;
      damageVehicle(w, v);
      return;
    }
  }
}

function shoot(w: World, v: Vehicle, dt: number): boolean {
  const gun = VEHICLES.car.gun;
  v.gunCooldown -= dt;
  if (v.ammo < 1 || (!v.engage && v.state === 'driving')) return false;
  const target = w.zombieHash.nearest(v.x, v.y, gun.range, (z) => !z.dead && (!z.camo || z.visible));
  if (!target) return false;
  if (v.gunCooldown <= 0) {
    v.ammo -= 1;
    fire(w, v.x, v.y, target, gun.accuracy + w.mods.squadAccuracy - NIGHT.squadAccuracy * w.dark);
    v.gunCooldown = gun.reload;
  }
  return true;
}

/** Vehicles that carry a squad: it gets off where they're sent. */
const CARRIERS = new Set<VehicleKind>(['van', 'apc']);
export const carries = (v: Vehicle) => CARRIERS.has(v.kind);

/** At the end of a van's drive: drop its squad, or collect the one it came for, then head back. */
function arriveVan(w: World, v: Vehicle): void {
  v.state = 'idle';
  if (v.cargo && v.dropAt) {
    // The squad holds the spot; the van waits beside it, ready to move them on.
    dismount(w, v, v.dropAt);
    return;
  }
  if (v.collect < 0) return;
  const squad = w.squads.find((s) => s.id === v.collect && !s.dead);
  v.collect = -1;
  if (!squad) return;
  if (Math.hypot(squad.x - v.x, squad.y - v.y) <= VEHICLES.van.boardRange) {
    board(w, v, squad);
    w.say('info', 'good', 'Squad aboard the van: right-click where to take it', v);
  } else {
    orderCollect(w, v, squad);
  }
}

/** The squad aboard gets off beside the van and walks to its post (or holds there if `post` is null). */
function dismount(w: World, v: Vehicle, post: Point | null): void {
  const squad = v.cargo;
  if (!squad) return;
  v.cargo = null;
  v.dropAt = null;
  squad.x = v.x;
  squad.y = v.y;
  w.squads.push(squad);
  orderDefend(w, squad, post?.x ?? v.x, post?.y ?? v.y);
}

const PATROL_TRIES = 8;

/** Pauses at each stop, then drives to another street within the patrol radius of its post. */
function patrol(w: World, v: Vehicle, dt: number): void {
  if (!v.post) {
    v.state = 'idle';
    return;
  }
  v.pause -= dt;
  if (v.pause > 0) return;
  const r = v.patrolRadius;
  // Stops stay inside the district the car was sent to.
  const district = w.wardOf ? w.wardOf[w.grid.cellAt(v.post.x, v.post.y)] : -1;
  for (let k = 0; k < PATROL_TRIES; k++) {
    const a = w.rng.next() * Math.PI * 2;
    const d = r * (0.4 + 0.6 * w.rng.next());
    const cell = w.grid.cellAt(v.post.x + Math.cos(a) * d, v.post.y + Math.sin(a) * d);
    if (cell < 0 || w.grid.terrain[cell] !== ROAD || !w.grid.open(cell) || w.grid.isEdge(cell)) continue;
    if (district >= 0 && w.wardOf && w.wardOf[cell] !== district) continue;
    if (route(w, v, cell)) return;
  }
  v.pause = VEHICLES.car.patrolPause;
}

function tickCarriers(w: World, v: Vehicle, dt: number): void {
  if (v.carriers.length === 0) return;
  for (let i = 0; i < v.carriers.length; i++) v.carriers[i] -= dt;
  const turned = v.carriers.filter((t) => t <= 0).length;
  if (turned === 0) return;
  v.carriers = v.carriers.filter((t) => t > 0);
  v.passengers -= turned;
  for (let i = 0; i < turned; i++) w.spawnZombie(v.x + w.rng.range(-2, 2), v.y + w.rng.range(-2, 2));
  reportOutbreak(w, v, true);
  w.stats.turned += turned;
  w.say('shelter-outbreak', 'danger', `A passenger turned on board a bus ${w.places.describe(v.x, v.y)}`, v);
  damageVehicle(w, v);
}

function route(w: World, v: Vehicle, goal: number): boolean {
  if (goal < 0) return false;
  v.path = findDrivePath(w.grid, w.grid.cellAt(v.x, v.y), goal);
  v.pathIndex = 0;
  return v.path !== null;
}
