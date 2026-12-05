import { evolve } from './virus.ts';
import { reportOutbreak, seenAt } from './outbreaks.ts';
import { civilianWalkFactor } from './clock.ts';
import { CIVILIAN, CHECKPOINT, HOME, PANIC, AUTHORITY, VIRUS } from './config.ts';
import { redirect } from './directives.ts';
import { targetField } from './fields.ts';
import type { FlowField } from './flowfield.ts';
import { UNREACHED } from './flowfield.ts';
import { enterHome, intactHomeAt } from './homes.ts';
import { moveToward, wander } from './movement.ts';
import { headline } from './narrative.ts';
import { addPanic, recordBreach } from './panic.ts';
import { admit } from './shelters.ts';
import type { Civilian, World } from './world.ts';

const FLEE_STEP_M = 6;

export const isHealthy = (c: Civilian) => c.incubation < 0;
export const isSymptomatic = (c: Civilian) => c.incubation >= 0 && c.incubation < CIVILIAN.symptomaticAt;

export function infect(w: World, c: Civilian): void {
  // Vaccinated people are knocked about but not infected.
  if (c.immune) {
    c.intent = 'flee';
    c.timer = CIVILIAN.fleeSeconds;
    return;
  }
  c.incubation = w.rng.range(...CIVILIAN.incubation) * (w.mutations.includes('dormant') ? VIRUS.longIncubation : 1);
  c.intent = 'flee';
  c.timer = CIVILIAN.fleeSeconds;
  w.stats.bitten++;
  evolve(w, VIRUS.points.bite);
  // Only what someone of yours witnesses reaches the public; attacks in the fog go unreported.
  if (seenAt(w, c)) addPanic(w, PANIC.bite, 'bites', c);
  if (w.stats.bitten === 1) headline(w, 'first-bite', w.places.describe(c.x, c.y));
}

export function updateCivilians(w: World, dt: number): void {
  const { grid } = w;
  const fleeSeconds = CIVILIAN.fleeSeconds * (w.panic >= PANIC.bands.panicked ? 2 : 1);
  for (let k = 0; k < w.civilians.length; k++) {
    const c = w.civilians[k];
    if (c.dead) continue;
    const ox = c.x;
    const oy = c.y;
    if (c.incubation >= 0) {
      c.incubation -= dt;
      if (c.incubation <= 0) {
        c.dead = true;
        w.stats.turned++;
        evolve(w, VIRUS.points.turned);
        w.spawnZombie(c.x, c.y);
        reportOutbreak(w, c, seenAt(w, c));
        continue;
      }
    }

    if (c.intent !== 'flee' && (w.ticks + k) % CIVILIAN.awareCheckEveryTicks === 0) {
      if (w.zombieHash.nearest(c.x, c.y, CIVILIAN.awareRadius, (z) => !z.dead)) {
        c.intent = 'flee';
        c.timer = fleeSeconds;
        if (seenAt(w, c)) addPanic(w, PANIC.sighting, 'sightings', c);
      }
    }
    act(w, c, grid.cellAt(c.x, c.y), dt);
    c.vx = (c.x - ox) / dt;
    c.vy = (c.y - oy) / dt;
  }
}

function act(w: World, c: Civilian, cell: number, dt: number): void {
  switch (c.intent) {
    case 'idle':
      wander(w, c, CIVILIAN.wander * dt, cell);
      c.timer -= dt;
      if (c.timer <= 0) redirect(w, c);
      return;

    case 'flee': {
      c.timer -= dt;
      const z = w.zombieHash.nearest(c.x, c.y, CIVILIAN.fleeLookRadius, (q) => !q.dead);
      if (z) {
        const dx = c.x - z.x;
        const dy = c.y - z.y;
        const len = Math.hypot(dx, dy) || 1;
        moveToward(w, c, c.x + (dx / len) * FLEE_STEP_M, c.y + (dy / len) * FLEE_STEP_M, speedOf(w, c) * dt, cell);
      } else {
        wander(w, c, speedOf(w, c) * 0.5 * dt, cell);
      }
      if (c.timer <= 0) redirect(w, c);
      return;
    }

    case 'errand': {
      // At a shop or public building's door: a moment inside, then home.
      if (w.doorOf[cell] >= 0 && c.timer <= 0) c.timer = w.rng.range(...HOME.errandStay);
      if (c.timer > 0) {
        c.timer -= dt;
        if (c.timer <= 0) c.intent = 'home';
        return;
      }
      follow(w, c, w.shelterField, cell, dt);
      return;
    }

    case 'home': {
      const home = intactHomeAt(w, cell);
      if (home && enterHome(home, c)) {
        c.dead = true;
        return;
      }
      follow(w, c, w.homeField, cell, dt);
      return;
    }

    case 'shelter': {
      const shelterId = w.doorOf[cell];
      if (shelterId >= 0 && (c.targetShelter < 0 || c.targetShelter === shelterId)) {
        if (admit(w, w.shelters[shelterId], c)) {
          c.dead = true;
          return;
        }
      }
      let field = w.shelterField;
      if (c.targetShelter >= 0) {
        if (!w.shelters[c.targetShelter].accepting) c.targetShelter = -1;
        else field = targetField(w, c.targetShelter) ?? field;
      }
      // Nowhere left to shelter: leave the city instead.
      if (field.ready && !field.busy && field.dist[cell] === UNREACHED) c.intent = 'evacuate';
      follow(w, c, field, cell, dt);
      return;
    }

    case 'evacuate': {
      const checkpoint = w.checkpointOf[cell];
      if (checkpoint >= 0) {
        screen(w, c);
        return;
      }
      if (w.checkpoints.length === 0 && w.grid.isEdge(cell)) {
        leave(w, c);
        return;
      }
      follow(w, c, w.exitField, cell, dt);
    }
  }
}

function speedOf(w: World, c: Civilian): number {
  const running = c.intent === 'flee' || w.panic >= PANIC.bands.uneasy;
  const speed = running ? c.speed : CIVILIAN.walk * w.mods.civSpeed * civilianWalkFactor(w);
  return isSymptomatic(c) ? speed * CIVILIAN.symptomaticSlowdown : speed;
}

function follow(w: World, c: Civilian, field: FlowField, cell: number, dt: number): void {
  const next = field.next(cell);
  if (next >= 0) moveToward(w, c, w.grid.centreX(next) + c.jx, w.grid.centreY(next) + c.jy, speedOf(w, c) * dt, cell);
  else wander(w, c, speedOf(w, c) * 0.5 * dt, cell);
}

function leave(w: World, c: Civilian): void {
  c.dead = true;
  if (isHealthy(c)) {
    w.stats.evacuated++;
    w.day.evacuated++;
  } else {
    recordBreach(w, 'An infected evacuee slipped out of the zone', c);
  }
}

function screen(w: World, c: Civilian): void {
  if (isHealthy(c)) {
    leave(w, c);
    return;
  }
  const detect = CHECKPOINT.detectIncubating * (w.panic >= PANIC.bands.panicked ? 1 - PANIC.screeningMissWhenPanicked : 1);
  if (isSymptomatic(c) || w.rng.next() < detect) {
    c.dead = true;
    w.stats.quarantined++;
    w.samples++;
    w.gainAuthority(AUTHORITY.quarantined, 'quarantines');
    w.say('checkpoint', 'good', 'Checkpoint quarantined an infected evacuee', c);
  } else {
    c.dead = true;
    recordBreach(w, 'An infected evacuee got through a checkpoint undetected', c);
  }
}
