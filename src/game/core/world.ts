import type { Grid } from '../../map/grid.ts';
import type { MapData } from '../../map/types.ts';
import type { CampaignState } from '../features/campaign/types.ts';
import type { CityState } from '../features/city/types.ts';
import type { CureState } from '../features/cure/types.ts';
import type { InfectionState } from '../features/infection/types.ts';
import type { MeasuresState } from '../features/measures/types.ts';
import type { SquadsState } from '../features/squads/types.ts';
import type { ZombiesState } from '../features/zombies/types.ts';
import type { VirusState } from '../features/virus/types.ts';
import type { TransportState } from '../features/transport/types.ts';
import type { ScientistsState } from '../features/scientists/types.ts';
import type { TestingState } from '../features/testing/types.ts';
import type { NoiseState } from '../features/noise/types.ts';
import type { WardsState } from '../features/wards/types.ts';
import type { DispatchState } from '../features/dispatch/types.ts';
import { EventLog, type Severity } from './events.ts';
import { PlaceIndex } from './places.ts';
import { RoadGraph } from './roadgraph.ts';
import { Rng } from './rng.ts';
import type { Point } from './types.ts';

export type Status = 'briefing' | 'running' | 'won' | 'lost';

/**
 * The whole state of a run: the map and machinery every feature shares, and one slot per feature
 * for its own state. Features fill their slot in `init` and change it in `tick` and their actions.
 */
export class World {
  readonly map: MapData;
  readonly grid: Grid;
  readonly rng: Rng;
  readonly events = new EventLog();
  readonly places: PlaceIndex;
  readonly roads: RoadGraph;
  t = 0;
  ticks = 0;
  /** 0 by day, 1 in the dead of night. */
  dark = 0;
  status: Status = 'briefing';
  private nextId = 1;

  city!: CityState;
  infection!: InfectionState;
  zombies!: ZombiesState;
  squads!: SquadsState;
  measures!: MeasuresState;
  cure!: CureState;
  campaign!: CampaignState;
  virus!: VirusState;
  transport!: TransportState;
  scientists!: ScientistsState;
  testing!: TestingState;
  noise!: NoiseState;
  wards!: WardsState;
  dispatch!: DispatchState;

  constructor(map: MapData, grid: Grid, seed: number) {
    this.map = map;
    this.grid = grid;
    this.rng = new Rng(seed);
    this.places = new PlaceIndex(map);
    this.roads = new RoadGraph(map);
  }

  newId(): number {
    return this.nextId++;
  }

  /** Raises an alert; `ref` names what it is about (an incident's id) for an alert that wants an answer. */
  say(kind: string, severity: Severity, text: string, at?: Point, district?: number, ref?: number): void {
    const e = this.events.add(this.t, kind, severity, text, at, district);
    if (ref !== undefined) e.ref = ref;
  }

  /** Logs the result of something the player did, or why it could not be done: no alert, since it shows where they acted. */
  note(kind: string, text: string, at?: Point, district?: number): void {
    this.events.add(this.t, kind, 'info', text, at, district, true);
  }
}
