import type { Feature } from '../../core/feature.ts';
import { walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { World } from '../../core/world.ts';
import { peopleIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { contactFactor, isSealed } from '../measures/queries.ts';
import { COMMUTERS } from './config.ts';
import type { Commuter } from './types.ts';

/**
 * Life going on: people walking between neighbouring districts along the streets, the sick among
 * them in plain sight, so the way it spreads between districts can be seen. A quarantine stops
 * them at its border, and a curfew keeps most at home.
 */
export const commuters: Feature = {
  name: 'commuters',
  init(w) {
    w.commuters = { list: [], carry: new Map(), routes: new Map() };
  },
  tick(w, dt) {
    const st = w.commuters;
    for (const c of st.list) {
      // A border closing behind or ahead of them turns them back home.
      if (isSealed(w, w.city.districts[c.from]) || isSealed(w, w.city.districts[c.to])) c.dead = true;
      else if (walkPath(w.grid, c, COMMUTERS.speed * dt)) c.dead = true;
      else if (c.path && c.pathAt < c.path.length) {
        const next = c.path[c.pathAt];
        c.heading = Math.atan2(w.grid.centreY(next) - c.y, w.grid.centreX(next) - c.x);
      }
    }
    st.list = st.list.filter((c) => !c.dead);
    for (const d of w.city.districts) {
      if (isSealed(w, d)) continue;
      const p = peopleIn(w, d);
      const people = p.healthy + p.infected + p.sick;
      if (people === 0) continue;
      const rate = (COMMUTERS.tripsPerThousand * people * contactFactor(w, d)) / 1000;
      for (const to of d.neighbours) {
        if (isSealed(w, w.city.districts[to])) continue;
        const key = `${d.id},${to}`;
        let carry = (st.carry.get(key) ?? 0) + rate * dt;
        while (carry >= 1 && st.list.length < COMMUTERS.max) {
          carry -= 1;
          leave(w, d, to, p.sick / people);
        }
        st.carry.set(key, Math.min(carry, 1));
      }
    }
  },
};

function leave(w: World, d: District, to: number, sickShare: number): void {
  const route = routeBetween(w, d.id, to);
  if (!route || route.length < 2) return;
  const c: Commuter = {
    id: w.newId(),
    x: w.grid.centreX(route[0]),
    y: w.grid.centreY(route[0]),
    dead: false,
    from: d.id,
    to,
    path: route,
    pathAt: 1,
    heading: 0,
    health: w.rng.next() < sickShare ? 'sick' : 'healthy',
  };
  w.commuters.list.push(c);
}

/** The street route from one district's middle to another's, found once and kept. */
function routeBetween(w: World, a: number, b: number): number[] | null {
  const key = `${a},${b}`;
  const known = w.commuters.routes.get(key);
  if (known !== undefined) return known;
  const hub = (id: number) => {
    const d = w.city.districts[id];
    return w.grid.nearestOpen(w.grid.cellAt(d.x, d.y), 15);
  };
  const from = hub(a);
  const to = hub(b);
  const route = from >= 0 && to >= 0 ? findPath(w.grid, from, to, false) : null;
  const full = route ? [from, ...route] : null;
  w.commuters.routes.set(key, full);
  return full;
}
