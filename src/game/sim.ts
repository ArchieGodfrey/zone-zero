import { buildGrid, type Grid } from '../map/grid.ts';
import type { MapData } from '../map/types.ts';
import { darknessAt, minuteOfDay } from './core/clock.ts';
import type { Feature } from './core/feature.ts';
import type { Point } from './core/types.ts';
import { World } from './core/world.ts';
import { begin, campaign } from './features/campaign/feature.ts';
import { city } from './features/city/feature.ts';
import { cure, fundResearch, openLab } from './features/cure/feature.ts';
import { infection } from './features/infection/feature.ts';
import { boardUp, evacuate, evacuateHome, fortify, measures, reassure, responseTeam, setCityMeasure, setMeasure } from './features/measures/feature.ts';
import { abilities, buildBarricade, callStrike, dropSquad, soundSiren } from './features/abilities/feature.ts';
import type { CityMeasureId, MeasureId } from './features/measures/types.ts';
import { huntWith, moveSquads, squads } from './features/squads/feature.ts';
import { zombies } from './features/zombies/feature.ts';
import { virus } from './features/virus/feature.ts';

/** Seconds of game time per tick: the sim always steps by this, whatever the frame rate. */
export const TICK = 0.05;

/** Set up in this order; ticked in this order (the city has no tick of its own). */
const FEATURES: Feature[] = [city, zombies, virus, infection, measures, cure, abilities, squads, campaign];

export type Action =
  | { kind: 'begin' }
  | { kind: 'measure'; district: number; measure: MeasureId; on: boolean }
  | { kind: 'evacuate'; district: number }
  | { kind: 'response'; district: number }
  | { kind: 'move'; squads: number[]; to: Point }
  | { kind: 'fund' }
  | { kind: 'squad'; at: Point }
  | { kind: 'siren'; at: Point }
  | { kind: 'strike'; at: Point }
  | { kind: 'barricade'; from: Point; to: Point }
  | { kind: 'evacuate-home'; home: number }
  | { kind: 'board-up'; building: { kind: 'home' | 'shelter'; id: number } }
  | { kind: 'hunt'; squads: number[]; district: number }
  | { kind: 'open-lab'; shelter: number }
  | { kind: 'city-measure'; measure: CityMeasureId; on: boolean }
  | { kind: 'fortify'; district: number }
  | { kind: 'reassure'; district: number };

export interface LoggedAction {
  tick: number;
  action: Action;
}

/** A run: the world, its features, and every action taken, so a run can be replayed from its seed. */
export class Sim {
  readonly world: World;
  readonly log: LoggedAction[] = [];

  constructor(map: MapData, grid: Grid, seed: number) {
    this.world = new World(map, grid, seed);
    for (const f of FEATURES) f.init?.(this.world);
  }

  static replay(map: MapData, seed: number, log: readonly LoggedAction[], untilTick: number): Sim {
    const sim = new Sim(map, buildGrid(map), seed);
    for (const entry of log) {
      if (entry.tick > untilTick) break;
      sim.runUntil(entry.tick);
      sim.apply(entry.action);
    }
    sim.runUntil(untilTick);
    return sim;
  }

  runUntil(tick: number): void {
    while (this.world.ticks < tick && this.world.status === 'running') this.step(TICK);
  }

  step(dt: number): void {
    const w = this.world;
    if (w.status !== 'running') return;
    w.t += dt;
    w.ticks++;
    w.dark = darknessAt(minuteOfDay(w));
    for (const f of FEATURES) f.tick?.(w, dt);
  }

  /** Records and performs an action. Failed ones are recorded too, so replays match exactly. */
  apply(action: Action): boolean {
    this.log.push({ tick: this.world.ticks, action });
    const w = this.world;
    const district = 'district' in action ? w.city.districts[action.district] : undefined;
    switch (action.kind) {
      case 'begin':
        return begin(w);
      case 'measure':
        return !!district && setMeasure(w, district, action.measure, action.on);
      case 'evacuate':
        return !!district && evacuate(w, district);
      case 'response':
        return !!district && responseTeam(w, district);
      case 'move':
        return moveSquads(w, action.squads, action.to) > 0;
      case 'fund':
        return fundResearch(w);
      case 'squad':
        return dropSquad(w, action.at);
      case 'siren':
        return soundSiren(w, action.at);
      case 'strike':
        return callStrike(w, action.at);
      case 'barricade':
        return buildBarricade(w, action.from, action.to);
      case 'evacuate-home':
        return !!w.city.homes[action.home] && evacuateHome(w, w.city.homes[action.home]);
      case 'board-up': {
        const b = action.building;
        const place = b.kind === 'home' ? w.city.homes[b.id] : w.city.shelters[b.id];
        return !!place && boardUp(w, place);
      }
      case 'city-measure':
        return setCityMeasure(w, action.measure, action.on);
      case 'fortify':
        return !!district && fortify(w, district);
      case 'reassure':
        return !!district && reassure(w, district);
      case 'open-lab':
        return !!w.city.shelters[action.shelter] && openLab(w, w.city.shelters[action.shelter]);
      case 'hunt':
        return huntWith(w, action.squads, action.district) > 0;
    }
  }
}
