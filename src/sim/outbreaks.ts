import { VIRUS } from './config.ts';
import { evolve } from './virus.ts';
import type { Point, World } from './world.ts';

/** An exact site covers the spot itself; reports from the fog cover a search area around it. */
const EXACT_RADIUS_M = 60;
const REPORTED_RADIUS_M = 140;
/** A reported site is drawn this far (at most) from where it really is. */
const REPORT_JITTER_M = 70;
/** Zombies this far outside a site's circle still count as part of it. */
const SITE_MARGIN_M = 40;
/** A site is contained once it has had no zombies at all for this long. */
const CONTAIN_S = 20;
const CHECK_EVERY_S = 1;

/**
 * Records where infection has broken out. Outbreaks the player saw happen are pinned exactly;
 * ones that happened in the fog become a rough search area. Either stays until every zombie
 * around it, seen or not, has been dealt with.
 */
export function reportOutbreak(w: World, at: Point, seen: boolean): void {
  const radius = seen ? EXACT_RADIUS_M : REPORTED_RADIUS_M;
  const near = w.outbreaks.find((o) => !o.contained && Math.hypot(o.x - at.x, o.y - at.y) < Math.max(o.radius, radius));
  if (near) {
    // A new sighting inside a rough report pins it down.
    if (seen && !near.precise) Object.assign(near, { x: at.x, y: at.y, radius, precise: true });
    near.quietSince = w.t;
    return;
  }
  const a = w.rng.next() * Math.PI * 2;
  const off = seen ? 0 : REPORT_JITTER_M * Math.sqrt(w.rng.next());
  const x = at.x + Math.cos(a) * off;
  const y = at.y + Math.sin(a) * off;
  w.outbreaks.push({ x, y, t: w.t, place: w.places.describe(x, y), radius, precise: seen, contained: false, quietSince: w.t, trueX: at.x, trueY: at.y });
}

/** Whether anything at a point is in view right now. */
export const seenAt = (w: World, p: Point) => w.visible[w.grid.cellAt(p.x, p.y)] === 1;

export function updateOutbreaks(w: World, dt: number): void {
  w.outbreakTimer -= dt;
  if (w.outbreakTimer > 0) return;
  w.outbreakTimer = CHECK_EVERY_S;
  for (const o of w.outbreaks) {
    if (o.contained) continue;
    let active = false;
    w.zombieHash.forEachWithin(o.x, o.y, o.radius + SITE_MARGIN_M, (z) => {
      if (!z.dead) active = true;
    });
    if (active) {
      o.quietSince = w.t;
      continue;
    }
    if (w.t - o.quietSince < CONTAIN_S) continue;
    o.contained = true;
    evolve(w, VIRUS.points.contained);
    w.say('outbreak', 'good', `Outbreak ${o.place} contained`, o);
  }
}

export const activeOutbreaks = (w: World) => w.outbreaks.filter((o) => !o.contained);
