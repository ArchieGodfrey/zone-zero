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
  w.outbreaks.push({ x, y, t: w.t, place: w.places.describe(x, y), radius, precise: seen, contained: false, quietSince: w.t, trueX: at.x, trueY: at.y, known: seen });
}

/** Whether anything at a point is in view right now. */
export const seenAt = (w: World, p: Point) => w.visible[w.grid.cellAt(p.x, p.y)] === 1;

export function updateOutbreaks(w: World, dt: number): void {
  w.outbreakTimer -= dt;
  if (w.outbreakTimer > 0) return;
  w.outbreakTimer = CHECK_EVERY_S;
  for (const o of w.outbreaks) {
    if (o.contained) continue;
    if (!o.known) discover(w, o);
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
    if (o.known) w.say('outbreak', 'good', `Outbreak ${o.place} contained`, o);
  }
}

/** Outbreaks the player knows of and that are still running: the only ones shown anywhere. */
export const activeOutbreaks = (w: World) => w.outbreaks.filter((o) => o.known && !o.contained);
export const knownOutbreaks = (w: World) => w.outbreaks.filter((o) => o.known);

/** Found when its spot comes into view, or one of its zombies is seen. */
function discover(w: World, o: World['outbreaks'][number]): void {
  let seen = seenAt(w, { x: o.trueX, y: o.trueY });
  if (!seen) {
    w.zombieHash.forEachWithin(o.trueX, o.trueY, o.radius + SITE_MARGIN_M, (z) => {
      if (!z.dead && z.visible) seen = true;
    });
  }
  if (!seen) return;
  Object.assign(o, { known: true, precise: true, x: o.trueX, y: o.trueY, radius: EXACT_RADIUS_M, place: w.places.describe(o.trueX, o.trueY) });
  w.say('outbreak', 'danger', `Outbreak found ${o.place}`, o);
}
