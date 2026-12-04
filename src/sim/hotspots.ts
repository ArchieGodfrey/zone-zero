import { CELL } from '../map/grid.ts';
import { ALERTS, SQUAD } from './config.ts';
import type { World } from './world.ts';

export type HotspotKind = 'outbreak' | 'shelter' | 'home' | 'edge' | 'squad' | 'barricade' | 'strike';

export interface Hotspot {
  kind: HotspotKind;
  x: number;
  y: number;
  /** Higher first; 2 and above also get an off-screen arrow. */
  urgency: number;
  label: string;
  /** What the alert is about, for the situation report. */
  shelterId?: number;
  squadId?: number;
  count?: number;
  at?: number;
  /** Outbreaks: the area it covers, and whether it was seen (exact) or only reported (search area). */
  radius?: number;
  precise?: boolean;
}

export interface Cluster {
  x: number;
  y: number;
  count: number;
}

/**
 * Groups zombies whose buckets touch, largest group first. The simulation sees every zombie; the
 * player's view passes `visibleOnly` so hidden hordes stay hidden.
 */
export function zombieClusters(w: World, visibleOnly = false, bucketM: number = ALERTS.clusterBucket): Cluster[] {
  const buckets = new Map<number, { sx: number; sy: number; n: number }>();
  const key = (bx: number, by: number) => (bx + 32768) * 65536 + (by + 32768);
  for (const z of w.zombies) {
    if (visibleOnly && !z.visible) continue;
    const k = key(Math.floor(z.x / bucketM), Math.floor(z.y / bucketM));
    const b = buckets.get(k);
    if (b) {
      b.sx += z.x;
      b.sy += z.y;
      b.n++;
    } else {
      buckets.set(k, { sx: z.x, sy: z.y, n: 1 });
    }
  }

  const seen = new Set<number>();
  const clusters: Cluster[] = [];
  for (const start of buckets.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const stack = [start];
    let sx = 0;
    let sy = 0;
    let n = 0;
    while (stack.length > 0) {
      const k = stack.pop() as number;
      const b = buckets.get(k);
      if (!b) continue;
      sx += b.sx;
      sy += b.sy;
      n += b.n;
      const bx = Math.floor(k / 65536) - 32768;
      const by = (k % 65536) - 32768;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nk = key(bx + dx, by + dy);
          if (!seen.has(nk) && buckets.has(nk)) {
            seen.add(nk);
            stack.push(nk);
          }
        }
      }
    }
    clusters.push({ x: sx / n, y: sy / n, count: n });
  }
  return clusters.sort((a, b) => b.count - a.count);
}

/** Older, still uncontained outbreaks: listed and pinned, but not flagged as critical or arrowed. */
const OLD_OUTBREAK_URGENCY = 1.8;

export function alerts(w: World): Hotspot[] {
  const out: Hotspot[] = [];
  // Every outbreak stays on the map until contained; only new ones are urgent.
  for (const o of w.outbreaks) {
    if (o.contained) continue;
    out.push({
      kind: 'outbreak',
      x: o.x,
      y: o.y,
      urgency: w.t - o.t < ALERTS.outbreakSeconds ? 3 : OLD_OUTBREAK_URGENCY,
      label: o.precise ? `Outbreak ${o.place}` : `Unconfirmed reports ${o.place}`,
      radius: o.radius,
      precise: o.precise,
    });
  }
  for (const st of w.strikes) out.push({ kind: 'strike', x: st.x, y: st.y, urgency: 3.5, label: 'Air strike inbound', at: st.at });
  for (const s of w.shelters) {
    if (s.active && w.t - s.lastAttackedAt < ALERTS.shelterSeconds) {
      out.push({ kind: 'shelter', x: s.x, y: s.y, urgency: s.overrun ? 2 : 3, label: `${s.name} under attack`, shelterId: s.id });
    }
  }

  const homes = new Map<string, { x: number; y: number; n: number }>();
  for (const h of w.homes) {
    if (!h.active || h.breached || w.t - h.lastAttackedAt >= ALERTS.homeSeconds) continue;
    const key = `${Math.floor(h.x / 40)},${Math.floor(h.y / 40)}`;
    const group = homes.get(key);
    if (group) group.n++;
    else homes.set(key, { x: h.x, y: h.y, n: 1 });
  }
  for (const g of homes.values()) {
    out.push({ kind: 'home', x: g.x, y: g.y, urgency: 2.5, label: g.n > 1 ? `${g.n} homes under attack` : 'Home under attack', count: g.n });
  }

  const z = w.grid.zone;
  for (const c of zombieClusters(w, true)) {
    const toEdge = Math.min(c.x - z.x0 * CELL, z.x1 * CELL - c.x, c.y - z.y0 * CELL, z.y1 * CELL - c.y);
    if (toEdge < ALERTS.edgeDistance) {
      out.push({ kind: 'edge', x: c.x, y: c.y, urgency: 2 + Math.min(1, c.count / 20), label: `${c.count} zombies near the line`, count: c.count });
    }
  }

  const bashed = new Map<string, { x: number; y: number }>();
  for (const b of w.bashes) {
    if (w.t - b.t < ALERTS.bashSeconds && w.visible[w.grid.cellAt(b.x, b.y)]) bashed.set(`${Math.floor(b.x / 30)},${Math.floor(b.y / 30)}`, b);
  }
  for (const b of bashed.values()) out.push({ kind: 'barricade', x: b.x, y: b.y, urgency: 1.5, label: 'Barricade under attack' });

  for (const s of w.squads) {
    if (!s.dead && w.t - s.lastHitAt < ALERTS.squadSeconds && s.hp <= SQUAD.hp / 2) {
      out.push({ kind: 'squad', x: s.x, y: s.y, urgency: 2, label: 'Squad in trouble', squadId: s.id });
    }
  }
  return out.sort((a, b) => b.urgency - a.urgency);
}
