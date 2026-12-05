import { buildGrid } from '../src/map/grid.ts';
import type { MapData } from '../src/map/types.ts';
import { clockText } from '../src/sim/clock.ts';
import { TICK } from '../src/sim/config.ts';
import { atHome, score, settlements, sheltered, yourPeople } from '../src/sim/director.ts';
import { nextStep } from '../src/sim/radio.ts';
import { inContact } from '../src/sim/recruit.ts';
import { zombieClusters } from '../src/sim/hotspots.ts';
import { Sim } from '../src/sim/sim.ts';
import { RESOURCES } from '../src/sim/types.ts';

export interface RunOptions {
  map: MapData;
  seed: number;
  minutes: number;
  autopilot: boolean;
  reportEvery?: number;
  log?: (line: string) => void;
}

export interface RunSummary {
  seed: number;
  status: string;
  seconds: number;
  day: number;
  score: number;
  saved: number;
  breaches: number;
  homesBreached: number;
  kills: number;
  sighted: number;
  finds: number;
  people: number;
  settlements: number;
  route: string;
  mutations: string;
  msPerSimSecond: number;
}

/** A simple scripted player, used to check a scenario is winnable rather than to play well. */
export class Autopilot {
  private readonly sim: Sim;
  private nextSteer = 0;
  private nextScout = 20;

  constructor(sim: Sim) {
    this.sim = sim;
  }

  tick(): void {
    const { sim } = this;
    const w = sim.world;
    if (w.t < this.nextSteer) return;
    this.nextSteer = w.t + 5;
    const homes = settlements(w);
    if (homes.length === 0) return;
    const nearestHome = (x: number, y: number) => Math.min(...homes.map((s) => Math.hypot(s.x - x, s.y - y)));

    // Defend: the closest threat to a settlement gets the nearest free squad.
    const clusters = zombieClusters(w, true).filter((c) => nearestHome(c.x, c.y) < 160);
    const free = () => w.squads.filter((q) => !q.dead && q.mission.kind === 'defend' && !q.inside);
    for (const c of clusters) {
      const pool = free();
      if (pool.length <= 1) break;
      pool.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
      if (Math.hypot(pool[0].postX - c.x, pool[0].postY - c.y) > 40) sim.orderDefend([pool[0]], c.x, c.y);
    }

    // Talk to anyone a unit has reached.
    const reachable = w.homes.filter((h) => h.active && !h.breached && h.residents > 0 && w.explored[h.cell] && inContact(w, h));
    const street = w.civilians.filter((c) => !c.dead && c.intent !== 'shelter' && inContact(w, c));
    if (reachable.length || street.length) sim.invite(reachable, street);

    // By night everyone not inside goes back to guard the biggest settlement.
    if (w.dark > 0.3) {
      const biggest = homes.reduce((x, y) => (y.occupants > x.occupants ? y : x));
      for (const q of free()) if (Math.hypot(q.postX - biggest.x, q.postY - biggest.y) > 60) sim.orderDefend([q], biggest.x, biggest.y);
      return;
    }

    // Claim: landmarks first, then the nearest seen building, only as fast as there are people to hold them.
    const clearing = new Set(w.squads.filter((q) => q.mission.kind === 'clear').map((q) => (q.mission as { shelterId: number }).shelterId));
    const worth = (s: (typeof w.shelters)[number]) => nearestHome(s.x, s.y) - (s.landmark ? 250 : 0) - (s.kind === 'hospital' ? 150 : 0);
    const targets = w.shelters
      .filter((s) => s.active && !s.secured && !clearing.has(s.id) && s.doors.some((d) => w.explored[d]))
      .sort((a, b) => worth(a) - worth(b));
    const idle = free();
    const room = homes.length < 3 + Math.floor(yourPeople(w) / 40) || !!targets[0]?.landmark;
    if (targets[0] && room && idle.length > 1 && clearing.size < 2) {
      idle.sort((a, b) => Math.hypot(a.x - targets[0].x, a.y - targets[0].y) - Math.hypot(b.x - targets[0].x, b.y - targets[0].y));
      sim.clearBuilding([idle[0]], targets[0]);
    }

    if (w.squads.filter((q) => !q.dead).length < 8 && w.canAfford(sim.squadCost) && w.stock.ammo > 60) sim.placeSquad(w.hq.x, w.hq.y);

    // Fortify where the people are: walls, guards and a gun nest at the biggest settlement's door.
    const biggest = homes.reduce((x, y) => (y.occupants > x.occupants ? y : x));
    if (w.stock.materials > 200) {
      for (const up of ['walls', 'guards', 'screening'] as const) if (sim.upgradeShelter(biggest, up)) break;
    }
    const nests = w.structures.filter((st) => !st.dead && st.kind === 'gunNest' && Math.hypot(st.x - biggest.x, st.y - biggest.y) < 60).length;
    if (nests < 2 && w.stock.materials > 150 && w.stock.ammo > 80) {
      const door = biggest.doors[nests % biggest.doors.length];
      const cell = w.grid.nearestOpen(door, 4);
      if (cell >= 0) sim.build('gunNest', w.grid.centreX(cell), w.grid.centreY(cell));
    }

    // Scout: one free squad walks somewhere unexplored near the edge of what is known.
    const scouts = free();
    if (w.t >= this.nextScout && scouts.length > 1) {
      this.nextScout = w.t + 60;
      // Push outwards until the mast is found.
      const reach = w.radio.mast >= 0 && w.shelters[w.radio.mast].discovered ? 350 : 650;
      const unexplored = w.homes.filter((h) => !w.explored[h.cell] && nearestHome(h.x, h.y) < reach);
      if (unexplored.length > 0) {
        const target = w.rng.pick(unexplored);
        sim.orderDefend([scouts[scouts.length - 1]], target.x, target.y);
      }
    }
    for (const f of w.finds) {
      const pool = free();
      if (f.discovered && !f.collected && pool.length > 1) sim.orderDefend([pool[pool.length - 1]], w.grid.centreX(f.cell), w.grid.centreY(f.cell));
    }

    // Rescue: work the mast whenever it is ours and the next step is affordable.
    const next = nextStep(w);
    if (next?.ready) sim.radio(next.step);
    sim.releaseCure();
  }
}

export function runScenario(opts: RunOptions): RunSummary {
  const log = opts.log ?? (() => {});
  const sim = new Sim(opts.map, buildGrid(opts.map), opts.seed);
  const w = sim.world;
  const pilot = opts.autopilot ? new Autopilot(sim) : null;
  sim.begin();

  const total = opts.minutes * 60;
  const reportEvery = opts.reportEvery ?? Infinity;
  let nextReport = reportEvery;
  let simMs = 0;
  let seen = 0;
  while (w.t < total && w.status === 'running') {
    pilot?.tick();
    const start = performance.now();
    sim.step(TICK);
    simMs += performance.now() - start;
    for (const e of w.events.since(seen)) {
      if (['nightfall', 'mutation', 'run-won', 'run-lost', 'unlock', 'secured'].includes(e.kind)) log(`  ${clockText(w)} ${e.text}`);
    }
    seen = w.events.latestSeq;
    if (w.t >= nextReport) {
      nextReport += reportEvery;
      const stock = RESOURCES.map((r) => `${r[0]}${Math.floor(w.stock[r])}`).join(' ');
      log(
        `day ${w.stage + 1} ${clockText(w)} home=${atHome(w)} street=${w.civilians.length} sheltered=${sheltered(w)} ` +
          `zombies=${w.zombies.length} (seen ${w.zombies.filter((z) => z.visible).length}) panic=${w.panic.toFixed(0)} ` +
          `breaches=${w.day.breaches} squads=${w.squads.length} people=${yourPeople(w)} settlements=${settlements(w).length} ` +
          `unlocks=${w.unlocks.size} outbreaks=${w.outbreaks.filter((o) => !o.contained).length}/${w.outbreaks.length} samples=${w.samples} research=${Math.round(w.vaccineResearch * 100)}% [${stock}] ${(simMs / w.t).toFixed(1)}ms/s`,
      );
    }
  }
  return {
    seed: opts.seed,
    status: w.status,
    seconds: Math.round(w.t),
    day: w.stage + 1,
    score: score(w),
    saved: Math.round(w.startPopulation ? (atHome(w) + sheltered(w) + w.stats.evacuated) : 0),
    breaches: w.stats.breaches,
    homesBreached: w.stats.homesBreached,
    kills: w.stats.kills,
    sighted: w.stats.sighted,
    finds: w.stats.findsCollected,
    people: yourPeople(w),
    settlements: settlements(w).length,
    route: w.winRoute ?? '',
    mutations: w.mutations.join(','),
    msPerSimSecond: Number((simMs / Math.max(1, w.t)).toFixed(1)),
  };
}
