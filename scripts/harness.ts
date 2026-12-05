import { buildGrid } from '../src/map/grid.ts';
import type { MapData, Pt } from '../src/map/types.ts';
import { canRequest } from '../src/sim/army.ts';
import { canCallHelp } from '../src/sim/councils.ts';
import type { PathIndex } from '../src/sim/defences.ts';
import { canAdopt } from '../src/sim/policies.ts';
import { waveRoute } from '../src/sim/setpieces.ts';
import { canAnnex, explorable, heldWards, wardAt } from '../src/sim/wards.ts';
import { clockText } from '../src/sim/clock.ts';
import { PARTIES, TICK } from '../src/sim/config.ts';
import { atHome, score, sheltered } from '../src/sim/director.ts';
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
  wards: number;
  route: string;
  homesBreached: number;
  kills: number;
  sighted: number;
  finds: number;
  authority: number;
  mutations: string;
  msPerSimSecond: number;
}

const circle = (x: number, y: number, r: number): Pt[] =>
  Array.from({ length: 16 }, (_, k): Pt => [x + Math.cos((k / 16) * Math.PI * 2) * r, y + Math.sin((k / 16) * Math.PI * 2) * r]);

/** A simple scripted player, used to check a scenario is winnable rather than to play well. */
class Autopilot {
  private readonly sim: Sim;
  private nextSteer = 0;
  private nextScout = 30;
  /** Outbreaks already answered with a stay-home order. */
  private readonly answered = new Set<object>();

  constructor(sim: Sim) {
    this.sim = sim;
  }

  prepare(): void {
    const { sim } = this;
    const w = sim.world;
    const o = w.outbreaks[0];
    sim.setAreaDirective(circle(o.x, o.y, 140), 'shelter');
    for (let i = 0; i < 2; i++) {
      const cell = w.grid.nearestOpen(w.grid.cellAt(o.x + 25 * (i ? 1 : -1), o.y), 10);
      if (cell >= 0) sim.placeSquad(w.grid.centreX(cell), w.grid.centreY(cell));
    }
  }

  tick(): void {
    const { sim } = this;
    const w = sim.world;
    if (w.t < this.nextSteer) return;
    this.nextSteer = w.t + 5;
    // A sensible first response: keep the streets around every known outbreak indoors.
    for (const o of w.outbreaks) {
      if (o.contained || this.answered.has(o)) continue;
      this.answered.add(o);
      sim.setAreaDirective(circle(o.x, o.y, Math.min(150, o.radius + 90)), 'stay');
    }

    const clusters = zombieClusters(w, true);
    const free = w.squads.filter((s) => s.mission.kind === 'defend' && !s.elite);
    for (const c of clusters) {
      if (free.length <= 1) break;
      free.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
      const squad = free.shift();
      if (squad && Math.hypot(squad.postX - c.x, squad.postY - c.y) > 40) sim.orderDefend([squad], c.x, c.y);
    }
    if (w.squads.length < 8 && w.canAfford(sim.squadCost) && w.stock.supplies > 150 && w.stock.ammo > 120) {
      const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 10);
      const s = sim.placeSquad(w.grid.centreX(cell), w.grid.centreY(cell));
      if (s && clusters[0]) sim.orderDefend([s], clusters[0].x, clusters[0].y);
    }
    // Scouting: the spare squad walks somewhere unexplored, collecting whatever it finds.
    if (w.t >= this.nextScout && free.length > 0) {
      this.nextScout = w.t + 90;
      const unexplored = w.homes.filter((h) => !w.explored[h.cell] && Math.hypot(h.x - w.hq.x, h.y - w.hq.y) < 450);
      if (unexplored.length > 0) {
        const target = w.rng.pick(unexplored);
        sim.orderDefend([free[free.length - 1]], target.x, target.y);
      }
    }
    for (const f of w.finds) {
      if (f.discovered && !f.collected && free.length > 0) {
        sim.orderDefend([free.pop() as (typeof free)[number]], w.grid.centreX(f.cell), w.grid.centreY(f.cell));
      }
    }
    if (canRequest(w, 'guard').ok && clusters[0] && clusters[0].count >= 15) sim.requestArmy('guard', clusters[0].x, clusters[0].y);
    else if (canRequest(w, 'airdrop').ok && (w.stock.ammo < 60 || w.stock.supplies < 30)) sim.requestArmy('airdrop');
    this.expand();
    this.fortify();
    this.politics();
  }

  /** By day: one exploration party into the nearest unexplored district, then fortify and expand. */
  day(): void {
    const { sim } = this;
    const w = sim.world;
    const next = w.wards.filter((k) => explorable(w, k)).sort((a, b) => Math.hypot(a.x - w.hq.x, a.y - w.hq.y) - Math.hypot(b.x - w.hq.x, b.y - w.hq.y))[0];
    if (next && w.canAfford(PARTIES.medium.cost)) sim.sendParty(next, 'medium');
    this.expand();
    this.fortify();
    this.politics();
  }

  /** Clears a public building in a neighbouring ward, then annexes any ward that can be. */
  private expand(): void {
    const { sim } = this;
    const w = sim.world;
    for (const ward of w.wards) if (canAnnex(w, ward).ok) sim.annexWard(ward);
    if (w.squads.some((q) => q.mission.kind === 'clear')) return;
    const frontier = w.shelters
      .filter((s) => s.active && !s.secured && !s.overrun && s.discovered)
      .filter((s) => {
        const ward = wardAt(w, s);
        return !!ward && ward.status === 'unclaimed' && ward.neighbours.some((n) => w.wards[n].status !== 'unclaimed');
      })
      .sort((a, b) => Math.hypot(a.x - w.hq.x, a.y - w.hq.y) - Math.hypot(b.x - w.hq.x, b.y - w.hq.y));
    const squad = w.squads.find((q) => q.mission.kind === 'defend' && !q.elite && !q.inside);
    if (frontier[0] && squad && w.squads.length > 2 && w.dark < 0.3) sim.clearBuilding([squad], frontier[0]);
  }

  /** A gun nest where tonight's wave is heading, upgraded to answer what the virus has become. */
  private fortify(): void {
    const { sim } = this;
    const w = sim.world;
    const wave = w.forecasts.find((f) => f.kind === 'horde' && f.announced && !f.done);
    if (wave) {
      const route = waveRoute(w, wave);
      const end = route[Math.max(0, route.length - 12)];
      const nests = w.structures.filter((s) => s.kind === 'gunNest' && !s.dead);
      if (end !== undefined && !nests.some((n) => Math.hypot(n.x - w.grid.centreX(end), n.y - w.grid.centreY(end)) < 30)) {
        sim.build('gunNest', w.grid.centreX(end), w.grid.centreY(end));
      }
    }
    const path: PathIndex = w.mutations.includes('stalkers') ? 2 : w.mutations.includes('brutes') ? 1 : 0;
    for (const n of w.structures) {
      if (n.kind !== 'gunNest' || n.dead) continue;
      if (n.idle) sim.payUpkeep(n);
      if (w.stock.supplies > 250) sim.upgradeDefence(n, path) || sim.upgradeDefence(n, 0);
    }
  }

  /** Policies when affordable (engineering first), and supplies for any council that asks. */
  private politics(): void {
    const { sim } = this;
    const w = sim.world;
    for (const tree of ['engineering', 'comms', 'health', 'martial'] as const) if (canAdopt(w, tree).ok && w.authority > 60) sim.adoptPolicy(tree);
    for (const c of w.councils) if (c.request?.kind === 'supplies' && w.stock.supplies > c.request.amount + 300) sim.sendSupplies(c);
    for (const c of w.councils) if (canCallHelp(c, 'convoy') && w.stock.supplies < 150) sim.callHelp(c, 'convoy');
  }
}

export function runScenario(opts: RunOptions): RunSummary {
  const log = opts.log ?? (() => {});
  const sim = new Sim(opts.map, buildGrid(opts.map), opts.seed);
  const w = sim.world;
  const pilot = opts.autopilot ? new Autopilot(sim) : null;
  pilot?.prepare();
  sim.begin();

  const total = opts.minutes * 60;
  const reportEvery = opts.reportEvery ?? Infinity;
  let nextReport = reportEvery;
  let simMs = 0;
  let seen = 0;
  while (w.t < total && w.status === 'running') {
    // The day is paused: the pilot plans, then (with or without one) the next night begins.
    if (w.phase === 'day') {
      pilot?.day();
      sim.surviveNight();
    }
    pilot?.tick();
    const start = performance.now();
    sim.step(TICK);
    simMs += performance.now() - start;
    for (const e of w.events.since(seen)) {
      if (['review', 'nightfall', 'mutation', 'run-won', 'run-lost', 'unlock', 'secured'].includes(e.kind)) log(`  ${clockText(w)} ${e.text}`);
    }
    seen = w.events.latestSeq;
    if (w.t >= nextReport) {
      nextReport += reportEvery;
      const stock = RESOURCES.map((r) => `${r[0]}${Math.floor(w.stock[r])}`).join(' ');
      log(
        `day ${w.stage + 1} ${clockText(w)} home=${atHome(w)} street=${w.civilians.length} sheltered=${sheltered(w)} ` +
          `zombies=${w.zombies.length} (seen ${w.zombies.filter((z) => z.visible).length}) panic=${w.panic.toFixed(0)} ` +
          `wards=${heldWards(w).length}/${w.wards.length} squads=${w.squads.length} nests=${w.structures.filter((x) => x.kind === 'gunNest').length} virus=${w.mutations.length}/${Math.floor(w.virus.points)} policies=${Object.values(w.policies).reduce((a, b) => a + b, 0)} authority=${w.authority.toFixed(0)}/${w.authorityEarned.toFixed(0)} ` +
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
    wards: heldWards(w).length,
    route: w.winRoute ?? '',
    homesBreached: w.stats.homesBreached,
    kills: w.stats.kills,
    sighted: w.stats.sighted,
    finds: w.stats.findsCollected,
    authority: Math.round(w.authority),
    mutations: w.mutations.join(','),
    msPerSimSecond: Number((simMs / Math.max(1, w.t)).toFixed(1)),
  };
}
