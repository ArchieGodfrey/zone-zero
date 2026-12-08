import { buildGrid, type Grid } from '../map/grid.ts';
import type { MapData } from '../map/types.ts';
import { darknessAt, minuteOfDay } from './core/clock.ts';
import type { Feature } from './core/feature.ts';
import type { Point } from './core/types.ts';
import { World } from './core/world.ts';
import { begin, campaign } from './features/campaign/feature.ts';
import { city } from './features/city/feature.ts';
import { cure, openLab, pickBreakthrough } from './features/cure/feature.ts';
import { holdDeparture, screenDeparture, setStationMode } from './features/transport/feature.ts';
import type { StationMode } from './features/transport/types.ts';
import type { BreakthroughId } from './features/cure/types.ts';
import type { Behaviour, UnlockId } from './features/squads/types.ts';
import { infection } from './features/infection/feature.ts';
import { answerIncident, evacuate, fortify, measureEverywhere, measures, sendTeam, setMeasure, siren, strike, terminate } from './features/measures/feature.ts';
import { dispatch, prioritise, queueFirst, queueJob, unqueue } from './features/dispatch/feature.ts';
import type { Job } from './features/dispatch/types.ts';
import type { IncidentAnswer, MeasureId, TeamId } from './features/measures/types.ts';
import { huntWith, moveSquads, setBehaviour, squads, unlock } from './features/squads/feature.ts';
import { zombies } from './features/zombies/feature.ts';
import { virus } from './features/virus/feature.ts';
import { transport } from './features/transport/feature.ts';
import { addStop, scientists, sendScientist } from './features/scientists/feature.ts';
import { testing } from './features/testing/feature.ts';
import { noise } from './features/noise/feature.ts';
import { wards } from './features/wards/feature.ts';
import { quarantineHome } from './features/wards/api.ts';

/** Seconds of game time per tick: the sim always steps by this, whatever the frame rate. */
export const TICK = 0.05;

/** Set up in this order; ticked in this order (the city has no tick of its own). */
const FEATURES: Feature[] = [city, noise, zombies, virus, cure, infection, measures, squads, wards, scientists, dispatch, transport, testing, campaign];

export type Action =
  | { kind: 'begin' }
  | { kind: 'measure'; district: number; measure: MeasureId; on: boolean }
  | { kind: 'measure-all'; measure: MeasureId; on: boolean }
  | { kind: 'incident'; id: number; answer: IncidentAnswer }
  | { kind: 'queue'; job: Job }
  | { kind: 'prioritise'; job: Job }
  | { kind: 'unqueue'; id: number }
  | { kind: 'queue-first'; id: number }
  | { kind: 'evacuate'; district: number }
  | { kind: 'fortify'; district: number }
  | { kind: 'strike'; district: number }
  | { kind: 'siren'; at: Point }
  | { kind: 'team'; district: number; team: TeamId }
  | { kind: 'move'; squads: number[]; to: Point }
  | { kind: 'hunt'; squads: number[]; district: number }
  | { kind: 'open-lab'; shelter: number }
  | { kind: 'scientist'; home: number }
  | { kind: 'scientist-stop'; scientist: number; home: number }
  | { kind: 'breakthrough'; id: BreakthroughId }
  | { kind: 'unlock'; id: UnlockId }
  | { kind: 'behaviour'; squad: number; mode: Behaviour }
  | { kind: 'terminate'; home: number }
  | { kind: 'quarantine-home'; home: number }
  | { kind: 'station'; line: number; mode: StationMode }
  | { kind: 'hold'; line: number }
  | { kind: 'screen'; line: number };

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
      case 'measure-all':
        return measureEverywhere(w, action.measure, action.on) > 0;
      case 'incident':
        return answerIncident(w, action.id, action.answer);
      case 'queue':
        return queueJob(w, action.job);
      case 'prioritise':
        return prioritise(w, action.job);
      case 'unqueue':
        return unqueue(w, action.id);
      case 'queue-first':
        return queueFirst(w, action.id);
      case 'evacuate':
        return !!district && evacuate(w, district);
      case 'fortify':
        return !!district && fortify(w, district);
      case 'strike':
        return !!district && strike(w, district);
      case 'siren':
        return siren(w, action.at);
      case 'team':
        return !!district && sendTeam(w, district, action.team);
      case 'move':
        return moveSquads(w, action.squads, action.to) > 0;
      case 'hunt':
        return huntWith(w, action.squads, action.district) > 0;
      case 'open-lab':
        return !!w.city.shelters[action.shelter] && openLab(w, w.city.shelters[action.shelter]);
      case 'breakthrough':
        return pickBreakthrough(w, action.id);
      case 'unlock':
        return unlock(w, action.id);
      case 'behaviour':
        return setBehaviour(w, action.squad, action.mode);
      case 'scientist-stop':
        return !!w.city.homes[action.home] && addStop(w, action.scientist, w.city.homes[action.home]);
      case 'scientist':
        return !!w.city.homes[action.home] && sendScientist(w, w.city.homes[action.home]);
      case 'terminate':
        return !!w.city.homes[action.home] && terminate(w, w.city.homes[action.home]);
      case 'quarantine-home':
        return !!w.city.homes[action.home] && quarantineHome(w, w.city.homes[action.home]);
      case 'station':
        return setStationMode(w, action.line, action.mode);
      case 'hold':
        return holdDeparture(w, action.line);
      case 'screen':
        return screenDeparture(w, action.line);
    }
  }
}
