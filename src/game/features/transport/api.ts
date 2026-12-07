import { findPath } from '../../core/pathfind.ts';

/** Cells a search between neighbouring districts' middles may look at before it gives up. */
const NEIGHBOUR_TRIP = 150_000;
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { keepLeft } from '../../core/roadgraph.ts';

/**
 * The road route between the middles of two neighbouring districts, along the streets' centre
 * lines in the left-hand lane; found once and kept. Falls back to the grid where the roads do not
 * join up.
 */
export function roadBetween(w: World, a: number, b: number): Point[] | null {
  const key = `${a},${b}`;
  const known = w.transport.roads.get(key);
  if (known !== undefined) return known;
  const hub = (id: number) => {
    const d = w.city.districts[id];
    const inside = w.roads.nearest(d, (i) => {
      const cell = w.grid.cellAt(w.roads.pts[i].x, w.roads.pts[i].y);
      return cell >= 0 && w.city.districtOf[cell] === id;
    });
    return inside >= 0 ? inside : w.roads.nearest(d);
  };
  const from = hub(a);
  const to = hub(b);
  const road = from >= 0 && to >= 0 ? w.roads.between(from, to) : null;
  const route = road && road.length > 1 ? keepLeft(road) : gridRoute(w, a, b);
  w.transport.roads.set(key, route);
  return route;
}

/** A drive by road from one place to another, in the left-hand lane, ending exactly at `to`. */
export function driveTo(w: World, from: Point, to: Point): Point[] | null {
  const road = w.roads.route(from, to);
  if (!road) return null;
  // Both ends nearest the same road point: drive to it first, then on to the door.
  const pts = keepLeft(road);
  return road.length === 1 ? [from, ...pts, { x: to.x, y: to.y }] : [...pts, { x: to.x, y: to.y }];
}

function gridRoute(w: World, a: number, b: number): Point[] | null {
  const hub = (id: number) => {
    const d = w.city.districts[id];
    return w.grid.nearestOpen(w.grid.cellAt(d.x, d.y), 15);
  };
  const from = hub(a);
  const to = hub(b);
  const cells = from >= 0 && to >= 0 ? findPath(w.grid, from, to, false, undefined, undefined, NEIGHBOUR_TRIP) : null;
  return cells && cells.length > 0 ? [from, ...cells].map((c) => ({ x: w.grid.centreX(c), y: w.grid.centreY(c) })) : null;
}
