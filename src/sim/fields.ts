import { CELL } from '../map/grid.ts';
import { checkpointSources } from './checkpoints.ts';
import { isHealthy } from './civilians.ts';
import { nightStrength } from './clock.ts';
import { FIELD_BUDGET_PER_TICK, NIGHT, SIREN, SQUAD, VIRUS, ZOMBIE } from './config.ts';
import { activeSirens } from './structures.ts';
import { FlowField } from './flowfield.ts';
import { isHomeOccupied } from './homes.ts';
import { isOccupied } from './shelters.ts';
import type { World } from './world.ts';

// Straight-line bound on how far ZOMBIE.senseCost reaches (the cheapest terrain costs 10 per cell).
const ZOMBIE_SENSE_M = (ZOMBIE.senseCost / 10) * CELL;
const MASK_BUCKET_CELLS = 8;
const TARGET_FIELD_LIMIT = 8;
/** Gun nests draw zombies, but less than people do. */
const GUN_NEST_NOISE = 100;
const TARGET_FIELD_IDLE_S = 30;
/** Shelters near capacity flicker between full and open; routes needn't chase every flicker. */
const ROUTE_REBUILD_GAP_S = 1;
const ZOMBIE_FIELD_REFERENCE_CELLS = 100_000;

export function updateFields(w: World, dt: number): void {
  w.fieldTimer -= dt;
  if (w.fieldTimer <= 0 && !w.zombieField.busy) {
    // Bigger zones refresh less often: the field's cost grows with the area the outbreak covers.
    const z = w.grid.zone;
    const zoneCells = (z.x1 - z.x0) * (z.y1 - z.y0);
    w.fieldTimer = ZOMBIE.fieldInterval * Math.max(1, zoneCells / ZOMBIE_FIELD_REFERENCE_CELLS);
    beginZombieField(w);
    // Sirens, noise traps and decoy cars all draw zombies the same way.
    const lures = [...activeSirens(w).map((s) => s.cell), ...w.vehicles.filter((v) => v.kind === 'decoy' && !v.dead).map((v) => w.grid.cellAt(v.x, v.y))];
    if (lures.length > 0 && !w.sirenField.busy) w.sirenField.begin(lures, SIREN.reachCost);
    if (w.squads.length > 0 && !w.huntField.busy) {
      w.huntField.begin(
        w.zombies.map((zombie) => w.grid.cellAt(zombie.x, zombie.y)),
        SQUAD.huntCost,
      );
    }
  }
  beginRouteFields(w);
  advanceFields(w);
}

/**
 * Starts any route rebuilds that are due. A field already rebuilding finishes first, so a
 * steady stream of changes can't keep restarting it and leave everyone on a stale map.
 */
export function beginRouteFields(w: World): void {
  if (w.routesDirty) {
    w.sheltersDirty = true;
    w.homesDirty = true;
    if (!w.exitField.busy) {
      w.routesDirty = false;
      const checkpoints = checkpointSources(w);
      w.exitField.begin(checkpoints.length > 0 ? checkpoints : w.exitCells);
    }
  }
  if (w.sheltersDirty && !w.shelterField.busy && w.t - w.sheltersBuiltAt >= ROUTE_REBUILD_GAP_S) {
    w.sheltersDirty = false;
    w.sheltersBuiltAt = w.t;
    w.shelterField.begin(openShelterDoors(w));
    for (const [id, entry] of w.targetFields) {
      if (!w.shelters[id].accepting) w.targetFields.delete(id);
      else entry.field.begin(w.shelters[id].doors);
    }
  }
  if (w.homesDirty && !w.homeField.busy && w.t - w.homesBuiltAt >= ROUTE_REBUILD_GAP_S) {
    w.homesDirty = false;
    w.homesBuiltAt = w.t;
    const doors: number[] = [];
    for (const h of w.homes) if (h.active && !h.breached) doors.push(...h.doors);
    w.homeField.begin(doors);
  }
}

/** Runs every route rebuild to completion now; used when a day starts. */
export function settleRouteFields(w: World): void {
  w.sheltersBuiltAt = -Infinity;
  w.homesBuiltAt = -Infinity;
  beginRouteFields(w);
  for (const f of [w.exitField, w.shelterField, w.homeField]) f.advance(Infinity);
}

/** The field leading to one shelter, for "send to" orders; null until its first build finishes. */
export function targetField(w: World, shelterId: number): FlowField | null {
  let entry = w.targetFields.get(shelterId);
  if (!entry) {
    if (w.targetFields.size >= TARGET_FIELD_LIMIT) evictTargetField(w);
    const field = new FlowField(w.grid, 'block');
    field.begin(w.shelters[shelterId].doors);
    entry = { field, usedAt: w.t };
    w.targetFields.set(shelterId, entry);
  }
  entry.usedAt = w.t;
  return entry.field.ready ? entry.field : null;
}

function evictTargetField(w: World): void {
  let oldest: number | undefined;
  for (const [id, entry] of w.targetFields) {
    if (oldest === undefined || entry.usedAt < (w.targetFields.get(oldest)?.usedAt ?? Infinity)) oldest = id;
  }
  if (oldest !== undefined) w.targetFields.delete(oldest);
}

function advanceFields(w: World): void {
  for (const [id, entry] of w.targetFields) if (w.t - entry.usedAt > TARGET_FIELD_IDLE_S) w.targetFields.delete(id);
  const fields = [w.zombieField, w.huntField, w.sirenField, w.lureField, w.exitField, w.shelterField, w.homeField, ...[...w.targetFields.values()].map((e) => e.field)];
  let busy = fields.filter((f) => f.busy);
  let budget = FIELD_BUDGET_PER_TICK;
  // Share the budget evenly; leftovers from fields that finish early go to the rest.
  while (busy.length > 0 && budget > 0) {
    const share = Math.max(1000, Math.floor(budget / busy.length));
    for (const f of busy) budget -= f.advance(Math.min(share, Math.max(0, budget)));
    const still = busy.filter((f) => f.busy);
    if (still.length === busy.length) break;
    busy = still;
  }
}

function openShelterDoors(w: World): number[] {
  const doors: number[] = [];
  for (const s of w.shelters) if (s.accepting) doors.push(...s.doors);
  return doors;
}

function beginZombieField(w: World): void {
  const { grid } = w;
  const mask = buildSenseMask(w);
  const sources: number[] = [];
  const costs: number[] = [];
  const add = (cell: number, cost: number) => {
    if (cell >= 0 && mask[cell]) {
      sources.push(cell);
      costs.push(cost);
    }
  };
  for (const c of w.civilians) if (!c.dead && isHealthy(c)) add(grid.cellAt(c.x, c.y), 0);
  for (const s of w.squads) if (!s.dead) add(grid.cellAt(s.x, s.y), 0);
  for (const c of w.crews) if (!c.dead) add(grid.cellAt(c.x, c.y), 0);
  for (const v of w.vehicles) if (!v.dead) add(grid.cellAt(v.x, v.y), 0);
  for (const s of w.structures) if (!s.dead && s.kind === 'gunNest') add(s.cell, GUN_NEST_NOISE);
  for (const s of w.shelters) if (isOccupied(s)) for (const d of s.doors) add(d, ZOMBIE.shelterNoiseCost);
  for (const h of w.homes) if (isHomeOccupied(h)) for (const d of h.doors) add(d, ZOMBIE.homeStealthCost);
  const sense = ZOMBIE.senseCost * (1 + NIGHT.zombieSense * nightStrength(w));
  const stalkers = w.mutations.includes('stalkers') ? { cells: w.visible, cost: VIRUS.stalkerVisibleCost } : null;
  w.zombieField.begin(sources, sense, mask, costs, stalkers);
}

/**
 * Marks the cells within sensing range of some zombie. Only those matter to the zombie field, so
 * its cost tracks the size of the outbreak rather than the size of the zone.
 */
function buildSenseMask(w: World): Uint8Array {
  const { grid, senseMask: mask } = w;
  mask.fill(0);
  const bw = Math.ceil(grid.w / MASK_BUCKET_CELLS);
  const bh = Math.ceil(grid.h / MASK_BUCKET_CELLS);
  const occupied = new Set<number>();
  for (const z of w.zombies) {
    occupied.add(Math.floor(z.y / CELL / MASK_BUCKET_CELLS) * bw + Math.floor(z.x / CELL / MASK_BUCKET_CELLS));
  }
  const reach = Math.ceil(ZOMBIE_SENSE_M / CELL / MASK_BUCKET_CELLS);
  const marked = new Uint8Array(bw * bh);
  for (const b of occupied) {
    const bx = b % bw;
    const by = (b - bx) / bw;
    for (let y = Math.max(0, by - reach); y <= Math.min(bh - 1, by + reach); y++) {
      marked.fill(1, y * bw + Math.max(0, bx - reach), y * bw + Math.min(bw - 1, bx + reach) + 1);
    }
  }
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      if (!marked[by * bw + bx]) continue;
      const x0 = bx * MASK_BUCKET_CELLS;
      const x1 = Math.min(grid.w, x0 + MASK_BUCKET_CELLS);
      for (let y = by * MASK_BUCKET_CELLS; y < Math.min(grid.h, (by + 1) * MASK_BUCKET_CELLS); y++) {
        mask.fill(1, y * grid.w + x0, y * grid.w + x1);
      }
    }
  }
  return mask;
}
