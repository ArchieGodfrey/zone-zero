import { RADIO } from './config.ts';
import { settlements } from './director.ts';
import { completeStructure } from './structures.ts';
import type { Find, Shelter, World } from './world.ts';

/**
 * The radio mast: the way out. A landmark somewhere far from the first settlement; claim it,
 * repair it, power it and broadcast. Contact brings rare supply drops and, after two days, a rescue
 * flight: the run is won if the mast is still held when it lands. Broadcasting is loud, and the
 * dead come to the mast.
 */
export type RadioStep = 'repair' | 'power' | 'broadcast';

/** Picks the mast: the biggest building in the far part of the map from the start. */
export function chooseMast(w: World): void {
  const far = w.shelters.filter((s) => s.active && !s.secured && Math.hypot(s.x - w.hq.x, s.y - w.hq.y) >= RADIO.minDistance);
  const pool = far.length ? far : w.shelters.filter((s) => s.active && !s.secured);
  if (pool.length === 0) return;
  const mast = pool.reduce((a, b) => (b.levels * b.capacity > a.levels * a.capacity ? b : a));
  w.radio.mast = mast.id;
  mast.landmark = 'radio';
}

export const mastOf = (w: World): Shelter | undefined => (w.radio.mast >= 0 ? w.shelters[w.radio.mast] : undefined);
export const mastHeld = (w: World) => {
  const m = mastOf(w);
  return !!m && m.secured && !m.overrun;
};
export const inContact = (w: World) => w.radio.contactAt >= 0;

/** What the next step costs and whether it can be taken now. */
export function nextStep(w: World): { step: RadioStep; ready: boolean; why: string } | null {
  if (!mastHeld(w)) return null;
  const r = w.radio;
  if (!r.repaired) return { step: 'repair', ready: w.canAfford(RADIO.repairCost), why: 'The mast is wrecked: rebuild it' };
  if (!r.powered) return { step: 'power', ready: w.canAfford(RADIO.powerCost), why: 'It needs fuel for its generator' };
  if (r.contactAt < 0) return { step: 'broadcast', ready: true, why: 'Ready to broadcast' };
  return null;
}

export function radioStep(w: World, step: RadioStep): boolean {
  const next = nextStep(w);
  if (!next || next.step !== step) return false;
  const r = w.radio;
  const mast = mastOf(w) as Shelter;
  if (step === 'repair') {
    if (!w.spend(RADIO.repairCost, 'repairing the mast')) return false;
    r.repaired = true;
    w.say('secured', 'good', `The mast at ${mast.name} is repaired`, mast);
  } else if (step === 'power') {
    if (!w.spend(RADIO.powerCost, 'powering the mast')) return false;
    r.powered = true;
    w.say('secured', 'good', `The mast at ${mast.name} has power`, mast);
  } else {
    r.contactAt = w.t;
    r.rescueAt = w.t + RADIO.rescueAfter;
    r.nextDrop = w.t + RADIO.dropEvery;
    r.nextLure = w.t;
    w.say('setpiece', 'good', 'Contact! A voice answers from outside the city: a rescue flight in two days, and supplies when they can. Hold the mast.', mast);
  }
  return true;
}

export function updateRadio(w: World): void {
  const r = w.radio;
  if (r.contactAt < 0) return;
  const mast = mastOf(w);
  if (!mast || !mastHeld(w)) {
    r.contactAt = -1;
    r.rescueAt = -1;
    r.repaired = false;
    w.say('setpiece', 'danger', 'The radio has gone silent: the mast is lost. Retake and repair it.');
    return;
  }
  if (w.t >= r.nextLure) {
    // The broadcast carries: everything dead nearby hears it.
    r.nextLure = w.t + RADIO.lureEvery;
    const door = mast.doors.find((d) => w.grid.open(d)) ?? mast.doors[0];
    const siren = completeStructure(w, 'siren', door);
    siren.until = w.t + RADIO.lureSeconds;
    siren.building = mast.id;
  }
  if (w.t >= r.nextDrop) {
    r.nextDrop = w.t + RADIO.dropEvery;
    supplyDrop(w);
  }
  if (!w.endless && w.status === 'running' && w.t >= r.rescueAt) {
    w.status = 'won';
    w.winRoute = 'rescue';
    w.say('run-won', 'good', 'The rescue flight has landed at the mast. Everyone you held on to is going home.');
  }
}

/** A parachute of supplies near one of your settlements: it has to be fetched. */
function supplyDrop(w: World): void {
  const held = settlements(w);
  if (held.length === 0) return;
  const s = w.rng.pick(held);
  const a = w.rng.next() * Math.PI * 2;
  const cell = w.grid.nearestOpen(w.grid.cellAt(s.x + Math.cos(a) * RADIO.dropDistance, s.y + Math.sin(a) * RADIO.dropDistance), 10);
  if (cell < 0) return;
  const drop: Find = {
    id: w.newId(),
    kind: 'cache',
    x: w.grid.centreX(cell),
    y: w.grid.centreY(cell),
    cell,
    homeId: -1,
    cache: { ...RADIO.drop },
    survivors: 0,
    equipment: null,
    blueprint: null,
    discovered: true,
    collected: false,
  };
  w.finds.push(drop);
  w.say('find', 'good', `A supply drop has come down ${w.places.describe(drop.x, drop.y)}: send someone to fetch it`, drop);
}
