import { pointInPolygon } from '../map/geom.ts';
import { CELL } from '../map/grid.ts';
import type { Pt } from '../map/types.ts';
import { radioBroadcast } from './abilities.ts';
import { setAreaDirective } from './directives.ts';
import { applyUpgrade } from './shelters.ts';
import { isUnlocked } from './unlocks.ts';
import type { Plan, PlanAction, PlanTrigger, Sector, Stance, World } from './world.ts';

const CHECK_EVERY_S = 1;
/** Cells within this of a corridor's line count as on it. */
const CORRIDOR_HALF_WIDTH_M = 6;

/** Barricade orders are placed through the Sim facade (they share its cell rules and costs). */
export type PlaceBarricade = (x0: number, y0: number, x1: number, y1: number, fortified: boolean) => number;

export function addPlan(w: World, trigger: PlanTrigger, action: PlanAction, label: string): Plan | undefined {
  const needs = action.kind === 'barricade' ? 'fallback' : 'contingency';
  if (!isUnlocked(w, needs)) return undefined;
  const plan: Plan = { id: w.newId(), trigger, action, label, fired: false };
  w.plans.push(plan);
  return plan;
}

export function removePlan(w: World, id: number): boolean {
  const before = w.plans.length;
  w.plans = w.plans.filter((p) => p.id !== id);
  return w.plans.length < before;
}

/** Checks every plan's trigger and carries out the ones that have tripped, once each. */
export function updatePlans(w: World, dt: number, placeBarricade: PlaceBarricade): void {
  w.planTimer -= dt;
  if (w.planTimer > 0) return;
  w.planTimer = CHECK_EVERY_S;
  for (const p of w.plans) {
    if (p.fired || !tripped(w, p.trigger)) continue;
    p.fired = true;
    carryOut(w, p.action, placeBarricade);
    w.say('plan', 'warn', `Plan triggered: ${p.label}`, p.trigger.kind === 'threat' ? p.trigger : undefined);
  }
  w.plans = w.plans.filter((p) => !p.fired);
  applySectors(w);
}

function tripped(w: World, t: PlanTrigger): boolean {
  if (t.kind === 'panic') return w.panic >= t.above;
  let near = false;
  w.zombieHash.forEachWithin(t.x, t.y, t.radius, (z) => {
    if (!z.dead) near = true;
  });
  return near;
}

function carryOut(w: World, a: PlanAction, placeBarricade: PlaceBarricade): void {
  switch (a.kind) {
    case 'directive':
      setAreaDirective(w, a.polygon, a.directive, a.target);
      return;
    case 'barricade':
      placeBarricade(a.x0, a.y0, a.x1, a.y1, a.fortified);
      return;
    case 'siren': {
      const s = w.shelters[a.shelter];
      if (s) applyUpgrade(w, s, 'siren');
      return;
    }
    case 'broadcast':
      radioBroadcast(w);
  }
}

export function addSector(w: World, polygon: Pt[], stance: Stance): Sector | undefined {
  if (!isUnlocked(w, 'sectors') || polygon.length < 3) return undefined;
  const x = polygon.reduce((t, p) => t + p[0], 0) / polygon.length;
  const y = polygon.reduce((t, p) => t + p[1], 0) / polygon.length;
  const sector: Sector = { id: w.newId(), name: `Sector ${String.fromCharCode(65 + (w.sectors.length % 26))}`, polygon, stance, x, y };
  w.sectors.push(sector);
  return sector;
}

/** Squads posted inside a sector follow its stance. */
function applySectors(w: World): void {
  for (const sector of w.sectors) {
    for (const s of w.squads) {
      if (!s.dead && s.role !== 'sniper' && pointInPolygon(s.postX, s.postY, sector.polygon)) s.stance = sector.stance;
    }
  }
}

/** Whether a sector has been cleared: no zombie seen in it and no outbreak inside still open. */
export function sectorClear(w: World, sector: Sector): { clear: boolean; seen: number; outbreaks: number } {
  let seen = 0;
  for (const z of w.zombies) if (!z.dead && z.visible && pointInPolygon(z.x, z.y, sector.polygon)) seen++;
  const outbreaks = w.outbreaks.filter((o) => !o.contained && pointInPolygon(o.x, o.y, sector.polygon)).length;
  return { clear: seen === 0 && outbreaks === 0, seen, outbreaks };
}

export function addCorridor(w: World, points: Pt[]): boolean {
  if (!isUnlocked(w, 'corridors') || points.length < 2) return false;
  w.corridors.push({ id: w.newId(), points });
  rebuildCorridorMask(w);
  return true;
}

export function removeCorridor(w: World, id: number): void {
  w.corridors = w.corridors.filter((c) => c.id !== id);
  rebuildCorridorMask(w);
}

/** Marks every cell close to a corridor's line, for vehicle routing to prefer. */
export function rebuildCorridorMask(w: World): void {
  const { grid } = w;
  const mask = w.corridorMask;
  mask.fill(0);
  const r = Math.ceil(CORRIDOR_HALF_WIDTH_M / CELL);
  for (const c of w.corridors) {
    for (let k = 0; k < c.points.length - 1; k++) {
      const [x0, y0] = c.points[k];
      const [x1, y1] = c.points[k + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / CELL));
      for (let s = 0; s <= steps; s++) {
        const cx = Math.floor((x0 + ((x1 - x0) * s) / steps) / CELL);
        const cy = Math.floor((y0 + ((y1 - y0) * s) / steps) / CELL);
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const gx = cx + dx;
            const gy = cy + dy;
            if (gx >= 0 && gy >= 0 && gx < grid.w && gy < grid.h) mask[gy * grid.w + gx] = 1;
          }
        }
      }
    }
  }
}
