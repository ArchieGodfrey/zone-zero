import { completeStructure } from './structures.ts';
import type { StructureKind } from './config.ts';
import type { Point, World } from './world.ts';

export interface Base extends Point {
  /** Stable reference for orders: 'hq', 's:<shelter id>' or 'd:<structure id>'. */
  ref: string;
  name: string;
}

/** Shelters that can also send people and vehicles out: open police and fire stations you've found. */
const BASE_KINDS = new Set(['police', 'fire']);

/**
 * Where squads and vehicles set out from and supply runs unload: the command post, every
 * supply depot, and police and fire stations that are open.
 */
export function baseList(w: World): Base[] {
  const out: Base[] = [{ ref: 'hq', name: 'Command post', x: w.hq.x, y: w.hq.y }];
  for (const s of w.shelters) {
    if (!BASE_KINDS.has(s.kind) || !s.active || !s.discovered || s.overrun) continue;
    // Units leave by the front door: the building's centre is inside its walls.
    const door = s.doors.find((d) => w.grid.open(d)) ?? s.doors[0];
    out.push({ ref: `s:${s.id}`, name: s.name, x: w.grid.centreX(door), y: w.grid.centreY(door) });
  }
  for (const d of w.structures) {
    if (d.kind === 'depot' && !d.dead) out.push({ ref: `d:${d.id}`, name: `Depot ${w.places.describe(d.x, d.y)}`, x: d.x, y: d.y });
  }
  return out;
}

export function bases(w: World): Point[] {
  return baseList(w);
}

/** The base an order names, or the nearest to (x, y) if it names none or that base is gone. */
export function baseFor(w: World, ref: string | undefined, x: number, y: number): Base {
  const list = baseList(w);
  const named = ref ? list.find((b) => b.ref === ref) : undefined;
  return named ?? list.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b));
}

export function nearestBase(w: World, x: number, y: number): Point {
  return bases(w).reduce((a, b) => (Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b));
}

/**
 * Builds a structure on the spot: placement is instant, and the cost was paid when it was ordered.
 */
export function placeStructure(w: World, kind: StructureKind, cell: number): void {
  completeStructure(w, kind, cell);
}

/** Puts up a barricade line at once, cell by cell, skipping anything already solid. */
export function placeBarricade(w: World, cells: number[], hp: number): void {
  for (const cell of cells) {
    if (w.grid.solid(cell) || w.grid.barricade[cell] > 0) continue;
    w.grid.barricade[cell] = hp;
  }
  w.structureVersion++;
  w.barricadesChanged();
}
