import { CHECKPOINT, COST } from './config.ts';
import { scaleCost } from './types.ts';
import type { World } from './world.ts';

/** Cells from the cordon edge, or -1 outside the zone. */
function edgeDistance(w: World, cell: number): number {
  if (!w.grid.inZone(cell)) return -1;
  const x = cell % w.grid.w;
  const y = Math.floor(cell / w.grid.w);
  const z = w.grid.zone;
  return Math.min(x - z.x0, z.x1 - 1 - x, y - z.y0, z.y1 - 1 - y);
}

export function canPlaceCheckpoint(w: World, x: number, y: number): boolean {
  const cell = w.grid.cellAt(x, y);
  const d = edgeDistance(w, cell);
  return d >= 1 && d <= CHECKPOINT.maxEdgeCells && w.grid.open(cell) && w.checkpointOf[cell] < 0;
}

/** Builds a checkpoint on a cell once a crew has finished the job (it was paid for when ordered). */
export function completeCheckpoint(w: World, cell: number): void {
  if (!w.grid.inZone(cell) || w.grid.solid(cell)) return;
  w.checkpoints.push({ id: w.newId(), x: w.grid.centreX(cell), y: w.grid.centreY(cell), cells: footprint(w, cell) });
  rebuild(w);
  w.say('checkpoint', 'info', `Evacuation checkpoint opened ${w.places.describe(w.grid.centreX(cell), w.grid.centreY(cell))}. Evacuees will be screened there.`, {
    x: w.grid.centreX(cell),
    y: w.grid.centreY(cell),
  });
}

export function removeCheckpointNear(w: World, x: number, y: number, radius: number): boolean {
  const before = w.checkpoints.length;
  w.checkpoints = w.checkpoints.filter((c) => Math.hypot(c.x - x, c.y - y) > radius);
  const removed = before - w.checkpoints.length;
  if (removed === 0) return false;
  w.gain(scaleCost(COST.checkpoint, CHECKPOINT.refundShare * removed));
  rebuild(w);
  return true;
}

/** After the cordon moves out, checkpoints left far from the new edge are dismantled for parts. */
export function dismantleStrandedCheckpoints(w: World): void {
  const stranded = w.checkpoints.filter((c) => edgeDistance(w, w.grid.cellAt(c.x, c.y)) > CHECKPOINT.maxEdgeCells);
  if (stranded.length === 0) return;
  w.checkpoints = w.checkpoints.filter((c) => !stranded.includes(c));
  w.gain(scaleCost(COST.checkpoint, CHECKPOINT.refundShare * stranded.length));
  w.say('checkpoint', 'info', `${stranded.length} checkpoint(s) dismantled now the cordon has moved`);
  rebuild(w);
}

export function checkpointSources(w: World): number[] {
  return w.checkpoints.flatMap((c) => c.cells);
}

function footprint(w: World, centre: number): number[] {
  const cells: number[] = [];
  const cx = centre % w.grid.w;
  const cy = Math.floor(centre / w.grid.w);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const i = (cy + dy) * w.grid.w + cx + dx;
      if (w.grid.inZone(i) && !w.grid.solid(i)) cells.push(i);
    }
  }
  return cells;
}

function rebuild(w: World): void {
  w.checkpointOf.fill(-1);
  for (const c of w.checkpoints) for (const i of c.cells) w.checkpointOf[i] = c.id;
  w.checkpointVersion++;
  w.routesDirty = true;
}
