import { VISION } from './config.ts';
import { discoverFinds } from './exploration.ts';
import { announceLandmark } from './landmarks.ts';
import type { World } from './world.ts';

/** Marks which zombies are in view, and the buildings and finds in districts you know. */
export function updateVision(w: World, dt: number): void {
  w.visionTimer -= dt;
  if (w.visionTimer > 0) return;
  w.visionTimer = VISION.refreshSeconds;
  computeVision(w);
}

export function computeVision(w: World): void {
  const { grid } = w;
  // No sight lines: everything in a district you know is in view, and nothing under the fog is.
  const known = w.knownCells;
  if (known.length === w.visible.length) {
    w.visible.set(known);
    w.explored.set(known);
  } else {
    w.visible.fill(1);
    w.explored.fill(1);
  }
  for (const z of w.zombies) {
    const cell = grid.cellAt(z.x, z.y);
    z.visible = cell >= 0 && w.visible[cell] === 1;
    if (z.visible && !z.seen) {
      z.seen = true;
      w.stats.sighted++;
    }
  }
  for (const s of w.shelters) {
    if (s.discovered || !w.visible[grid.cellAt(s.x, s.y)]) continue;
    s.discovered = true;
    announceLandmark(w, s);
  }
  discoverFinds(w);
}
