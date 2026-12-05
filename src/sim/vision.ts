import { CELL } from '../map/grid.ts';
import { isHealthy } from './civilians.ts';
import { DEFENCE, NIGHT, AUTHORITY, SUPPORT, VEHICLES, VISION } from './config.ts';
import { discoverFinds } from './exploration.ts';
import { announceLandmark } from './landmarks.ts';
import { nestDetects, nestLight, nestRange, towerDetects, towerSpotsCarriers, towerVision } from './defences.ts';
import { deployStationedSquad, headcount, isOpen } from './shelters.ts';
import type { World } from './world.ts';

/**
 * Rebuilds what can be seen right now from everything of ours that watches the streets, marks it
 * explored, and updates which zombies are in view.
 */
export function updateVision(w: World, dt: number): void {
  w.visionTimer -= dt;
  if (w.visionTimer > 0) return;
  w.visionTimer = VISION.refreshSeconds;
  computeVision(w);
}

export function computeVision(w: World): void {
  const { grid } = w;
  w.visible.fill(0);
  const night = 1 - NIGHT.visionLoss * w.dark;
  const scale = w.mods.vision;
  const stamp = (x: number, y: number, radius: number) => stampCircle(w, x, y, radius * scale);
  const nightVision = w.equipment.has('nightvision');

  stamp(w.hq.x, w.hq.y, VISION.hq * night);
  const cone = (u: Looker, radius: number) => {
    const r = radius * scale;
    faceThreat(w, u, r * VISION.cone.range);
    stampCircle(w, u.x, u.y, r * VISION.cone.near);
    stampCone(w, u.x, u.y, lookDirection(w, u), r * VISION.cone.range, VISION.cone.halfAngle);
  };
  for (const s of w.squads) if (!s.dead) cone(s, VISION.squad * (nightVision || s.elite ? 1 : night));
  for (const s of w.shelters) {
    // An empty building watches nothing; occupied or floodlit ones keep an eye on their street.
    if (!isOpen(s) || (!s.floodlights && headcount(s) === 0)) continue;
    stamp(s.x, s.y, s.floodlights ? VISION.floodlit : VISION.shelter * night);
  }
  const thermal = w.unlocks.has('thermal');
  for (const s of w.structures) {
    if (s.dead || s.building === -2 || s.idle) continue;
    if (s.kind === 'watchtower') {
      stamp(s.x, s.y, towerVision(s));
      const spots = Math.max(thermal ? towerVision(s) : 0, towerSpotsCarriers(s));
      if (spots > 0) spotCarriers(w, s.x, s.y, spots);
    } else if (s.kind === 'gunNest' && nestLight(s) > 0) {
      stamp(s.x, s.y, nestLight(s));
    } else if (s.kind === 'generator') {
      stamp(s.x, s.y, SUPPORT.generator.vision);
    } else {
      stamp(s.x, s.y, VISION.checkpoint * night);
    }
  }
  // Neighbourhood watch: occupied homes keep an eye on their own doorstep.
  if (w.unlocks.has('watch')) {
    for (const h of w.homes) if (h.active && !h.breached && h.residents > 0) stamp(h.x, h.y, VISION.watch * night);
  }
  // Every unit of yours looks ahead in a cone and keeps a small all-round awareness.
  for (const v of w.vehicles) if (!v.dead) cone(v, VEHICLES[v.kind].vision * (v.kind === 'car' ? Math.max(night, 0.75) : night));
  for (const c of w.civilians) if (!c.dead && isHealthy(c)) stamp(c.x, c.y, VISION.civilian * night);
  w.reveals = w.reveals.filter((r) => r.until > w.t);
  for (const r of w.reveals) stampCircle(w, r.x, r.y, r.radius);

  // Real fog: nobody of yours sees into a district that hasn't been explored.
  const known = w.knownCells;
  if (known.length === w.visible.length) {
    for (let i = 0; i < known.length; i++) {
      if (known[i]) continue;
      w.visible[i] = 0;
      w.explored[i] = 0;
    }
  }
  const detectors = stalkerDetectors(w);
  for (const z of w.zombies) {
    const cell = grid.cellAt(z.x, z.y);
    z.visible = cell >= 0 && w.visible[cell] === 1;
    // Stalkers stay unseen in plain view: only something that can detect them, close enough, does.
    if (z.visible && z.camo) z.visible = detectors.some((d) => Math.hypot(d.x - z.x, d.y - z.y) <= d.r);
    if (z.visible && !z.seen) {
      z.seen = true;
      w.stats.sighted++;
      w.gainAuthority(AUTHORITY.sighting, 'sightings');
    }
  }
  for (const s of w.shelters) {
    if (s.discovered || !w.visible[grid.cellAt(s.x, s.y)]) continue;
    s.discovered = true;
    announceLandmark(w, s);
    deployStationedSquad(w, s);
  }
  discoverFinds(w);
}

/** What can see stalkers, and how far: squads up close, floodlit gun nests, thermal watchtowers. */
function stalkerDetectors(w: World): { x: number; y: number; r: number }[] {
  const out: { x: number; y: number; r: number }[] = [];
  for (const q of w.squads) if (!q.dead) out.push({ x: q.x, y: q.y, r: DEFENCE.squadDetect });
  for (const s of w.structures) {
    if (s.dead || s.idle) continue;
    if (s.kind === 'gunNest' && nestDetects(s)) out.push({ x: s.x, y: s.y, r: nestRange(s) });
    if (s.kind === 'watchtower' && towerDetects(s) > 0) out.push({ x: s.x, y: s.y, r: towerDetects(s) });
  }
  return out;
}

/** Thermal cameras: homes with a carrier inside, within range, are flagged. */
function spotCarriers(w: World, x: number, y: number, radius: number): void {
  for (const h of w.homes) {
    if (h.suspected || !h.active || h.incubating.length === 0 || Math.hypot(h.x - x, h.y - y) > radius) continue;
    h.suspected = true;
    w.say('info', 'warn', `Thermal cameras show a carrier inside a home ${w.places.describe(h.x, h.y)}`, h);
  }
}

export interface Looker {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  /** Until when it keeps facing a threat it turned to, instead of scanning. */
  alertUntil?: number;
}

/**
 * Where a unit is looking: its direction of travel; when still, a threat it has turned to face,
 * or otherwise a slow scan either side of its heading.
 */
export function lookDirection(w: World, u: Looker): number {
  if (moving(u)) return Math.atan2(u.vy, u.vx);
  if ((u.alertUntil ?? 0) > w.t) return u.heading;
  return u.heading + Math.sin(w.t * VISION.cone.scanSpeed + u.id) * VISION.cone.scanSwing;
}

const moving = (u: Looker) => Math.abs(u.vx) + Math.abs(u.vy) > 0.25;

/**
 * A unit standing still turns to face trouble: any zombie it can hear close by, even behind it,
 * or one in sight (seen by anything of yours) that is closing in within its cone's reach.
 */
function faceThreat(w: World, u: Looker, sightRange: number): void {
  if (moving(u)) return;
  const heard = w.zombieHash.nearest(u.x, u.y, VISION.hearing, (z) => !z.dead);
  const seen =
    heard ??
    w.zombieHash.nearest(u.x, u.y, sightRange, (z) => !z.dead && z.visible && (u.x - z.x) * z.vx + (u.y - z.y) * z.vy > 0);
  if (!seen) return;
  u.heading = Math.atan2(seen.y - u.y, seen.x - u.x);
  u.alertUntil = w.t + VISION.alertSeconds;
}

function stampCone(w: World, x: number, y: number, angle: number, radius: number, halfAngle: number): void {
  const { grid } = w;
  const r = Math.max(1, Math.round(radius / CELL));
  const cx = Math.floor(x / CELL);
  const cy = Math.floor(y / CELL);
  const cos = Math.cos(halfAngle);
  const dx0 = Math.cos(angle);
  const dy0 = Math.sin(angle);
  for (let dy = -r; dy <= r; dy++) {
    const yy = cy + dy;
    if (yy < 0 || yy >= grid.h) continue;
    for (let dx = -r; dx <= r; dx++) {
      const xx = cx + dx;
      if (xx < 0 || xx >= grid.w) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r || (d2 > 0 && (dx * dx0 + dy * dy0) / Math.sqrt(d2) < cos)) continue;
      const i = yy * grid.w + xx;
      w.visible[i] = 1;
      w.explored[i] = 1;
    }
  }
}

function stampCircle(w: World, x: number, y: number, radius: number): void {
  const { grid } = w;
  const r = Math.max(1, Math.round(radius / CELL));
  const cx = Math.floor(x / CELL);
  const cy = Math.floor(y / CELL);
  const r2 = r * r;
  for (let dy = -r; dy <= r; dy++) {
    const yy = cy + dy;
    if (yy < 0 || yy >= grid.h) continue;
    const span = Math.floor(Math.sqrt(r2 - dy * dy));
    const x0 = Math.max(0, cx - span);
    const x1 = Math.min(grid.w - 1, cx + span);
    const row = yy * grid.w;
    w.visible.fill(1, row + x0, row + x1 + 1);
    w.explored.fill(1, row + x0, row + x1 + 1);
  }
}

export const isVisible = (w: World, x: number, y: number) => {
  const cell = w.grid.cellAt(x, y);
  return cell >= 0 && w.visible[cell] === 1;
};
