import { DUTIES, SHELTER } from './config.ts';
import { foodLasts, storeOf } from './supplies.ts';
import type { Shelter, World } from './world.ts';

const STEP_S = 1;

/** The most people a shelter can spare for duties: the rest are children, the old and the frightened. */
export const spareHands = (s: Shelter) => Math.floor(s.occupants * DUTIES.spareShare);

/** How many people a shelter wants on each duty right now: the player's numbers, or its own judgement on auto. */
export function dutyTargets(w: World, s: Shelter): { scavenge: number; protect: number } {
  const hands = spareHands(s);
  if (!s.duties.auto) return { scavenge: Math.min(hands, s.duties.scavenge), protect: Math.min(hands, s.duties.protect) };
  const threatened = w.t - s.lastAttackedAt < DUTIES.threatMemoryS || !!w.zombieHash.nearest(s.x, s.y, DUTIES.threatRadius, (z) => !z.dead);
  const hungry = foodLasts(w, s) < DUTIES.autoScavengeBelowS;
  const share = Math.ceil(hands * DUTIES.autoShare);
  return { protect: threatened ? share : 0, scavenge: hungry && !threatened ? share : 0 };
}

/**
 * Sends scavengers out from shelters that need them and brings them back with whatever they found
 * (and fewer of them, if the streets were dangerous); posts protectors on the doors.
 */
export function updateDuties(w: World, dt: number): void {
  w.dutyTimer -= dt;
  if (w.dutyTimer > 0) return;
  w.dutyTimer = STEP_S;
  for (const s of w.shelters) {
    if (s.overrun && s.scavenging.out > 0 && w.t >= s.scavenging.back) {
      // Nothing to come back to: they stay out on the streets.
      for (let i = 0; i < s.scavenging.out; i++) w.spawnCivilian(s.x + w.rng.range(-6, 6), s.y + w.rng.range(-6, 6), 'shelter');
      s.scavenging = { out: 0, back: 0 };
    }
    if (!s.active || s.overrun) continue;
    const want = dutyTargets(w, s);
    s.protectors = want.protect;
    if (s.scavenging.out > 0 && w.t >= s.scavenging.back) returnScavengers(w, s);
    if (s.scavenging.out === 0 && want.scavenge > 0) sendScavengers(w, s, want.scavenge);
  }
}

function sendScavengers(w: World, s: Shelter, n: number): void {
  const out = Math.min(n, s.occupants);
  if (out <= 0) return;
  s.occupants -= out;
  s.scavenging = { out, back: w.t + w.rng.range(...DUTIES.tripSeconds) };
}

function returnScavengers(w: World, s: Shelter): void {
  const { out } = s.scavenging;
  s.scavenging = { out: 0, back: 0 };
  let danger = 0;
  w.zombieHash.forEachWithin(s.x, s.y, DUTIES.searchRadius, (z) => {
    if (!z.dead) danger++;
  });
  let back = 0;
  let bitten = 0;
  for (let i = 0; i < out; i++) {
    const roll = w.rng.next();
    if (roll < Math.min(DUTIES.maxLoss, danger * DUTIES.lossPerZombie)) continue;
    if (roll < Math.min(DUTIES.maxLoss, danger * DUTIES.lossPerZombie) * (1 + DUTIES.bittenShare)) bitten++;
    else back++;
  }
  s.occupants += back;
  // Someone bitten out there comes home without knowing; it shows when they turn.
  for (let i = 0; i < bitten; i++) s.incubating.push(w.rng.range(...DUTIES.bittenIncubation));
  const store = storeOf(w, s);
  const found: string[] = [];
  for (const [r, [lo, hi]] of Object.entries(DUTIES.loot) as [keyof typeof DUTIES.loot, [number, number]][]) {
    const amount = Math.round(w.rng.range(lo, hi) * (back + bitten));
    if (amount <= 0) continue;
    store[r] += amount;
    w.stats.gathered[r] += amount;
    found.push(`${amount} ${r}`);
  }
  discoverAround(w, s);
  const lost = out - back - bitten;
  w.say('supply', lost > 0 ? 'warn' : 'good', `Scavengers back at ${s.name}${found.length ? ` with ${found.join(', ')}` : ' empty-handed'}${lost > 0 ? `; ${lost} did not return` : ''}`, s);
}

/** Scavengers bring back word of what is around: nearby finds become known. */
function discoverAround(w: World, s: Shelter): void {
  for (const f of w.finds) {
    if (f.discovered) continue;
    if (Math.hypot(w.grid.centreX(f.cell) - s.x, w.grid.centreY(f.cell) - s.y) < DUTIES.searchRadius) f.discovered = true;
  }
}

/** Protectors on the doors soften every blow the building takes. */
export const protectorShield = (s: Shelter) => Math.min(DUTIES.maxShield, s.protectors * DUTIES.shieldPerProtector);

/** Protectors with weapons fire like an extra level of guards, from the building's ammo. */
export const effectiveGuards = (s: Shelter) => Math.min(SHELTER.maxGuards, s.guards + Math.floor(s.protectors / DUTIES.protectorsPerGuard));
