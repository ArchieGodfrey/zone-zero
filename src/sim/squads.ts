import { CELL } from '../map/grid.ts';
import { fire } from './combat.ts';
import { ARMY, NIGHT, PANIC, PRODUCTION, SQUAD } from './config.ts';
import { UNREACHED } from './flowfield.ts';
import { clearLine, moveToward } from './movement.ts';
import { addPanic } from './panic.ts';
import { findPath } from './pathfind.ts';
import { bases, nearestBase } from './logistics.ts';
import type { Resource } from './types.ts';
import type { Point, Shelter, Squad, World, Zombie } from './world.ts';

const RETURN_SLACK_M = 4;

export function createSquad(w: World, x: number, y: number): Squad {
  const s: Squad = {
    id: w.newId(),
    x,
    y,
    postX: x,
    postY: y,
    hp: SQUAD.hp,
    magazine: SQUAD.magazine,
    cooldown: 0,
    path: null,
    pathIndex: 0,
    ordered: false,
    mode: 'hold',
    mission: { kind: 'defend' },
    heading: 0,
    vx: 0,
    vy: 0,
    lastHitAt: -Infinity,
    dead: false,
    elite: false,
    leavesAt: Infinity,
    stance: 'hunt',
    strafeSide: w.rng.next() < 0.5 ? -1 : 1,
    fallBack: true,
    returnTo: null,
  };
  w.squads.push(s);
  w.fieldTimer = 0;
  return s;
}

/** Sends the squad to hold a new post; it hunts around that post once there. */
export function orderDefend(w: World, s: Squad, x: number, y: number): boolean {
  const goal = nearestWalkable(w, x, y);
  if (goal < 0) return false;
  const path = findPath(w.grid, w.grid.cellAt(s.x, s.y), goal);
  if (!path) return false;
  s.mission = { kind: 'defend' };
  s.postX = w.grid.centreX(goal);
  s.postY = w.grid.centreY(goal);
  s.path = path;
  s.pathIndex = 0;
  s.ordered = true;
  s.mode = 'move';
  return true;
}

export function orderSupplyRun(w: World, s: Squad, shelter: Shelter): boolean {
  if (!shelter.active || shelter.overrun || !PRODUCTION[shelter.kind]) return false;
  s.mission = { kind: 'supply', shelterId: shelter.id, phase: 'outbound', timer: 0, cargo: 0, resource: null };
  s.ordered = true;
  s.mode = 'supply';
  return routeTo(w, s, nearestDoor(w, shelter, s));
}

export function damageSquad(w: World, s: Squad): void {
  s.hp -= 1;
  s.lastHitAt = w.t;
  if (s.hp > 0) return;
  s.dead = true;
  w.stats.squadsLost++;
  for (let i = 0; i < SQUAD.overrunZombies; i++) w.spawnZombie(s.x, s.y);
  addPanic(w, PANIC.squadOverrun, 'squads');
  w.say('squad-overrun', 'danger', `A squad was overrun ${w.places.describe(s.x, s.y)}`, s);
}

export function updateSquads(w: World, dt: number): void {
  for (const s of w.squads) {
    if (s.dead) continue;
    const ox = s.x;
    const oy = s.y;
    reload(w, s, dt);
    recover(w, s, dt);
    const target = shoot(w, s, dt);
    // Anyone with somewhere to be shoots on the move; hunters strafe; squads holding stand and fire.
    if (!target || s.ordered) {
      if (s.mission.kind === 'supply') supplyRun(w, s, dt);
      else defend(w, s, dt);
    } else if (s.stance === 'hunt' && !s.returnTo) {
      strafe(w, s, target, dt);
    }
    s.vx = (s.x - ox) / dt;
    s.vy = (s.y - oy) / dt;
    if (s.vx !== 0 || s.vy !== 0) s.heading = Math.atan2(s.vy, s.vx);
  }
}

export const squadMaxHp = (s: Squad) => (s.elite ? ARMY.guard.hp : SQUAD.hp);

/**
 * The fall-back loop: badly hurt, a squad pulls back to the nearest base; there it heals, and once
 * whole it returns to the post it left.
 */
function recover(w: World, s: Squad, dt: number): void {
  const max = squadMaxHp(s);
  if (s.fallBack && !s.returnTo && s.mission.kind === 'defend' && s.hp <= max * SQUAD.fallBackAt) {
    const base = nearestBase(w, s.x, s.y);
    s.returnTo = { x: s.postX, y: s.postY };
    orderDefend(w, s, base.x, base.y);
    w.say('info', 'warn', `A squad is falling back ${w.places.describe(base.x, base.y)} to recover`, s);
  }
  const atBase = bases(w).some((b) => Math.hypot(b.x - s.x, b.y - s.y) < SQUAD.baseRadius);
  if (atBase && s.hp < max && w.t - s.lastHitAt > SQUAD.healDelay) s.hp = Math.min(max, s.hp + SQUAD.healPerSec * dt);
  if (s.returnTo && s.hp >= max) {
    const post = s.returnTo;
    s.returnTo = null;
    orderDefend(w, s, post.x, post.y);
    w.say('info', 'good', 'A recovered squad is returning to its post', s);
  }
}

function reload(w: World, s: Squad, dt: number): void {
  if (s.magazine >= SQUAD.magazine) return;
  if (s.elite) {
    s.magazine = SQUAD.magazine;
    return;
  }
  const n = Math.min(SQUAD.reloadPerSec * dt, SQUAD.magazine - s.magazine, w.stock.ammo);
  s.magazine += n;
  w.stock.ammo -= n;
}

/** Fires at the nearest zombie in range and line of sight; returns it, or undefined if none. */
function shoot(w: World, s: Squad, dt: number): Zombie | undefined {
  s.cooldown -= dt;
  const target = w.zombieHash.nearest(s.x, s.y, SQUAD.range, (z) => !z.dead && clearLine(w.grid, s.x, s.y, z.x, z.y, false));
  if (!target) return undefined;
  s.heading = Math.atan2(target.y - s.y, target.x - s.x);
  if (s.cooldown <= 0 && s.magazine >= 1) {
    s.cooldown = SQUAD.reload;
    s.magazine -= 1;
    const night = s.elite || w.equipment.has('nightvision') ? 0 : NIGHT.squadAccuracy * w.dark;
    fire(w, s.x, s.y, target, SQUAD.accuracy + w.mods.squadAccuracy + (s.elite ? ARMY.guard.accuracy : 0) - night);
  }
  return target;
}

/**
 * Moves while firing: sideways around the target, or straight back if it is too close. Each squad
 * circles one way and switches when blocked; it won't strafe out past its patrol radius.
 */
function strafe(w: World, s: Squad, target: Zombie, dt: number): void {
  const dx = s.x - target.x;
  const dy = s.y - target.y;
  const d = Math.hypot(dx, dy) || 1;
  const step = SQUAD.speed * SQUAD.strafeSpeed * w.mods.squadSpeed * dt;
  const side = s.strafeSide;
  const [ux, uy] = d < SQUAD.strafeMinRange ? [dx / d, dy / d] : [(-dy / d) * side, (dx / d) * side];
  const nx = s.x + ux * step;
  const ny = s.y + uy * step;
  if (Math.hypot(nx - s.postX, ny - s.postY) > SQUAD.leash) {
    s.strafeSide = -side;
    return;
  }
  const cell = w.grid.cellAt(s.x, s.y);
  const before = s.x + s.y;
  moveToward(w, s, nx, ny, step, cell, true);
  if (s.x + s.y === before) s.strafeSide = -side;
}

function defend(w: World, s: Squad, dt: number): void {
  const { grid } = w;
  const cell = grid.cellAt(s.x, s.y);
  const step = SQUAD.speed * w.mods.squadSpeed * dt;
  if (s.ordered) {
    if (followPath(w, s, step, cell)) {
      s.ordered = false;
      s.mode = 'hold';
    }
    return;
  }

  const fromPost = Math.hypot(s.x - s.postX, s.y - s.postY);
  const hunt = s.stance === 'hold' || s.returnTo ? UNREACHED : w.huntField.dist[cell];
  // Road cells cost 10 per CELL metres, so this over-estimates the walk to the nearest zombie.
  const huntMetres = hunt === UNREACHED ? Infinity : (hunt / 10) * CELL;
  if (fromPost + huntMetres <= SQUAD.leash + SQUAD.range) {
    const next = w.huntField.next(cell);
    if (next >= 0) {
      s.path = null;
      s.mode = 'hunt';
      moveToward(w, s, grid.centreX(next), grid.centreY(next), step, cell, true);
      return;
    }
  }

  if (fromPost <= RETURN_SLACK_M && !s.path) {
    s.mode = 'hold';
    return;
  }
  if (!s.path) {
    s.path = findPath(grid, cell, grid.cellAt(s.postX, s.postY)) ?? [];
    s.pathIndex = 0;
  }
  s.mode = 'return';
  if (followPath(w, s, step, cell)) s.mode = 'hold';
}

function supplyRun(w: World, s: Squad, dt: number): void {
  const m = s.mission;
  if (m.kind !== 'supply') return;
  const shelter = w.shelters[m.shelterId];
  const cell = w.grid.cellAt(s.x, s.y);
  const step = SQUAD.speed * w.mods.squadSpeed * dt;

  if (!shelter.active || shelter.overrun) {
    if (m.cargo > 0 && m.resource) deliver(w, s, m.resource, m.cargo);
    s.mission = { kind: 'defend' };
    s.ordered = false;
    s.postX = s.x;
    s.postY = s.y;
    s.path = null;
    s.mode = 'hold';
    w.say('supply', 'warn', `Supply run to ${shelter.name} called off`, s);
    return;
  }

  switch (m.phase) {
    case 'outbound':
      if (followPath(w, s, step, cell)) {
        m.phase = 'loading';
        m.timer = SQUAD.loadSeconds;
      }
      return;
    case 'loading':
      m.timer -= dt;
      if (m.timer > 0 || shelter.stock < SQUAD.minPickup) return;
      m.resource = PRODUCTION[shelter.kind]?.resource ?? null;
      m.cargo = Math.floor(Math.min(shelter.stock, SQUAD.carry * w.mods.carry));
      shelter.stock -= m.cargo;
      m.phase = 'inbound';
      const base = nearestBase(w, shelter.x, shelter.y);
      routeTo(w, s, nearestWalkable(w, base.x, base.y));
      return;
    case 'inbound':
      if (!followPath(w, s, step, cell)) return;
      if (m.resource) deliver(w, s, m.resource, m.cargo);
      m.cargo = 0;
      m.phase = 'outbound';
      routeTo(w, s, nearestDoor(w, shelter, s));
  }
}

function deliver(w: World, s: Squad, resource: Resource, amount: number): void {
  w.stock[resource] += amount;
  w.stats.gathered[resource] += amount;
  w.say('supply', 'good', `Supply run delivered ${amount} ${resource}`, s);
}

function routeTo(w: World, s: Squad, goal: number): boolean {
  s.path = goal >= 0 ? findPath(w.grid, w.grid.cellAt(s.x, s.y), goal) : null;
  s.pathIndex = 0;
  return s.path !== null;
}

/** Returns true once the end of the path is reached. */
function followPath(w: World, s: Squad, step: number, cell: number): boolean {
  const { grid } = w;
  if (!s.path || s.pathIndex >= s.path.length) {
    s.path = null;
    return true;
  }
  const next = s.path[s.pathIndex];
  const tx = grid.centreX(next);
  const ty = grid.centreY(next);
  if (Math.hypot(tx - s.x, ty - s.y) < SQUAD.arriveRadius) s.pathIndex++;
  moveToward(w, s, tx, ty, step, cell, true);
  return false;
}

function nearestDoor(w: World, shelter: Shelter, from: Point): number {
  let best = -1;
  let bestD = Infinity;
  for (const d of shelter.doors) {
    if (w.grid.solid(d)) continue;
    const dist = Math.hypot(w.grid.centreX(d) - from.x, w.grid.centreY(d) - from.y);
    if (dist < bestD) {
      best = d;
      bestD = dist;
    }
  }
  return best;
}

function nearestWalkable(w: World, x: number, y: number): number {
  const cell = w.grid.cellAt(x, y);
  if (cell >= 0 && !w.grid.solid(cell)) return cell;
  return w.grid.nearestOpen(cell, 8);
}
