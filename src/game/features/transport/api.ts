import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';

/** The street route between the middles of two neighbouring districts, found once and kept. */
export function roadBetween(w: World, a: number, b: number): Point[] | null {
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

