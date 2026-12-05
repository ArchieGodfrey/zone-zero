import type { World } from './world.ts';

/** Fixed for the run, rebuilt every tick, or too big to copy: left out of a snapshot. */
const SKIP = new Set([
  'map',
  'grid',
  'rng',
  'events',
  'places',
  'zombieField',
  'homeField',
  'shelterField',
  'exitField',
  'huntField',
  'sirenField',
  'lureField',
  'targetFields',
  'zombieHash',
  'civHash',
  'doorOf',
  'homeDoorOf',
  'sharedHomeDoors',
  'senseMask',
  'visible',
  'exitCells',
]);

export interface Snapshot {
  state: Record<string, unknown>;
  barricade: Uint8Array;
  blocked: Uint8Array;
  rng: number;
}

/** Everything a day action can change, copied in one go so references between its parts survive. */
export function takeSnapshot(w: World): Snapshot {
  const own: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(w)) if (!SKIP.has(k) && typeof v !== 'function') own[k] = v;
  return {
    state: structuredClone(own),
    barricade: w.grid.barricade.slice(),
    blocked: w.grid.blocked.slice(),
    rng: (w.rng as unknown as { state: number }).state,
  };
}

export function restoreSnapshot(w: World, snap: Snapshot): void {
  const target = w as unknown as Record<string, unknown>;
  // A copy of the copy, so the same snapshot could be restored again.
  const state = structuredClone(snap.state);
  for (const [k, v] of Object.entries(state)) {
    const cur = target[k];
    if (ArrayBuffer.isView(cur) && ArrayBuffer.isView(v) && (cur as Uint8Array).length === (v as Uint8Array).length) (cur as Uint8Array).set(v as Uint8Array);
    else target[k] = v;
  }
  w.grid.barricade.set(snap.barricade);
  w.grid.blocked.set(snap.blocked);
  (w.rng as unknown as { state: number }).state = snap.rng;
  // Everything drawn from these is rebuilt.
  w.structureVersion++;
  w.barricadeVersion++;
  w.directiveVersion++;
  w.zoneVersion++;
  w.routesDirty = true;
  w.sheltersDirty = true;
  w.homesDirty = true;
}
