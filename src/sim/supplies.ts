import { CAR_AMMO, FUEL_TANK, LARDER_RATIONS, SHELTER, SQUAD, STORES, SUPPLY, VEHICLES } from './config.ts';
import { findDrivePath } from './pathfind.ts';
import { createVehicle } from './vehicles.ts';
import { RESOURCES, emptyStock, type Resource, type Stock } from './types.ts';
import type { Shelter, Structure, SupplyJob, SupplyRoute, Vehicle, World } from './world.ts';

/**
 * Local supplies. Every building holds its own store (the command post's is `World.stock`, which
 * pays for orders); stores only run down. Lorries move surplus to wherever is short by themselves,
 * and the player can steer them with per-building priorities and standing routes.
 *
 * A node ref names anything that holds stock: 'hq', 's:<shelter id>', 'd:<structure id>' or
 * 'v:<vehicle id>' (a stranded vehicle waiting for fuel).
 */
export interface SupplyNode {
  ref: string;
  name: string;
  x: number;
  y: number;
  store: Stock;
  /** Where a lorry stops to load or unload. */
  cell: number;
}

const STOCKED_STRUCTURES = new Set(['depot', 'gunNest', 'fieldHospital', 'foodPoint']);

export const isHqShelter = (w: World, s: Shelter) => w.hqBuilding?.kind === 'shelter' && w.hqBuilding.id === s.id;

/** The store a shelter draws on: its own, or the command post's if it is the command post. */
export const storeOf = (w: World, s: Shelter): Stock => (isHqShelter(w, s) ? w.stock : s.store);

/** Fills a shelter's store for its kind and size, once it opens. */
export function stockShelter(w: World, s: Shelter): void {
  const into = storeOf(w, s);
  into.supplies += Math.round(s.capacity * LARDER_RATIONS);
  for (const [r, perPlace] of Object.entries(STORES[s.kind] ?? {}) as [Resource, number][]) into[r] += Math.round(s.capacity * perPlace);
}

export function nodes(w: World): SupplyNode[] {
  const out: SupplyNode[] = [{ ref: 'hq', name: 'Command post', x: w.hq.x, y: w.hq.y, store: w.stock, cell: w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 8) }];
  for (const s of w.shelters) {
    if (!s.active || !s.discovered || s.overrun || isHqShelter(w, s)) continue;
    const door = s.doors.find((d) => w.grid.open(d)) ?? s.doors[0];
    out.push({ ref: `s:${s.id}`, name: s.name, x: s.x, y: s.y, store: s.store, cell: w.grid.nearestOpen(door, 6) });
  }
  for (const d of w.structures) {
    if (d.dead || !STOCKED_STRUCTURES.has(d.kind)) continue;
    out.push({ ref: `d:${d.id}`, name: structureName(w, d), x: d.x, y: d.y, store: d.store, cell: w.grid.nearestOpen(d.cell, 6) });
  }
  for (const v of w.vehicles) {
    if (v.dead || !v.stranded || v.kind === 'lorry') continue;
    const store = { ...emptyStock(), fuel: v.fuel };
    out.push({ ref: `v:${v.id}`, name: 'Stranded vehicle', x: v.x, y: v.y, store, cell: w.grid.nearestOpen(w.grid.cellAt(v.x, v.y), 6) });
  }
  return out;
}

const structureName = (w: World, d: Structure) => `${d.kind === 'depot' ? 'Depot' : d.kind === 'gunNest' ? 'Gun nest' : d.kind === 'fieldHospital' ? 'Field hospital' : 'Food point'} ${w.places.describe(d.x, d.y)}`;

export const nodeByRef = (w: World, ref: string) => nodes(w).find((n) => n.ref === ref);

export const priorityOf = (w: World, ref: string, r: Resource) => w.supplyPriority.get(`${ref}:${r}`) ?? 1;

/** How much of a resource a building wants to hold, before its priority. */
function baseWant(w: World, ref: string, r: Resource): number {
  if (ref === 'hq') return SUPPLY.hq[r];
  const [kind, idText] = ref.split(':');
  const id = Number(idText);
  if (kind === 's') {
    const s = w.shelters[id];
    if (!s) return 0;
    if (r === 'supplies') return Math.ceil((s.occupants + s.incubating.length) * SHELTER.rationsPerOccupantPerSec * SUPPLY.rationHorizon);
    if (r === 'medicine') return s.treatment ? SUPPLY.shelterMedicine : 0;
    if (r === 'ammo') return s.guards > 0 ? SUPPLY.shelterAmmo : 0;
    return 0;
  }
  if (kind === 'd') {
    const d = w.structures.find((x) => x.id === id);
    if (!d) return 0;
    if (d.kind === 'depot') return SUPPLY.depot[r];
    return SUPPLY.structure[d.kind]?.[r] ?? 0;
  }
  if (kind === 'v') return r === 'supplies' ? SUPPLY.strandedFuel : 0;
  return 0;
}

export const wantOf = (w: World, ref: string, r: Resource) => baseWant(w, ref, r) * SUPPLY.priorityScale[priorityOf(w, ref, r)];

/** How long a shelter's food lasts at its current headcount, in seconds (Infinity if nobody eats). */
export function foodLasts(w: World, s: Shelter): number {
  const people = s.occupants + s.incubating.length;
  return people === 0 ? Infinity : storeOf(w, s).supplies / (people * SHELTER.rationsPerOccupantPerSec);
}

/** Buildings short of something they want, worst first, for the top bar and the Supplies layer. */
export function shortages(w: World): { node: SupplyNode; resource: Resource; share: number }[] {
  const out: { node: SupplyNode; resource: Resource; share: number }[] = [];
  for (const n of nodes(w)) {
    for (const r of RESOURCES) {
      const want = wantOf(w, n.ref, r);
      if (want > 0 && n.store[r] < want * 0.25) out.push({ node: n, resource: r, share: n.store[r] / want });
    }
  }
  return out.sort((a, b) => a.share - b.share);
}

// --- Lorries ---

const lorries = (w: World) => w.vehicles.filter((v) => !v.dead && v.kind === 'lorry');

/** Amounts already on their way to (incoming) or promised from (outgoing) each node. */
function committed(w: World): { incoming: Map<string, number>; outgoing: Map<string, number> } {
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  for (const v of lorries(w)) {
    const j = v.job;
    if (!j) continue;
    const key = (ref: string) => `${ref}:${j.resource}`;
    incoming.set(key(j.to), (incoming.get(key(j.to)) ?? 0) + j.amount);
    if (j.stage === 'collect') outgoing.set(key(j.from), (outgoing.get(key(j.from)) ?? 0) + j.amount);
  }
  return { incoming, outgoing };
}

/**
 * Hands out trips to idle lorries every couple of seconds. Standing routes come first; then the
 * worst shortage, weighted by priority and by how far the lorry would drive.
 */
export function updateSupplies(w: World, dt: number): void {
  for (const v of lorries(w)) driveJob(w, v, dt);
  w.supplyTimer -= dt;
  if (w.supplyTimer > 0) return;
  w.supplyTimer = SUPPLY.planEvery;
  refreshRoutePaths(w);
  const all = nodes(w);
  const byRef = new Map(all.map((n) => [n.ref, n]));
  const { incoming, outgoing } = committed(w);
  const spare = (n: SupplyNode, r: Resource) => n.store[r] - wantOf(w, n.ref, r) - (outgoing.get(`${n.ref}:${r}`) ?? 0);
  const need = (n: SupplyNode, r: Resource) => wantOf(w, n.ref, r) - n.store[r] - (incoming.get(`${n.ref}:${r}`) ?? 0);

  for (const v of lorries(w)) {
    if (v.job || v.stranded || v.state !== 'idle' || v.path) continue;
    const job = routeJob(w, v, byRef, incoming, outgoing) ?? bestJob(w, v, all, spare, need);
    if (!job) continue;
    v.job = job;
    incoming.set(`${job.to}:${job.resource}`, (incoming.get(`${job.to}:${job.resource}`) ?? 0) + job.amount);
    outgoing.set(`${job.from}:${job.resource}`, (outgoing.get(`${job.from}:${job.resource}`) ?? 0) + job.amount);
    const from = byRef.get(job.from);
    if (from) sendTo(w, v, from.cell);
  }
}

function bestJob(w: World, v: Vehicle, all: SupplyNode[], spare: (n: SupplyNode, r: Resource) => number, need: (n: SupplyNode, r: Resource) => number): SupplyJob | null {
  const capacity = VEHICLES.lorry.capacity;
  let best: SupplyJob | null = null;
  let bestScore = 0;
  for (const to of all) {
    for (const r of RESOURCES) {
      const want = need(to, r);
      if (want < SUPPLY.minTrip) continue;
      const urgency = (want / Math.max(1, wantOf(w, to.ref, r))) * (1 + priorityOf(w, to.ref, r));
      for (const from of all) {
        if (from === to || from.ref.startsWith('v:')) continue;
        const amount = Math.min(capacity, want, Math.floor(spare(from, r)));
        if (amount < SUPPLY.minTrip) continue;
        const trip = Math.hypot(from.x - v.x, from.y - v.y) + Math.hypot(to.x - from.x, to.y - from.y);
        const score = (urgency * amount) / (trip + 60);
        if (score > bestScore) {
          bestScore = score;
          best = { from: from.ref, to: to.ref, resource: r, amount, stage: 'collect', load: 0, route: -1, timer: 0 };
        }
      }
    }
  }
  return best;
}

/** A trip on a standing route this lorry may serve, if the destination is below its level. */
function routeJob(w: World, v: Vehicle, byRef: Map<string, SupplyNode>, incoming: Map<string, number>, outgoing: Map<string, number>): SupplyJob | null {
  for (const r of w.routes) {
    if (r.path === null || (r.lorry >= 0 && r.lorry !== v.id)) continue;
    // A route with its own lorry isn't served by the others.
    if (r.lorry < 0 && w.routes.some((x) => x !== r && x.lorry === v.id)) continue;
    const from = byRef.get(r.from);
    const to = byRef.get(r.to);
    if (!from || !to) continue;
    const short = r.keep - to.store[r.resource] - (incoming.get(`${r.to}:${r.resource}`) ?? 0);
    const available = from.store[r.resource] - (outgoing.get(`${r.from}:${r.resource}`) ?? 0);
    const amount = Math.floor(Math.min(VEHICLES.lorry.capacity, short, available));
    if (amount >= SUPPLY.minTrip) return { from: r.from, to: r.to, resource: r.resource, amount, stage: 'collect', load: 0, route: r.id, timer: 0 };
  }
  return null;
}

function sendTo(w: World, v: Vehicle, cell: number): void {
  v.path = findDrivePath(w.grid, w.grid.cellAt(v.x, v.y), cell);
  v.pathIndex = 0;
  v.state = v.path ? 'driving' : 'idle';
  if (!v.path) v.job = null;
}

/** Loads at one end and unloads at the other once the lorry has parked. */
function driveJob(w: World, v: Vehicle, dt: number): void {
  const j = v.job;
  if (!j || v.state !== 'idle' || v.path) return;
  const node = nodeByRef(w, j.stage === 'collect' ? j.from : j.to);
  if (!node) {
    // The building is gone or lost: bring back what was loaded.
    if (j.load > 0 && j.to !== 'hq') {
      j.to = 'hq';
      j.stage = 'deliver';
      sendTo(w, v, nodes(w)[0].cell);
      if (v.job) return;
    }
    v.job = null;
    return;
  }
  if (Math.hypot(node.x - v.x, node.y - v.y) > SUPPLY.resupplyRadius * 2) {
    sendTo(w, v, node.cell);
    return;
  }
  j.timer += dt;
  if (j.timer < SUPPLY.loadSeconds) return;
  j.timer = 0;
  if (j.stage === 'collect') {
    j.load = Math.min(j.amount, Math.floor(node.store[j.resource]));
    node.store[j.resource] -= j.load;
    if (j.load <= 0) {
      v.job = null;
      return;
    }
    j.stage = 'deliver';
    const to = nodeByRef(w, j.to);
    if (to) sendTo(w, v, to.cell);
    else v.job = null;
    return;
  }
  deliver(w, node, j.resource, j.load);
  v.job = null;
}

/** Puts stock into a node; for a stranded vehicle, into its tank. */
function deliver(w: World, node: SupplyNode, r: Resource, amount: number): void {
  if (node.ref.startsWith('v:')) {
    const v = w.vehicles.find((x) => `v:${x.id}` === node.ref);
    if (v) {
      v.fuel += amount;
      v.stranded = false;
    }
    return;
  }
  node.store[r] += amount;
}

/** Recomputes each route's road when barricades change; a route with no road is blocked. */
function refreshRoutePaths(w: World): void {
  for (const r of w.routes) {
    if (r.pathVersion === w.barricadeVersion && r.path !== undefined) continue;
    r.pathVersion = w.barricadeVersion;
    const from = nodeByRef(w, r.from);
    const to = nodeByRef(w, r.to);
    r.path = from && to ? findDrivePath(w.grid, from.cell, to.cell) : null;
  }
}

export function addRoute(w: World, from: string, to: string, resource: Resource): SupplyRoute | undefined {
  const start = nodeByRef(w, from);
  if (from === to || !start || !nodeByRef(w, to)) return undefined;
  // A route comes with its own lorry, paid for by the district it starts in; the lorry itself is
  // never shown, only the route it drives.
  if (!w.spend(VEHICLES.lorry.cost, 'a supply route', start)) return undefined;
  const lorry = createVehicle(w, 'lorry', start);
  const route: SupplyRoute = { id: w.newId(), from, to, resource, keep: Math.max(SUPPLY.minTrip * 2, baseWant(w, to, resource) || 60), lorry: lorry.id, path: null, pathVersion: -1 };
  w.routes.push(route);
  w.supplyTimer = 0;
  return route;
}

// --- Squads and vehicles topping up ---

/** Fills a squad's pack, or a vehicle's tank and guns, from any building store close by. */
export function resupply(w: World, unit: { x: number; y: number }, want: { r: Resource; missing: number }[]): Partial<Record<Resource, number>> {
  const got: Partial<Record<Resource, number>> = {};
  for (const n of nodes(w)) {
    if (n.ref.startsWith('v:') || Math.hypot(n.x - unit.x, n.y - unit.y) > SUPPLY.resupplyRadius) continue;
    for (const item of want) {
      const take = Math.min(item.missing - (got[item.r] ?? 0), n.store[item.r]);
      if (take <= 0) continue;
      n.store[item.r] -= take;
      got[item.r] = (got[item.r] ?? 0) + take;
    }
  }
  return got;
}

/** Every few seconds, units near a stocked building top up. */
export function topUpUnits(w: World): void {
  if (w.ticks % 20 !== 0) return;
  for (const s of w.squads) {
    if (s.dead || s.elite || s.pack >= SQUAD.pack) continue;
    s.pack += resupply(w, s, [{ r: 'ammo', missing: SQUAD.pack - s.pack }]).ammo ?? 0;
  }
  for (const v of w.vehicles) {
    if (v.dead) continue;
    const want = [{ r: 'supplies' as Resource, missing: FUEL_TANK - v.fuel }];
    if (v.kind === 'car') want.push({ r: 'ammo', missing: CAR_AMMO - v.ammo });
    if (want.every((x) => x.missing < 1)) continue;
    const got = resupply(w, v, want);
    v.fuel += got.supplies ?? 0;
    v.ammo += got.ammo ?? 0;
    if (v.fuel > 0) v.stranded = false;
  }
}

const STRUCTURE_RUNNING_SUPPLIES = 20;

/** Starting stock for a structure: whatever of its consumable went into building it. */
export function stockStructure(s: Structure, cost: Partial<Stock>): void {
  const keep = STOCKED_STRUCTURES.has(s.kind) && s.kind !== 'depot';
  if (!keep) return;
  // Ammo and medicine go into it whole; of the supplies, only enough to run on (a generator's fuel).
  for (const r of RESOURCES) s.store[r] += r === 'supplies' ? Math.min(cost[r] ?? 0, STRUCTURE_RUNNING_SUPPLIES) : (cost[r] ?? 0);
}
