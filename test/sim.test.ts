import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildGrid } from '../src/map/grid.ts';
import type { Pt } from '../src/map/types.ts';
import { CAMPAIGN, CLOCK, DEFENCE, GUN_NEST, HOME, SQUAD, TICK, VIRUS, WARDS } from '../src/sim/config.ts';
import { isHqShelter, storeOf } from '../src/sim/supplies.ts';
import { completeStructure } from '../src/sim/structures.ts';
import { chargeUpkeep, nestReload, refundOf } from '../src/sim/defences.ts';
import { createSquad } from '../src/sim/squads.ts';
import { homeHeadcount } from '../src/sim/homes.ts';
import { grantForBuilding, grantPending } from '../src/sim/unlocks.ts';
import { forecastText, routeFrom, updateSetPieces, waveRoute } from '../src/sim/setpieces.ts';
import { nearestTargets, routeTargets, targetsOf } from '../src/sim/zombies.ts';
import { fire, killZombie } from '../src/sim/combat.ts';
import { evolve, investing, mutate } from '../src/sim/virus.ts';
import { infect } from '../src/sim/civilians.ts';
import { baseList } from '../src/sim/logistics.ts';
import { reportOutbreak } from '../src/sim/outbreaks.ts';
import { atHome } from '../src/sim/director.ts';
import { computeVision } from '../src/sim/vision.ts';
import { clockText } from '../src/sim/clock.ts';
import { compliance, heldWards, wardAt } from '../src/sim/wards.ts';
import { wardsNeeded } from '../src/sim/policies.ts';
import { addPanic } from '../src/sim/panic.ts';
import { damageShelter, maxHp } from '../src/sim/shelters.ts';
import { orderCost, Sim } from '../src/sim/sim.ts';
import type { Civilian, Home, Shelter, Ward } from '../src/sim/world.ts';

const DAY_SECONDS = (24 * 60) / CLOCK.minutesPerSecond;
import { BLOCK, gridTown } from './fixtures.ts';

/** A fresh run with only what each test sets up: the starting patrols and traffic are cleared away. */
function newSim(seed = 1): Sim {
  const sim = foggySim(seed);
  // Most tests are about one system, not the fog: every district is known, but nothing is discovered.
  for (const ward of sim.world.wards) ward.known = true;
  sim.world.knownCells.fill(1);
  // The real start has no units; most tests need one squad to work with.
  createSquad(sim.world, sim.world.hq.x, sim.world.hq.y);
  return sim;
}

/** A run as it really starts: only your own district explored. */
function foggySim(seed = 1): Sim {
  const map = gridTown();
  const sim = new Sim(map, buildGrid(map), seed);
  sim.world.vehicles = sim.world.vehicles.filter((v) => v.kind === 'lorry');
  sim.world.traffic = [];
  return sim;
}

function startingSim(seed = 1): Sim {
  const map = gridTown();
  return new Sim(map, buildGrid(map), seed);
}

/** Begins the run and goes straight into its first night, as the player pressing Survive the night. */
function startNight(sim: Sim): void {
  sim.begin();
  sim.surviveNight();
}

function run(sim: Sim, seconds: number): void {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
}

function clearOutbreak(sim: Sim): void {
  const w = sim.world;
  w.zombies = [];
  for (const f of w.forecasts) f.done = true;
  for (const c of w.civilians) c.incubation = -1;
  for (const s of w.shelters) s.incubating = [];
  for (const h of w.homes) h.incubating = [];
}

/** Clears the outbreak but hides one long-term carrier indoors, so the day stays open. */
function keepDayOpen(sim: Sim): void {
  const w = sim.world;
  clearOutbreak(sim);
  const homes = w.homes.filter((h) => h.active);
  const corner = homes.reduce((a, b) => (a.x + a.y <= b.x + b.y ? a : b));
  corner.incubating.push(1e9);
}

const shelter = (sim: Sim, kind: Shelter['kind']): Shelter => {
  const s = sim.world.shelters.find((x) => x.kind === kind);
  assert.ok(s, `fixture has a ${kind}`);
  return s;
};

const square = (x: number, y: number, r: number): Pt[] => [
  [x - r, y - r],
  [x + r, y - r],
  [x + r, y + r],
  [x - r, y + r],
];

const occupiedHome = (sim: Sim): Home => {
  const h = sim.world.homes.find((x) => x.active && x.residents > 3 && x.incubating.length === 0);
  assert.ok(h);
  return h;
};

describe('campaign', () => {
  it('opens paused on a briefing, with tonight\'s wave marked at the fog\'s edge and most of the city unknown', () => {
    const sim = foggySim();
    const w = sim.world;
    assert.equal(w.status, 'preparing');
    assert.ok(atHome(w) > 0);
    assert.equal(w.zombies.length, 0, 'nobody has come in yet');
    const first = w.forecasts[0];
    assert.ok(first && first.announced && first.size === CAMPAIGN.waves[0], 'the first wave is marked');
    assert.equal(w.knownCells[w.grid.cellAt(first.x, first.y)], 1, 'it comes in where it can be seen');
    assert.ok(w.squads.length === 0 && w.vehicles.length === 0, 'no units until you buy them');
    const explored = w.explored.reduce((n, v) => n + v, 0);
    assert.ok(explored > 0 && explored < w.explored.length / 2, 'most of the map starts unexplored');

    const t = w.t;
    sim.step(TICK);
    assert.equal(w.t, t, 'time stands still until the player begins');
    startNight(sim);
    sim.step(TICK);
    assert.equal(w.status, 'running');
  });

  it('opens at dusk and falls dark at night', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    assert.equal(clockText(w), '18:00', 'the run opens at dusk');
    const toNightfall = (CLOCK.nightfall - CLOCK.openMinute) / CLOCK.minutesPerSecond;
    run(sim, toNightfall + 1);
    assert.ok(w.dark > 0.9);
    assert.ok(w.events.entries.some((e) => e.kind === 'nightfall'));
  });

  it('stops time at dawn for the day, and starts the next night when told to', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    assert.equal(sim.surviveNight(), false, 'not at night');
    w.t = DAY_SECONDS - TICK / 2;
    sim.step(TICK);
    assert.equal(w.phase, 'day');
    const t = w.t;
    run(sim, 5);
    assert.equal(w.t, t, 'the day is paused');
    w.stock.supplies = 500;
    assert.ok(sim.build('watchtower', w.hq.x + 15, w.hq.y + 15) || sim.build('watchtower', w.hq.x - 15, w.hq.y - 15), 'orders still work by day');
    assert.ok(sim.surviveNight());
    assert.equal(w.phase, 'night');
    assert.equal(clockText(w), '18:00');
    run(sim, 1);
    assert.ok(w.t > t);
  });

  it('is won by holding every district with none of the infected left', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    run(sim, 1.1);
    assert.equal(w.status, 'running', 'one district is not the city');
    for (const ward of w.wards) ward.status = 'claimed';
    const z = w.spawnZombie(w.hq.x + 200, w.hq.y);
    z.speed = 0;
    run(sim, 1.1);
    assert.equal(w.status, 'running', 'not while any of the infected remain');
    z.dead = true;
    run(sim, 1.1);
    assert.equal(w.status, 'won');
    assert.equal(w.winRoute, 'eradicate');
  });

  it('is lost when the command post falls', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const hq = w.hqBuilding?.kind === 'shelter' ? w.shelters[w.hqBuilding.id] : undefined;
    assert.ok(hq, 'the command post is a public building');
    damageShelter(w, hq, maxHp(w, hq) * 10);
    run(sim, 1.1);
    assert.equal(w.status, 'lost');
  });

  it('is not lost to breaches, but is lost when every ward you held has fallen', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    w.day.breaches = 100;
    run(sim, 1.1);
    assert.equal(w.status, 'running');
    for (const ward of w.wards) ward.status = 'unclaimed';
    run(sim, 1.1);
    assert.equal(w.status, 'lost');
  });

  it('is lost when the command post runs out of lives, not when people are lost', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    for (const h of w.homes) h.residents = 0;
    run(sim, 2);
    assert.equal(w.status, 'running', 'an empty city still stands');
    w.hqLives = 0;
    run(sim, 2);
    assert.equal(w.status, 'lost');
  });
});

describe('vision', () => {
  it('shows every zombie in a district you know, and none under the fog', () => {
    const sim = foggySim();
    const w = sim.world;
    const home = w.homes.find((h) => w.knownCells[h.cell]) as Home;
    const fog = w.homes.find((h) => !w.knownCells[h.cell]) as Home;
    const seen = w.spawnZombie(home.x, home.y);
    const hidden = w.spawnZombie(fog.x, fog.y);
    computeVision(w);
    assert.ok(seen.visible);
    assert.ok(!hidden.visible);
  });
});

describe('virus', () => {
  it('favours one branch, seeded, and buys its next trait at nightfall once it has the points', () => {
    assert.equal(newSim(7).world.virus.favourite, newSim(7).world.virus.favourite);
    const sim = newSim();
    const w = sim.world;
    const plan = investing(w);
    assert.ok(plan && plan.branch === w.virus.favourite);
    mutate(w);
    assert.equal(w.mutations.length, 0, 'not without the points');
    evolve(w, plan.next.cost);
    mutate(w);
    assert.deepEqual(w.mutations, [plan.next.id]);
    assert.equal(w.virus.points, 0);
  });

  it('feeds on failures and is starved by containment', () => {
    const w = newSim().world;
    const c = w.spawnCivilian(w.hq.x, w.hq.y, 'idle');
    infect(w, c);
    assert.ok(w.virus.points > 0);
    evolve(w, VIRUS.points.contained * 10);
    assert.equal(w.virus.points, 0, 'never below nothing');
  });

  it('brutes take two hits', () => {
    const sim = newSim();
    const w = sim.world;
    w.mutations.push('brutes');
    const z = w.spawnZombie(w.hq.x, w.hq.y);
    w.rng.next = () => 0;
    fire(w, w.hq.x, w.hq.y, z, 1);
    assert.equal(z.dead, false);
    fire(w, w.hq.x, w.hq.y, z, 1);
    assert.equal(z.dead, true);
  });
});

describe('exploration', () => {
  it('hides finds across the map from the start', () => {
    assert.ok(newSim().world.finds.length > 0);
  });
});

describe('army', () => {
  it('refuses requests you lack the authority or priority for', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    w.authority = 0;
    assert.equal(sim.requestArmy('airdrop'), false);
  });

});

describe('determinism', () => {
  const play = (sim: Sim) => {
    const w = sim.world;
    const o = w.forecasts[0];
    sim.setAreaDirective(square(o.x, o.y, 60), 'shelter');
    sim.placeSquad(w.hq.x, w.hq.y);
    startNight(sim);
    run(sim, 30);
    sim.orderDefend(w.squads.slice(0, 1), o.x, o.y);
    run(sim, 60);
  };
  const fingerprint = (sim: Sim) => {
    const w = sim.world;
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0).toFixed(6);
    return JSON.stringify({
      ticks: w.ticks,
      zombies: sum(w.zombies.map((z) => z.x * 3 + z.y)),
      civilians: sum(w.civilians.map((c) => c.x * 3 + c.y)),
      residents: w.homes.reduce((n, h) => n + h.residents, 0),
      stock: w.stock,
      authority: w.authority.toFixed(6),
    });
  };

  it('plays out identically for the same seed and the same orders', () => {
    const a = newSim(11);
    const b = newSim(11);
    play(a);
    play(b);
    assert.equal(fingerprint(a), fingerprint(b));
  });

  it('can rebuild a run from its action log', () => {
    const live = startingSim(12);
    play(live);
    const map = gridTown();
    const replayed = Sim.replay(map, 12, live.log, live.world.ticks);
    assert.equal(fingerprint(replayed), fingerprint(live));
  });
});

describe('homes and directives', () => {
  it('keeps residents indoors under stay-at-home', () => {
    const sim = newSim();
    startNight(sim);
    keepDayOpen(sim);
    const home = occupiedHome(sim);
    const residents = home.residents;
    run(sim, 5);
    assert.equal(home.residents, residents);
  });

  it('sends residents out under an evacuation order, and panics the public', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const home = occupiedHome(sim);
    const residents = home.residents;
    sim.setAreaDirective(square(home.x, home.y, 25), 'evacuate');
    assert.ok(w.panic > 0);
    run(sim, 3);
    assert.ok(home.residents < residents);
    assert.ok(w.civilians.some((c) => c.intent === 'evacuate'));
  });

  it('can send an area to one particular shelter', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const market = shelter(sim, 'supermarket');
    const home = w.homes
      .filter((h) => h.active && h.residents > 3)
      .reduce((a, b) => (Math.hypot(a.x - market.x, a.y - market.y + 120) < Math.hypot(b.x - market.x, b.y - market.y + 120) ? a : b));
    sim.setAreaDirective(square(home.x, home.y, 25), 'shelter', market.id);
    // Calm people walk, so a couple of blocks takes a while.
    run(sim, 150);
    assert.ok(market.occupants > 0);
    assert.ok(w.civilians.every((c: Civilian) => c.intent !== 'shelter' || c.targetShelter === market.id));
  });

  it('lets zombies break into an occupied home', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const home = occupiedHome(sim);
    w.squads = [];
    w.civilians = [];
    w.vehicles = [];
    const door = home.doors.find((d) => w.grid.open(d) && w.homeDoorOf[d] === home.id) ?? home.doors[0];
    // Rooted to the door, so nothing louder elsewhere draws them off.
    for (let i = 0; i < 3; i++) w.spawnZombie(w.grid.centreX(door), w.grid.centreY(door)).speed = 0;
    run(sim, HOME.maxHp / 3 + 2);
    assert.ok(home.breached);
    assert.ok(w.stats.homesBreached >= 1);
  });

  it('breaks a home open from inside when a hidden carrier turns', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const home = occupiedHome(sim);
    home.incubating.push(0.5);
    const zombies = w.zombies.length;
    run(sim, 1);
    assert.ok(home.breached);
    assert.ok(w.zombies.length > zombies);
  });
});

describe('shelters', () => {
  it('admits the healthy, cures the infected with medicine, and can screen', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const hospital = shelter(sim, 'hospital');
    assert.ok(hospital.treatment, 'hospitals treat from the start');
    const market = shelter(sim, 'supermarket');
    const civ = (incubation: number): Civilian => {
      const c = w.spawnCivilian(0, 0, 'shelter');
      c.incubation = incubation;
      return c;
    };

    const medicine = storeOf(w, hospital).medicine;
    assert.ok(medicine >= 1, 'hospitals start with medicine');
    assert.ok(admitVia(sim, hospital, civ(5)));
    assert.ok(storeOf(w, hospital).medicine < medicine - 0.9, "one dose of the hospital's own medicine used");
    assert.deepEqual([hospital.occupants, hospital.incubating.length], [1, 0]);

    assert.ok(admitVia(sim, market, civ(5)), 'unscreened shelters let carriers in unnoticed');
    assert.equal(market.incubating.length, 1);
    market.screening = true;
    const caught = civ(5);
    const samples = w.samples;
    assert.equal(admitVia(sim, market, caught), false);
    assert.ok(caught.dead, 'screening detains a carrier at the door');
    assert.equal(w.samples, samples + 1, 'and isolating them gives the lab a sample');
  });


  it('releases zombies and survivors when overrun, and can be reclaimed', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    const market = shelter(sim, 'supermarket');
    market.occupants = 20;
    const zombies = w.zombies.length;
    damageShelter(w, market, maxHp(w, market));
    assert.ok(market.overrun);
    assert.equal(w.zombies.length, zombies + 10);
    w.stock.supplies = 1000;
    assert.ok(sim.upgradeShelter(market, 'repair'));
    assert.equal(market.overrun, false);
    assert.ok(market.accepting);
  });
});

describe('squads', () => {
  it('hunts down zombies within its patrol radius', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    w.squads = [];
    const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 60, w.hq.y), 10);
    w.spawnZombie(w.grid.centreX(cell), w.grid.centreY(cell)).speed = 0;
    const post = w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 10);
    assert.ok(sim.placeSquad(w.grid.centreX(post), w.grid.centreY(post)));
    run(sim, 30);
    assert.ok(w.stats.kills >= 1);
  });

  it('walks to a new post when ordered', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const squad = w.squads[0];
    const goal = w.grid.nearestOpen(w.grid.cellAt(squad.x - 100, squad.y + 100), 10);
    assert.ok(sim.orderDefend([squad], w.grid.centreX(goal), w.grid.centreY(goal)));
    run(sim, 150);
    assert.ok(Math.hypot(squad.x - w.grid.centreX(goal), squad.y - w.grid.centreY(goal)) < 4);
  });

  it('falls back to a base when badly hurt, heals, and returns to its post', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    // The run opens at dusk: keep the first nightfall's nests out of this one.
    w.nightfallsSeen = 1;
    const squad = w.squads[0];
    const post = w.grid.nearestOpen(w.grid.cellAt(squad.x + 120, squad.y), 10);
    sim.orderDefend([squad], w.grid.centreX(post), w.grid.centreY(post));
    run(sim, 60);
    squad.hp = 2;
    run(sim, 1);
    assert.ok(squad.returnTo, 'falling back');
    run(sim, 120);
    assert.equal(squad.hp, SQUAD.hp, 'healed at base');
    run(sim, 80);
    assert.ok(Math.hypot(squad.x - w.grid.centreX(post), squad.y - w.grid.centreY(post)) < 6, 'back at its post');
  });

  it('holds its post without hunting when told to', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    const squad = w.squads[0];
    sim.setBehaviour([squad], [], { stance: 'hold' });
    const cell = w.grid.nearestOpen(w.grid.cellAt(squad.x + 70, squad.y), 10);
    w.spawnZombie(w.grid.centreX(cell), w.grid.centreY(cell)).speed = 0;
    const x = squad.x;
    const y = squad.y;
    run(sim, 20);
    assert.ok(Math.hypot(squad.x - x, squad.y - y) < 3);
  });

  it('turns to face a zombie it hears behind it', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    const squad = w.squads[0];
    sim.setBehaviour([squad], [], { stance: 'hold' });
    run(sim, 2);
    squad.heading = 0;
    // Behind it, inside hearing but beyond rifle range checks don't matter: it should look round.
    const z = w.spawnZombie(squad.x - 18, squad.y);
    z.speed = 0;
    run(sim, 1.5);
    const facing = Math.cos(squad.heading - Math.atan2(z.y - squad.y, z.x - squad.x));
    assert.ok(facing > 0.9, `facing ${facing.toFixed(2)}`);
  });

  it('runs supplies from a building to the command post', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const market = shelter(sim, 'supermarket');
    market.stock = 80;
    const squad = w.squads[0];
    assert.equal(sim.orderSupplyRun([squad], market), 1);
    run(sim, 120);
    assert.ok(w.stats.gathered.supplies >= 40, `gathered ${w.stats.gathered.supplies}`);
    assert.ok(w.events.entries.some((e) => e.kind === 'supply' && e.text.includes('delivered')));
  });
});

function admitVia(sim: Sim, s: Shelter, c: Civilian): boolean {
  const w = sim.world;
  const door = s.doors.find((d) => w.grid.open(d) && w.doorOf[d] === s.id);
  assert.ok(door !== undefined);
  c.x = w.grid.centreX(door);
  c.y = w.grid.centreY(door);
  c.dead = false;
  const before = s.occupants + s.incubating.length;
  sim.step(TICK);
  return c.dead && s.occupants + s.incubating.length > before;
}

describe('logistics', () => {
  it('puts a barricade up at once, paid for on the spot', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    w.stock.supplies = 500;
    const y = w.grid.centreY(w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y + 40), 10));
    const x = w.hq.x;
    const placed = sim.placeBarricadeLine(x - 6, y, x + 6, y);
    assert.ok(placed > 0);
    const built = () => w.grid.barricade.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
    assert.equal(built(), placed, 'no crew, no wait');
    assert.ok(w.stock.supplies < 500);
  });

  it('builds a structure at once, and demolishing it straight away refunds most of it', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    w.stock.supplies = 500;
    const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 20, w.hq.y + 20), 10);
    assert.ok(sim.build('watchtower', w.grid.centreX(cell), w.grid.centreY(cell)));
    assert.ok(w.structures.some((s) => s.kind === 'watchtower'));
    const after = w.stock.supplies;
    assert.ok(after < 500);
    assert.ok(sim.demolish(w.grid.centreX(cell), w.grid.centreY(cell)) > 0);
    assert.ok(w.stock.supplies > after);
  });

  it('recruits squads at base and marches them to their post', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    w.stock.supplies = 500;
    w.stock.ammo = 500;
    w.nightfallsSeen = 1;
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 150, w.hq.y + 150), 10);
    const squad = sim.placeSquad(w.grid.centreX(goal), w.grid.centreY(goal));
    assert.ok(squad);
    assert.ok(baseList(w).some((b) => Math.hypot(squad.x - b.x, squad.y - b.y) < 20), 'starts at a base');
    run(sim, 150);
    assert.ok(Math.hypot(squad.x - w.grid.centreX(goal), squad.y - w.grid.centreY(goal)) < 4);
  });

  it('sets out from the base the player chose', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    w.stock.supplies = 1000;
    w.stock.ammo = 500;
    const police = baseList(w).find((b) => b.ref.startsWith('s:'));
    assert.ok(police, 'the open police station counts as a base');
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 150, w.hq.y + 150), 10);
    const squad = sim.placeSquad(w.grid.centreX(goal), w.grid.centreY(goal), 'hq');
    assert.ok(squad && Math.hypot(squad.x - w.hq.x, squad.y - w.hq.y) < 20);
    const car = sim.commissionVehicle('car', police.ref);
    assert.ok(car && Math.hypot(car.x - police.x, car.y - police.y) < 35);
  });

  it('builds a gun nest that shoots nearby zombies, and never runs out', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    w.squads = [];
    w.stock.supplies = 500;
    const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 60, w.hq.y + 60), 10);
    assert.ok(sim.build('gunNest', w.grid.centreX(cell), w.grid.centreY(cell)));
    assert.equal(w.structures.filter((s) => s.kind === 'gunNest').length, 1);
    for (let i = 0; i < 20; i++) {
      w.spawnZombie(w.grid.centreX(cell) + 12, w.grid.centreY(cell));
      run(sim, 3);
    }
    assert.ok(w.stats.kills >= 15, 'it kept firing');
  });

  it('draws zombies to a siren sounded from a building', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    w.squads = [];
    w.stock.supplies = 500;
    const school = w.shelters.find((s) => s.active && s.kind !== 'police');
    assert.ok(school);
    assert.ok(sim.upgradeShelter(school, 'siren'), 'sounded from a building straight away');
    assert.equal(sim.upgradeShelter(school, 'siren'), false, 'then it needs to recharge');
    const siren = w.structures.find((s) => s.kind === 'siren');
    assert.ok(siren);
    // Nobody else nearby: a zombie with prey in reach would chase that instead.
    w.civilians = [];
    for (const sh of w.shelters) {
      if (sh !== school) sh.occupants = 0;
      sh.guards = 0;
    }
    const road = (v: number) => Math.round((v - BLOCK / 2) / BLOCK) * BLOCK + BLOCK / 2;
    const z = w.spawnZombie(road(siren.x - 60), road(siren.y) + BLOCK / 2);
    z.speed = 1.6;
    const before = Math.hypot(z.x - siren.x, z.y - siren.y);
    run(sim, 15);
    assert.ok(Math.hypot(z.x - siren.x, z.y - siren.y) < before - 10);
  });
});

describe('outbreak sites', () => {
  it('marks outbreaks that happen in the fog as a rough search area', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    const far = w.homes.find((h) => h.active && !w.visible[h.cell] && w.outbreaks.every((o) => Math.hypot(o.x - h.x, o.y - h.y) > 200));
    assert.ok(far);
    reportOutbreak(w, far, false);
    const site = w.outbreaks[w.outbreaks.length - 1];
    assert.equal(site.precise, false);
    assert.ok(Math.hypot(site.x - far.x, site.y - far.y) <= site.radius, 'the real spot is inside the search area');
  });
});

describe('wards', () => {
  it('splits the city into wards, the command post\'s already yours', () => {
    const w = newSim().world;
    assert.ok(w.wards.length >= WARDS.min && w.wards.length <= WARDS.max);
    const home = wardAt(w, w.hq);
    assert.ok(home && home.status === 'claimed');
    assert.equal(heldWards(w).length, 1);
    for (const s of w.shelters) assert.ok(wardAt(w, s), `${s.name} lies in a ward`);
    assert.ok(home.neighbours.length > 0);
  });

  it('annexes a neighbouring ward once one of its public buildings is secured, for authority', () => {
    const map = gridTown(600, true);
    const sim = new Sim(map, buildGrid(map), 1);
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    for (const o of w.outbreaks) o.contained = true;
    const target = w.wards.find((k) => k.status === 'unclaimed' && w.shelters.some((s) => s.active && wardAt(w, s) === k));
    assert.ok(target, 'a ward with a public building');
    target.known = true;
    // Hold everything between home and it, so it borders your territory.
    for (const n of target.neighbours) if (n !== target.id) w.wards[n].status = 'claimed';
    w.authority = 500;
    for (const s of w.shelters) if (wardAt(w, s) === target) s.secured = false;
    assert.equal(sim.annexWard(target), false, 'not before a building is secured');
    const building = w.shelters.find((s) => s.active && wardAt(w, s) === target) as Shelter;
    building.secured = true;
    const before = w.authority;
    assert.ok(sim.annexWard(target));
    assert.equal(target.status, 'claimed');
    assert.ok(w.authority < before);
    const far = w.wards.find((k) => k.status === 'unclaimed' && !k.neighbours.some((n) => w.wards[n].status !== 'unclaimed'));
    if (far) assert.equal(sim.annexWard(far), false, 'only wards that border yours');
  });

  it('only lets you build inside your territory', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    assert.ok(sim.canBuild(w.hq.x + 10, w.hq.y + 10) || sim.canBuild(w.hq.x - 10, w.hq.y - 10), 'at home');
    const outside = w.wards.find((k) => k.status === 'unclaimed') as Ward;
    assert.equal(sim.canBuild(outside.x, outside.y), false);
  });

  it('frightens the ward where something happens more than the rest of the city', () => {
    const sim = newSim();
    const w = sim.world;
    const ward = w.wards[w.wards.length - 1];
    const panic = w.panic;
    addPanic(w, 10, 'bites', ward);
    assert.ok(ward.panic > w.panic - panic, 'mostly local');
    assert.ok(compliance(w, ward) < compliance(w, w.wards[0]));
  });

});

describe('districts and fog', () => {
  it('starts with only your own district explored, and nobody sees past its edge', () => {
    const sim = foggySim();
    const w = sim.world;
    const home = wardAt(w, w.hq) as Ward;
    assert.ok(home.known);
    assert.ok(w.wards.filter((k) => k !== home).every((k) => !k.known));
    startNight(sim);
    const far = w.wards.find((k) => !k.known) as Ward;
    const cell = w.grid.nearestOpen(w.grid.cellAt(far.x, far.y), 10);
    const z = w.spawnZombie(w.grid.centreX(cell), w.grid.centreY(cell));
    z.speed = 0;
    const squad = sim.placeSquad(w.hq.x, w.hq.y) ?? w.squads[0];
    squad.x = z.x + 5;
    squad.y = z.y;
    computeVision(w);
    assert.equal(z.visible, false, 'the fog hides it even up close');
    assert.equal(w.explored[cell], 0);
  });

  it('sends a party into a neighbouring district by day; one that returns lifts the fog', () => {
    const sim = foggySim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    const home = wardAt(w, w.hq) as Ward;
    const next = w.wards[home.neighbours[0]];
    w.stock.supplies = 5000;
    w.stock.ammo = 5000;
    assert.equal(sim.sendParty(next, 'large'), false, 'not at night');
    w.phase = 'day';
    assert.equal(sim.annexWard(next), false, 'not before it is explored');
    for (let i = 0; i < 20 && !next.known; i++) sim.sendParty(next, 'large');
    assert.ok(next.known);
    assert.ok(w.events.entries.some((e) => e.text.startsWith(`Report from ${next.name}`)));
    const far = w.wards.find((k) => !k.known && !k.neighbours.some((n) => w.wards[n].known));
    if (far) assert.equal(sim.sendParty(far, 'large'), false, 'only districts next to one you know');
  });
});

describe('outbreaks and routes', () => {
  it('opens on a stopped day, and sends the wave in as night falls', () => {
    const sim = foggySim();
    const w = sim.world;
    sim.begin();
    assert.equal(w.phase, 'day', 'the run opens on a stopped day');
    const first = w.forecasts[0];
    assert.equal(forecastText(first).what, `${first.size} zombies`);
    run(sim, 1);
    assert.equal(w.zombies.length, 0, 'nothing moves by day');
    sim.surviveNight();
    run(sim, 0.2);
    const wave = w.zombies.filter((z) => !z.dead);
    assert.equal(wave.length, first.size, 'they come in the moment night falls');
    assert.ok(wave.every((z) => Math.hypot(z.x - first.x, z.y - first.y) < 40 && z.visible), 'at the marked entry, in view');
    assert.ok(wave.every((z) => z.march && z.march.length > 0), 'each has somewhere to go');
  });

  it('sends each zombie for one of the occupied buildings nearest it, and breaks in fast', () => {
    const sim = foggySim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    sim.surviveNight();
    w.squads = [];
    for (const s of w.shelters) s.guards = 0;
    const hq = w.hqBuilding;
    const home = w.homes.find((h) => h.active && h.residents > 3 && h.doors.every((d) => w.knownCells[d]) && !(hq?.kind === 'home' && hq.id === h.id)) as Home;
    home.hp = home.maxHp;
    const people = homeHeadcount(home);
    const door = home.doors.find((d) => w.grid.open(d)) ?? home.doors[0];
    for (let i = 0; i < 4; i++) w.spawnZombie(w.grid.centreX(door), w.grid.centreY(door));
    run(sim, 0.1);
    const near = nearestTargets(targetsOf(w), w.grid.centreX(door), w.grid.centreY(door));
    assert.ok(near.some((t) => t.ref?.kind === 'home' && t.ref.id === home.id), 'the home at hand is one of the choices');
    w.zombies.forEach((z) => {
      z.march = undefined;
      z.target = { kind: 'home', id: home.id };
    });
    for (let t = 0; t < 8 && !home.breached; t += TICK) sim.step(TICK);
    assert.ok(home.breached, 'four zombies at the door break in within seconds');
    assert.ok(w.zombies.filter((z) => !z.dead).length > 4, 'the people inside joined them');
    assert.ok(people > 0);
  });

  it('takes a life from the command post for each zombie that reaches it', () => {
    const sim = foggySim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    sim.surviveNight();
    w.squads = [];
    for (const s of w.shelters) s.guards = 0;
    const route = routeFrom(w, w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 60, w.hq.y), 8));
    const z = w.spawnZombie(w.grid.centreX(route[0]), w.grid.centreY(route[0]));
    z.march = route;
    z.marchAt = 0;
    z.toHq = true;
    const lives = w.hqLives;
    run(sim, 60);
    assert.ok(z.dead, 'it went in');
    assert.equal(w.hqLives, lives - 1);
  });

  it('steps a zombie caught on something back onto its route', () => {
    const sim = foggySim();
    const w = sim.world;
    startNight(sim);
    const route = routeFrom(w, w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 80, w.hq.y), 8));
    const z = w.spawnZombie(w.grid.centreX(route[0]), w.grid.centreY(route[0]));
    z.march = route;
    z.marchAt = 0;
    z.speed = 0;
    run(sim, 6);
    assert.ok((z.marchAt ?? 0) > 0, 'it moved on along the route');
  });

  it('ends the night once every one of the dead is down', () => {
    const sim = foggySim();
    const w = sim.world;
    startNight(sim);
    sim.surviveNight();
    run(sim, 0.2);
    assert.equal(w.phase, 'night');
    for (const z of w.zombies) z.dead = true;
    run(sim, 0.2);
    assert.equal(w.phase, 'day', 'dawn came early');
  });

  it('names the occupied buildings beside a route as its targets, and passes empty ones by', () => {
    const sim = newSim();
    const w = sim.world;
    const home = occupiedHome(sim);
    const route = routeFrom(w, home.doors[0]);
    assert.ok(routeTargets(w, route).homes.has(home.id));
    home.residents = 0;
    home.incubating = [];
    assert.ok(!routeTargets(w, route).homes.has(home.id));
  });

  it('breaks into an occupied home beside its route before moving on', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    keepDayOpen(sim);
    w.nightfallsSeen = 1;
    w.squads = [];
    w.vehicles = [];
    w.civilians = [];
    for (const s of w.shelters) s.guards = 0;
    const home = occupiedHome(sim);
    const door = home.doors.find((d) => w.grid.open(d) && w.homeDoorOf[d] === home.id) ?? home.doors[0];
    const route = routeFrom(w, door);
    assert.ok(route.length > 5);
    const z = w.spawnZombie(w.grid.centreX(door), w.grid.centreY(door));
    z.march = route;
    z.marchAt = 0;
    run(sim, HOME.maxHp + 5);
    assert.ok(home.breached, 'the home on the route was broken into first');
  });
});

describe('district stores', () => {
});

describe('economy and facilities', () => {
  it('with the radio station held, orders cost half and the wave is forecast at dawn', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    const full = orderCost(w);
    const station = w.shelters.find((s) => s.active) as Shelter;
    station.landmark = 'radio';
    station.secured = true;
    assert.ok(orderCost(w) < full);
    run(sim, 1);
    const wave = w.forecasts.find((f) => f.kind === 'horde');
    assert.ok(wave);
    w.t = (wave.arriveAt - 13 * 60) / CLOCK.minutesPerSecond;
    updateSetPieces(w);
    assert.ok(wave.announced, 'hours before dusk');
  });
});

describe('defences', () => {
  const nestAtHome = (sim: Sim) => {
    const w = sim.world;
    return completeStructure(w, 'gunNest', w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 8));
  };

  it('upgrades along two paths, only one past tier 2', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    w.stock.supplies = 5000;
    w.stock.ammo = 5000;
    const nest = nestAtHome(sim);
    for (let i = 0; i < 4; i++) assert.ok(sim.upgradeDefence(nest, 0), `rapid fire ${i + 1}`);
    assert.equal(sim.upgradeDefence(nest, 0), false, 'tier 4 is the top');
    assert.ok(sim.upgradeDefence(nest, 1));
    assert.ok(sim.upgradeDefence(nest, 1));
    assert.equal(sim.upgradeDefence(nest, 1), false, 'only one path past tier 2');
    assert.equal(sim.upgradeDefence(nest, 2), false, 'only two paths');
    assert.ok(nestReload(nest) < GUN_NEST.reload / 2);
  });

  it('kills a brute in one shot with heavy calibre', () => {
    const sim = newSim();
    const w = sim.world;
    w.mutations.push('brutes');
    const z = w.spawnZombie(w.hq.x, w.hq.y);
    w.rng.next = () => 0;
    fire(w, w.hq.x, w.hq.y, z, 1, 2);
    assert.equal(z.dead, true);
  });

  it('stands a defence idle when its upkeep goes unpaid, and refunds more when sold early', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    const nest = nestAtHome(sim);
    for (const store of w.storesFor(nest)) store.supplies = 0;
    chargeUpkeep(w);
    assert.ok(nest.idle);
    w.stock.supplies = 100;
    assert.ok(sim.payUpkeep(nest));
    assert.equal(nest.idle, false);
    const early = refundOf(w, nest).supplies ?? 0;
    w.t += 120;
    assert.ok((refundOf(w, nest).supplies ?? 0) < early);
    const before = w.stock.supplies;
    assert.ok(sim.sell(nest));
    assert.ok(w.stock.supplies > before);
  });

  it('brings abominations on the later nights, which burst into runners', () => {
    const sim = newSim();
    const w = sim.world;
    const z = w.spawnZombie(w.hq.x, w.hq.y);
    z.boss = true;
    const zombies = w.zombies.length;
    killZombie(w, z);
    assert.equal(w.zombies.length - zombies, DEFENCE.boss.runners);
  });
});

describe('policies and councils', () => {
  it("adopts a tree's policies in order, for authority, with later ones needing more wards", () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    w.authority = 1000;
    assert.ok(sim.adoptPolicy('health'));
    assert.ok(sim.unlocked('testingTent'), 'mass testing unlocks testing tents');
    assert.equal(w.policies.health, 1);
    const needed = wardsNeeded(w, 1);
    if (heldWards(w).length < needed) {
      assert.equal(sim.adoptPolicy('health'), false, 'not enough wards yet');
      for (const k of w.wards.slice(0, needed)) k.status = 'claimed';
    }
    assert.ok(sim.adoptPolicy('health'));
    for (const k of w.wards) k.status = 'claimed';
    assert.ok(sim.adoptPolicy('health'));
    assert.ok(sim.adoptPolicy('health'));
    assert.equal(w.mods.samplesSaved, 4, 'the finisher lands with the fourth');
    assert.equal(sim.adoptPolicy('health'), false);
  });

  it('meets a council request, earns favour and spends it on help', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    assert.equal(w.councils.length, 3);
    const c = w.councils[0];
    c.request = { kind: 'supplies', amount: 50, deadline: w.t + 600 };
    w.stock.supplies = 500;
    assert.ok(sim.sendSupplies(c));
    assert.ok(c.favour > 0);
    c.favour = 100;
    const supplies = w.stock.supplies;
    assert.ok(sim.callHelp(c, 'convoy'));
    assert.ok(w.stock.supplies > supplies);
  });
});

describe('vehicles', () => {
  it('lets a patrol car shoot zombies that come close', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    clearOutbreak(sim);
    w.squads = [];
    w.stock.supplies = 500;
    const car = sim.commissionVehicle('car');
    assert.ok(car);
    const z = w.spawnZombie(car.x + 10, car.y);
    z.speed = 0;
    const ammo = w.stock.ammo;
    run(sim, 20);
    assert.ok(z.dead, 'the officers put it down');
    assert.ok(w.stock.ammo < ammo);
  });

});

describe('unlocks and progress', () => {
  it('holds a capability until what it builds on is held', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    grantForBuilding(w, 'police', 'the station');
    assert.ok(sim.unlocked('sealHome'));
    assert.ok(!sim.unlocked('curfew') && w.pendingUnlocks.has('curfew'), 'curfew builds on the radio');
    w.unlocks.add('radio');
    grantPending(w);
    assert.ok(sim.unlocked('curfew'), 'and arrives once it is held');
    assert.ok(sim.unlocked('k9'), 'K9 builds on sealing homes, taught by the same building');
  });

  it('plays on endlessly after a win, with no further win checks', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    clearOutbreak(sim);
    for (const ward of w.wards) ward.status = 'claimed';
    for (const o of w.outbreaks) o.contained = true;
    run(sim, 2);
    assert.equal(w.status, 'won');
    assert.equal(w.winRoute, 'eradicate');
    assert.ok(sim.goEndless());
    assert.equal(w.status, 'running');
    run(sim, 2);
    assert.equal(w.status, 'running', 'stays running though the city is still reclaimed');
  });

  it('broadcasts on the radio to calm the city, then waits for the cooldown', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    w.unlocks.add('radio');
    w.panic = 50;
    assert.ok(sim.use('radio'));
    assert.ok(w.panic < 50);
    assert.equal(sim.use('radio'), false);
  });
});

describe('set pieces', () => {
  it('marks a bigger wave each dawn, from more directions, and is won after the last night', () => {
    const sim = foggySim();
    const w = sim.world;
    sim.begin();
    const sizes: number[] = [];
    const entries: number[] = [];
    for (let night = 0; night < CAMPAIGN.nightsToWin; night++) {
      const waves = w.forecasts.filter((f) => !f.done && f.kind === 'horde');
      sizes.push(waves.reduce((n, f) => n + f.size, 0));
      entries.push(waves.length);
      assert.ok(sim.surviveNight());
      run(sim, 0.2);
      for (const z of w.zombies) z.dead = true;
      run(sim, 0.2);
      if (night < CAMPAIGN.nightsToWin - 1) assert.equal(w.phase, 'day', `day ${night + 2} begins`);
    }
    assert.deepEqual(sizes, CAMPAIGN.waves.slice(0, CAMPAIGN.nightsToWin));
    assert.ok(entries[0] === 1 && entries[entries.length - 1] > 1, 'more directions as the nights go on');
    assert.equal(w.status, 'won');
  });

  it("turns a wave's route with a barricade", () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    run(sim, 1);
    const wave = w.forecasts.find((f) => f.kind === 'horde');
    assert.ok(wave);
    const before = waveRoute(w, wave);
    const blocked = before[Math.floor(before.length / 2)];
    w.grid.barricade[blocked] = 30;
    w.barricadeVersion++;
    const after = waveRoute(w, wave);
    assert.ok(after.length > 1);
    assert.ok(!after.includes(blocked), 'it goes round');
  });
});

describe('a lived-in start', () => {
  it('opens with no units, no lorries and no traffic, everyone indoors', () => {
    const w = startingSim(3).world;
    assert.equal(w.vehicles.length, 0);
    assert.equal(w.squads.length, 0);
    assert.equal(w.traffic.length, 0);
    assert.equal(w.zoneDirective, 'stay');
  });
});

describe('unit orders', () => {
  it('gathers every discovered find, then goes back to its post', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.squads[0];
    const post = { x: s.postX, y: s.postY };
    for (const f of w.finds) f.discovered = false;
    const finds = w.finds.slice(0, 2);
    for (const f of finds) f.discovered = true;
    assert.equal(sim.gather([s], []), 2);
    assert.equal(s.queue.length, 2, 'the second find, then home');
    assert.deepEqual(s.queue[s.queue.length - 1], post);
  });

});

describe('building duties', () => {
  it('keeps people in when set by hand to no duties', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.shelters.find((x) => x.active && !isHqShelter(w, x) && x.capacity >= 40);
    assert.ok(s);
    s.occupants = 40;
    s.store.supplies = 5;
    sim.setDuties(s, { auto: false, scavenge: 0, protect: 0 });
    run(sim, 2);
    assert.equal(s.scavenging.out, 0);
  });
});

describe('everyday life and patrols', () => {
  it('sends people out on errands when told to carry on, and keeps them in under stay-home', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    w.zoneDirective = 'normal';
    clearOutbreak(sim);
    for (const o of w.outbreaks) o.contained = true;
    for (const h of w.homes) if (h.active) h.residents = 10;
    w.civilians = [];
    run(sim, 60);
    const out = w.civilians.filter((c) => c.intent === 'errand' || c.intent === 'home').length;
    assert.ok(out > 0, 'people come and go');
    const everywhere: Pt[] = [
      [-10, -10],
      [10000, -10],
      [10000, 10000],
      [-10, 10000],
    ];
    sim.setAreaDirective(everywhere, 'stay');
    w.civilians = [];
    run(sim, 30);
    assert.equal(w.civilians.filter((c) => c.intent === 'errand').length, 0, 'nobody sets out under stay-home');
  });

  it('patrols a circle of the size given', () => {
    const sim = newSim();
    startNight(sim);
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.squads[0];
    assert.equal(sim.patrolArea([s], [], w.hq.x + 40, w.hq.y, 70), 1);
    assert.equal(s.patrolRadius, 70);
    assert.equal(s.stance, 'hunt');
  });
});

describe('day orders', () => {
  it('sends a squad placed by day straight to its post, keeping the way it went for the renderer', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    w.phase = 'day';
    const before = w.squads.length;
    const spot = { x: w.hq.x + 60, y: w.hq.y };
    const squad = sim.apply({ kind: 'squad', x: spot.x, y: spot.y }) as ReturnType<typeof createSquad> | undefined;
    assert.ok(squad, 'the squad was recruited');
    assert.equal(w.squads.length, before + 1);
    assert.ok(Math.hypot(squad.x - squad.postX, squad.y - squad.postY) < 3, 'it is already at its post');
    assert.ok(squad.trail && squad.trail.length >= 4, 'its walk there is kept');
  });

});

describe('undo', () => {
  it('takes back day actions one at a time, stores included', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    w.phase = 'day';
    const pool = () => JSON.stringify(w.poolAt(w.hq));
    const before = { pool: pool(), squads: w.squads.length, structures: w.structures.length, log: sim.log.length };
    sim.apply({ kind: 'squad', x: w.hq.x + 40, y: w.hq.y });
    sim.apply({ kind: 'build', structure: 'watchtower', x: w.hq.x + 30, y: w.hq.y + 30 });
    assert.ok(sim.canUndo);
    const t0 = performance.now();
    assert.ok(sim.undo());
    assert.ok(performance.now() - t0 < 500, 'undo is quick');
    assert.equal(w.structures.length, before.structures);
    assert.ok(sim.undo());
    assert.equal(w.squads.length, before.squads);
    assert.equal(pool(), before.pool, 'everything spent came back');
    assert.equal(sim.log.length, before.log);
    assert.ok(!sim.undo());
  });

  it('cannot take back anything from before the night began', () => {
    const sim = newSim();
    const w = sim.world;
    startNight(sim);
    w.phase = 'day';
    sim.apply({ kind: 'squad', x: w.hq.x + 40, y: w.hq.y });
    w.phase = 'night';
    assert.ok(!sim.canUndo);
  });
});
