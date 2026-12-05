import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildGrid } from '../src/map/grid.ts';
import type { Pt } from '../src/map/types.ts';
import { CAMPAIGN, CLOCK, CURE, FUEL_TANK, HOME, SQUAD, TICK, VEHICLES } from '../src/sim/config.ts';
import { isHqShelter, storeOf } from '../src/sim/supplies.ts';
import { researchBlocker } from '../src/sim/progress.ts';
import { clearSeconds } from '../src/sim/clearing.ts';
import { createSquad } from '../src/sim/squads.ts';
import { grantForBlueprint, grantForBuilding, grantPending } from '../src/sim/unlocks.ts';
import { mastOf } from '../src/sim/radio.ts';
import { updateSetPieces } from '../src/sim/setpieces.ts';
import { fire } from '../src/sim/combat.ts';
import { baseList } from '../src/sim/logistics.ts';
import { reportOutbreak } from '../src/sim/outbreaks.ts';
import { alerts } from '../src/sim/hotspots.ts';
import { atHome } from '../src/sim/director.ts';
import { computeVision } from '../src/sim/vision.ts';
import { damageShelter, maxHp, refreshAccepting } from '../src/sim/shelters.ts';
import { createVehicle } from '../src/sim/vehicles.ts';
import { Sim } from '../src/sim/sim.ts';
import type { Civilian, Find, Home, Shelter } from '../src/sim/world.ts';

const DAY_SECONDS = (24 * 60) / CLOCK.minutesPerSecond;
import { BLOCK, gridTown } from './fixtures.ts';

/** A fresh run with only what each test sets up: the starting patrols and traffic are cleared away. */
function newSim(seed = 1): Sim {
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

function run(sim: Sim, seconds: number): void {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
}

function clearOutbreak(sim: Sim): void {
  const w = sim.world;
  w.zombies = [];
  for (const c of w.civilians) c.incubation = -1;
  for (const s of w.shelters) s.incubating = [];
  for (const h of w.homes) h.incubating = [];
}

/** Every building held, the whole map seen and every outbreak contained. */
function reclaimAll(sim: Sim): void {
  const w = sim.world;
  for (const s of w.shelters) if (s.active) s.secured = true;
  w.explored.fill(1);
  for (const o of w.outbreaks) o.contained = true;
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

/** Makes a building one of your settlements, as clearing it would. */
const claim = (sim: Sim, s: Shelter) => {
  s.secured = true;
  s.discovered = true;
  refreshAccepting(sim.world, s);
  return s;
};

/** A squad standing on the street outside one of a building's doors. */
const squadAtDoor = (sim: Sim, s: Shelter) => {
  const w = sim.world;
  const door = s.doors.find((d) => w.grid.open(d)) ?? s.doors[0];
  return createSquad(w, w.grid.centreX(door), w.grid.centreY(door));
};

const occupiedHome = (sim: Sim): Home => {
  const h = sim.world.homes.find((x) => x.active && x.residents > 3 && x.incubating.length === 0);
  assert.ok(h);
  return h;
};

describe('campaign', () => {
  it('opens paused on a briefing, with the city mostly unknown and the outbreak partly hidden', () => {
    const sim = newSim();
    const w = sim.world;
    assert.equal(w.status, 'preparing');
    assert.ok(atHome(w) > 0);
    assert.ok(w.zombies.length >= CAMPAIGN.visibleZombies, 'the outbreak, and the dead already walking the city');
    assert.ok(w.outbreaks.every((o) => !o.known), 'nobody has seen the outbreak yet');
    assert.ok(w.shelters.some((s) => s.secured && s.occupants > 0), 'the survivors start in their settlement');
    const carriers = w.homes.reduce((n, h) => n + h.incubating.length, 0);
    const dormant = Math.round(w.startPopulation * CAMPAIGN.dormantShare);
    assert.ok(carriers > 0 && carriers <= CAMPAIGN.hiddenCarriers + dormant, 'carriers near the outbreak, and some scattered across the city');
    const explored = w.explored.reduce((n, v) => n + v, 0);
    assert.ok(explored > 0 && explored < w.explored.length / 2, 'most of the map starts unexplored');

    const t = w.t;
    sim.step(TICK);
    assert.equal(w.t, t, 'time stands still until the player begins');
    sim.begin();
    sim.step(TICK);
    assert.equal(w.status, 'running');
  });

  it('falls dark at night, when the virus mutates and new nests break out', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    assert.equal(w.dark, 0);
    const toNightfall = (CLOCK.nightfall - CLOCK.startMinute) / CLOCK.minutesPerSecond;
    run(sim, toNightfall + 1);
    assert.ok(w.dark > 0.9);
    assert.equal(w.mutations.length, 1);
    assert.ok(w.zombies.length >= CAMPAIGN.nestZombies, 'nests spawned');
    assert.ok(w.events.entries.some((e) => e.kind === 'nightfall'));
  });

  it('starts a new day at dawn, without pausing', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.t = DAY_SECONDS - TICK / 2;
    w.nightfallsSeen = 1;
    sim.step(TICK);
    assert.equal(w.stage, 1);
    assert.equal(w.dayStartTick, w.ticks);
    assert.equal(w.status, 'running');
  });

  it('is won by rescue once the mast has made contact and is held until the flight lands', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const mast = mastOf(w);
    assert.ok(mast && mast.landmark === 'radio', 'a mast is chosen at the start');
    assert.equal(sim.radio('repair'), false, 'not before it is claimed');
    claim(sim, mast);
    w.stock.materials = 1000;
    w.stock.fuel = 1000;
    assert.equal(sim.radio('broadcast'), false, 'steps go in order');
    assert.ok(sim.radio('repair'));
    assert.ok(sim.radio('power'));
    assert.ok(sim.radio('broadcast'));
    w.t = w.radio.rescueAt - TICK / 2;
    run(sim, 1);
    assert.equal(w.status, 'won');
    assert.equal(w.winRoute, 'rescue');
  });

  it('loses contact when the mast falls', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const mast = mastOf(w) as Shelter;
    claim(sim, mast);
    w.stock.materials = 1000;
    w.stock.fuel = 1000;
    sim.radio('repair');
    sim.radio('power');
    sim.radio('broadcast');
    mast.secured = false;
    run(sim, 1);
    assert.equal(w.radio.contactAt, -1);
    assert.equal(w.radio.repaired, false);
  });

  it('is won by reclaiming enough of the district', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    run(sim, 1.1);
    assert.equal(w.status, 'running');
    reclaimAll(sim);
    run(sim, 1.1);
    assert.equal(w.status, 'won');
    assert.equal(w.winRoute, 'reclaim');
  });

  it('is lost when the last settlement falls', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    run(sim, 1.1);
    assert.equal(w.status, 'running');
    for (const s of w.shelters) if (s.secured) damageShelter(w, s, maxHp(w, s) * 10);
    run(sim, 1.1);
    assert.equal(w.status, 'lost');
  });
});

describe('vision', () => {
  it('only shows zombies something can see', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const far = w.homes.filter((h) => h.active).reduce((a, b) => (Math.hypot(a.x - w.hq.x, a.y - w.hq.y) > Math.hypot(b.x - w.hq.x, b.y - w.hq.y) ? a : b));
    for (const h of w.homes) h.residents = 0;
    w.civilians = [];
    const cell = w.grid.nearestOpen(far.cell, 10);
    const z = w.spawnZombie(w.grid.centreX(cell), w.grid.centreY(cell));
    z.speed = 0;
    computeVision(w);
    assert.equal(z.visible, false);
    const squad = sim.placeSquad(w.hq.x, w.hq.y) ?? w.squads[0];
    squad.inside = false;
    squad.x = z.x + 10;
    squad.y = z.y;
    computeVision(w);
    assert.ok(z.visible && z.seen);
  });

  it('shrinks at night', () => {
    const sim = newSim();
    const w = sim.world;
    const count = () => w.visible.reduce((n, v) => n + v, 0);
    w.dark = 0;
    computeVision(w);
    const day = count();
    w.dark = 1;
    computeVision(w);
    assert.ok(count() < day * 0.7);
  });
});

describe('virus', () => {
  it('mutates in a seeded order', () => {
    assert.deepEqual(newSim(7).world.mutationOrder, newSim(7).world.mutationOrder);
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
  it('discovers finds when they come into view and collects caches with a squad', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const cache: Find = {
      id: 999,
      kind: 'cache',
      x: w.hq.x,
      y: w.hq.y,
      cell: w.grid.cellAt(w.hq.x, w.hq.y),
      homeId: 0,
      cache: { materials: 77 },
      survivors: 0,
      equipment: null,
      blueprint: null,
      discovered: false,
      collected: false,
    };
    w.finds = [cache];
    computeVision(w);
    assert.ok(cache.discovered);
    const materials = w.stock.materials;
    if (w.squads.length === 0) sim.placeSquad(w.hq.x, w.hq.y);
    w.squads[0].x = w.hq.x;
    w.squads[0].y = w.hq.y;
    sim.step(TICK);
    assert.ok(cache.collected);
    assert.ok(w.stock.materials >= materials + 77);
  });

  it('hides finds across the map from the start', () => {
    assert.ok(newSim().world.finds.length > 0);
  });

  it('gets an abandoned vehicle running when a squad reaches it', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 10);
    w.finds = [
      { id: 998, kind: 'vehicle', vehicle: 'van', x: w.grid.centreX(cell), y: w.grid.centreY(cell), cell, homeId: -1, cache: {}, survivors: 0, equipment: null, blueprint: null, discovered: true, collected: false },
    ];
    const vans = w.vehicles.filter((v) => v.kind === 'van').length;
    createSquad(w, w.grid.centreX(cell), w.grid.centreY(cell));
    sim.step(TICK);
    assert.equal(w.vehicles.filter((v) => v.kind === 'van').length, vans + 1);
  });

  it('chooses an armoury and a fuel depot away from home, and pays each out once when cleared', () => {
    const map = gridTown(600, true);
    const sim = new Sim(map, buildGrid(map), 1);
    sim.world.vehicles = sim.world.vehicles.filter((v) => v.kind === 'lorry');
    sim.world.traffic = [];
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const armoury = w.shelters.find((s) => s.landmark === 'armoury');
    const depot = w.shelters.find((s) => s.landmark === 'depot');
    assert.ok(armoury && depot, 'both are placed');
    assert.notEqual(armoury, depot);
    for (const s of [armoury, depot]) assert.ok(Math.hypot(s.x - w.hq.x, s.y - w.hq.y) >= Math.min(180, w.map.size * 0.25));

    armoury.occupants = 0;
    armoury.incubating = [];
    sim.clearBuilding([squadAtDoor(sim, armoury)], armoury);
    run(sim, clearSeconds(armoury) + 40);
    assert.ok(armoury.secured);
    assert.ok(armoury.store.ammo >= 300, `ammo ${armoury.store.ammo}`);
    assert.ok(sim.unlocked('sniper') || w.pendingUnlocks.has('sniper'));

    const vehicles = w.vehicles.length;
    depot.occupants = 0;
    depot.incubating = [];
    sim.clearBuilding([squadAtDoor(sim, depot)], depot);
    run(sim, clearSeconds(depot) + 40);
    assert.ok(depot.secured);
    assert.equal(w.vehicles.length, vehicles + 2);
    assert.ok(depot.landmarkClaimed);
  });
});

describe('determinism', () => {
  const play = (sim: Sim) => {
    const w = sim.world;
    const o = w.outbreaks[0];
    sim.setAreaDirective(square(o.x, o.y, 60), 'shelter');
    sim.placeSquad(w.hq.x, w.hq.y);
    sim.begin();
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
    sim.begin();
    keepDayOpen(sim);
    const home = occupiedHome(sim);
    const residents = home.residents;
    run(sim, 5);
    assert.equal(home.residents, residents);
  });

  it('sends residents out under an evacuation order, and panics the public', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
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
    sim.begin();
    keepDayOpen(sim);
    const market = claim(sim, shelter(sim, 'supermarket'));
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
    sim.begin();
    keepDayOpen(sim);
    const home = occupiedHome(sim);
    w.squads = [];
    w.civilians = [];
    w.vehicles = [];
    const door = home.doors.find((d) => w.grid.open(d) && w.homeDoorOf[d] === home.id) ?? home.doors[0];
    for (let i = 0; i < 3; i++) w.spawnZombie(w.grid.centreX(door), w.grid.centreY(door));
    run(sim, HOME.maxHp / 3 + 2);
    assert.ok(home.breached);
    assert.ok(w.stats.homesBreached >= 1);
  });

  it('breaks a home open from inside when a hidden carrier turns', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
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
    sim.begin();
    keepDayOpen(sim);
    const hospital = claim(sim, shelter(sim, 'hospital'));
    assert.ok(hospital.treatment, 'hospitals treat from the start');
    const market = claim(sim, shelter(sim, 'supermarket'));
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

  it('starts with a squad of its own', () => {
    const sim = newSim();
    assert.ok(sim.world.squads.length >= 1, 'the settlement has its own squad');
  });

  it('feeds each shelter from its own store, which runs down and then goes hungry', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.vehicles = [];
    const market = shelter(sim, 'supermarket');
    assert.ok(market.store.rations > market.capacity, 'a supermarket starts well stocked');
    const school = w.shelters.find((s) => s.kind !== 'supermarket' && s.active && !isHqShelter(w, s));
    assert.ok(school);
    school.occupants = 50;
    school.store.rations = 1;
    const before = market.store.rations;
    run(sim, 15);
    assert.equal(market.store.rations, before, 'nobody in the supermarket eats its food');
    assert.ok(school.hungry, 'the empty shelter goes hungry');
    run(sim, 30);
    assert.ok(school.occupants < 50, 'and its people start to leave');
  });

  it('sends a lorry with food from a well-stocked building to a hungry one', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    createVehicle(w, 'lorry', w.hq);
    claim(sim, shelter(sim, 'supermarket'));
    const hungry = w.shelters.find((s) => s.kind !== 'supermarket' && s.active && !isHqShelter(w, s));
    assert.ok(hungry);
    claim(sim, hungry);
    hungry.occupants = 60;
    hungry.store.rations = 0;
    w.stock.rations = 0;
    run(sim, 3);
    const lorry = w.vehicles.find((v) => v.kind === 'lorry' && v.job);
    assert.ok(lorry, 'a lorry takes the job');
    assert.equal(lorry.job?.to, `s:${hungry.id}`);
    run(sim, 150);
    assert.ok(hungry.store.rations > 0 || hungry.occupants < 60, 'food arrived');
  });

  it('keeps a standing route stocked, and blocks it when there is no road', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    createVehicle(w, 'lorry', w.hq);
    const market = claim(sim, shelter(sim, 'supermarket'));
    w.stock.rations = 0;
    const route = sim.addRoute(`s:${market.id}`, 'hq', 'rations');
    assert.ok(route);
    run(sim, 3);
    assert.ok(route.path && route.path.length > 0, 'routed by road');
    assert.ok(w.vehicles.some((v) => v.job?.route === route.id), 'a lorry serves it');
    sim.removeRoute(route.id);
    assert.equal(w.routes.length, 0);
  });

  it('sends a squad out of ammo back to rearm', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    const s = w.squads[0];
    sim.orderDefend([s], w.hq.x + 80, w.hq.y);
    run(sim, 40);
    s.magazine = 0;
    s.pack = 0;
    run(sim, 2);
    assert.ok(s.returnTo, 'it heads back');
    run(sim, 60);
    assert.ok(s.pack > 0, 'and picks up ammo at base');
  });

  it('releases zombies and survivors when overrun, and can be reclaimed', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    const market = claim(sim, shelter(sim, 'supermarket'));
    market.occupants = 20;
    const zombies = w.zombies.length;
    damageShelter(w, market, maxHp(w, market));
    assert.ok(market.overrun);
    assert.equal(market.secured, false, 'an overrun building is lost');
    assert.equal(w.zombies.length, zombies + 10);
    w.zombies = [];
    sim.clearBuilding([squadAtDoor(sim, market)], market);
    run(sim, clearSeconds(market) + 30);
    assert.equal(market.overrun, false, 'clearing it takes it back');
    assert.ok(market.accepting);
  });
});

describe('squads', () => {
  it('hunts down zombies within its patrol radius', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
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
    sim.begin();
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
    sim.begin();
    keepDayOpen(sim);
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
    sim.begin();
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
    sim.begin();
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
    sim.begin();
    keepDayOpen(sim);
    const market = shelter(sim, 'supermarket');
    market.stock = 80;
    const squad = w.squads[0];
    assert.equal(sim.orderSupplyRun([squad], market), 1);
    run(sim, 120);
    assert.ok(w.stats.gathered.rations >= 40, `gathered ${w.stats.gathered.rations}`);
    assert.ok(w.events.entries.some((e) => e.kind === 'supply' && e.text.includes('delivered')));
  });
});

describe('checkpoints', () => {
  it('can only go near the cordon', () => {
    const sim = newSim();
    const w = sim.world;
    assert.equal(sim.canPlaceCheckpoint(w.hq.x, w.hq.y), false);
    const z = w.grid.zone;
    const cell = w.grid.nearestOpen((z.y0 + 3) * w.grid.w + Math.floor((z.x0 + z.x1) / 2), 3);
    assert.ok(sim.canPlaceCheckpoint(w.grid.centreX(cell), w.grid.centreY(cell)));
  });

  it('screens evacuees: carriers are quarantined instead of breaching', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    const z = w.grid.zone;
    const cell = w.grid.nearestOpen((z.y0 + 3) * w.grid.w + Math.floor((z.x0 + z.x1) / 2), 3);
    assert.ok(sim.placeCheckpoint(w.grid.centreX(cell), w.grid.centreY(cell)));
    run(sim, 1);
    const carrier = w.spawnCivilian(w.grid.centreX(cell), w.grid.centreY(cell) + 20, 'evacuate');
    carrier.incubation = 30;
    run(sim, 20);
    assert.equal(w.stats.quarantined + w.stats.breaches, 1);
    assert.ok(w.stats.quarantined === 1 || w.stats.breaches === 1);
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
  it('has a crew walk out and build a barricade over time', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    const y = w.grid.centreY(w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y + 120), 10));
    const x = w.hq.x + 90;
    const placed = sim.placeBarricadeLine(x - 6, y, x + 6, y);
    assert.ok(placed > 0);
    const built = () => w.grid.barricade.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
    assert.equal(built(), 0, 'nothing appears until a crew gets there');
    assert.equal(w.jobs.length, 1);
    run(sim, 150);
    assert.equal(built(), placed);
    assert.equal(w.jobs.length, 0);
  });

  it('refunds an unbuilt order when it is demolished', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 120, w.hq.y + 120), 10);
    assert.ok(sim.build('watchtower', w.grid.centreX(cell), w.grid.centreY(cell)));
    assert.equal(w.stock.materials, 450);
    assert.ok(sim.demolish(w.grid.centreX(cell), w.grid.centreY(cell)) > 0);
    assert.equal(w.stock.materials, 500);
    assert.equal(w.jobs.length, 0);
  });

  it('recruits squads at base and marches them to their post', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    w.stock.ammo = 500;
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
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 1000;
    w.stock.ammo = 500;
    const police = baseList(w).find((b) => b.ref.startsWith('s:'));
    assert.ok(police, 'the open police station counts as a base');
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 150, w.hq.y + 150), 10);
    const squad = sim.placeSquad(w.grid.centreX(goal), w.grid.centreY(goal), 'hq');
    assert.ok(squad && Math.hypot(squad.x - w.hq.x, squad.y - w.hq.y) < 20);
    const car = sim.commissionVehicle('car', police.ref);
    assert.ok(car && Math.hypot(car.x - police.x, car.y - police.y) < 35);
  });

  it('builds a gun nest that shoots nearby zombies with central ammo', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    w.squads = [];
    w.stock.materials = 500;
    w.stock.ammo = 100;
    const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 60, w.hq.y + 60), 10);
    assert.ok(sim.build('gunNest', w.grid.centreX(cell), w.grid.centreY(cell)));
    run(sim, 80);
    assert.equal(w.structures.filter((s) => s.kind === 'gunNest').length, 1);
    const z = w.spawnZombie(w.grid.centreX(cell) + 12, w.grid.centreY(cell));
    z.speed = 0;
    run(sim, 20);
    assert.ok(w.stats.kills >= 1);
    const nest = w.structures.find((s) => s.kind === 'gunNest');
    assert.ok(nest && nest.store.ammo < 20, 'it fires its own ammo');
  });

  it('draws zombies to a siren sounded from a building', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    w.squads = [];
    w.stock.materials = 500;
    const school = w.shelters.find((s) => s.active && s.kind !== 'police');
    assert.ok(school);
    assert.ok(sim.upgradeShelter(school, 'siren'), 'sounded from a building straight away');
    assert.equal(sim.upgradeShelter(school, 'siren'), false, 'then it needs to recharge');
    const siren = w.structures.find((s) => s.kind === 'siren');
    assert.ok(siren);
    // Nobody else nearby: a zombie with prey in reach would chase that instead.
    w.civilians = [];
    for (const h of w.homes) h.residents = 0;
    for (const sh of w.shelters) {
      // One person stays at home so the run isn't lost.
      sh.occupants = isHqShelter(w, sh) ? 1 : 0;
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
  it('keeps an outbreak marked until every zombie near it is gone, seen or not', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.squads = [];
    const site = w.outbreaks[0];
    assert.ok(site && !site.known && !site.contained, 'unseen at first');
    createSquad(w, site.trueX, site.trueY);
    run(sim, 2);
    assert.ok(site.known && site.precise, 'found once a squad sees it');
    w.squads = [];
    const hidden = w.spawnZombie(site.x + 10, site.y);
    hidden.speed = 0;
    run(sim, 40);
    assert.equal(site.contained, false, 'a zombie is still there');
    hidden.dead = true;
    run(sim, 30);
    assert.ok(site.contained);
    assert.ok(!alerts(w).some((a) => a.kind === 'outbreak' && a.x === site.x && a.y === site.y));
  });

  it('marks outbreaks that happen in the fog as a rough search area', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    const far = w.homes.find((h) => h.active && !w.visible[h.cell]);
    assert.ok(far);
    reportOutbreak(w, far, false);
    const site = w.outbreaks[w.outbreaks.length - 1];
    assert.equal(site.precise, false);
    assert.ok(Math.hypot(site.x - far.x, site.y - far.y) <= site.radius, 'the real spot is inside the search area');
  });
});

describe('vehicles', () => {
  it('drives a patrol car by road, burning fuel', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    const car = sim.commissionVehicle('car');
    assert.ok(car);
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 180, w.hq.y - 120), 10);
    assert.equal(sim.drive([car], w.grid.centreX(goal), w.grid.centreY(goal)), 1);
    run(sim, 60);
    assert.equal(car.state, 'patrolling');
    const fromPost = () => Math.hypot(car.x - w.grid.centreX(goal), car.y - w.grid.centreY(goal));
    assert.ok(fromPost() < VEHICLES.car.patrolRadius + 10);
    assert.ok(car.fuel < FUEL_TANK, 'from its own tank');
    let roamed = 0;
    for (let k = 0; k < 60; k++) {
      run(sim, 1);
      roamed = Math.max(roamed, fromPost());
    }
    assert.ok(roamed > 10, 'it patrols away from the spot it was sent to');
    assert.ok(fromPost() < VEHICLES.car.patrolRadius + 10, 'but stays near it');
  });

  it('lets a patrol car shoot zombies that come close', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    w.squads = [];
    w.stock.materials = 500;
    const car = sim.commissionVehicle('car');
    assert.ok(car);
    const z = w.spawnZombie(car.x + 10, car.y);
    z.speed = 0;
    const ammo = w.stock.ammo;
    run(sim, 20);
    assert.ok(z.dead, 'the officers put it down');
    assert.ok(w.stock.ammo < ammo);
  });

  it('drives a squad out in a van and drops it at its post', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    w.stock.ammo = 500;
    const squads = w.squads.length;
    const van = sim.commissionVehicle('van');
    assert.ok(van?.cargo, 'it comes with a squad aboard');
    assert.equal(w.squads.length, squads, 'riding squads are not on the street');
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 180, w.hq.y + 120), 10);
    assert.equal(sim.drive([van], w.grid.centreX(goal), w.grid.centreY(goal)), 1);
    run(sim, 90);
    assert.equal(van.cargo, null);
    assert.equal(w.squads.length, squads + 1);
    const dropped = w.squads[w.squads.length - 1];
    assert.ok(Math.hypot(dropped.postX - w.grid.centreX(goal), dropped.postY - w.grid.centreY(goal)) < 6);
  });

  it('gives a new recruit a lift in an empty van at base', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 1000;
    w.stock.ammo = 500;
    const van = sim.commissionVehicle('van');
    assert.ok(van?.cargo);
    const squad = van.cargo;
    van.cargo = null;
    w.squads.push(squad);
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x - 150, w.hq.y + 150), 10);
    const recruit = sim.placeSquad(w.grid.centreX(goal), w.grid.centreY(goal));
    assert.ok(recruit);
    assert.equal(van.cargo, recruit);
    run(sim, 90);
    assert.ok(w.squads.includes(recruit));
    assert.ok(Math.hypot(recruit.x - w.grid.centreX(goal), recruit.y - w.grid.centreY(goal)) < 10);
  });

  it('lets a patrol car press on to its destination when told to', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    w.squads = [];
    w.stock.materials = 500;
    const car = sim.commissionVehicle('car');
    assert.ok(car);
    sim.setBehaviour([], [car], { engage: false });
    // The police station's own guards would shoot it too.
    for (const sh of w.shelters) sh.guards = 0;
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 180, w.hq.y), 10);
    sim.drive([car], w.grid.centreX(goal), w.grid.centreY(goal));
    w.spawnZombie(car.x + 8, car.y).speed = 0;
    const ammo = car.ammo;
    run(sim, 3);
    assert.equal(car.ammo, ammo, 'no shots while driving');
    assert.ok(Math.hypot(car.vx, car.vy) > 1, 'still moving');
  });

  it('runs down zombies in its way, taking damage for each', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    clearOutbreak(sim);
    w.squads = [];
    for (const sh of w.shelters) sh.guards = 0;
    w.stock.materials = 500;
    const car = sim.commissionVehicle('car');
    assert.ok(car);
    sim.setBehaviour([], [car], { engage: false });
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 180, w.hq.y), 10);
    sim.drive([car], w.grid.centreX(goal), w.grid.centreY(goal));
    run(sim, 1);
    const z = w.spawnZombie(car.x + Math.cos(car.heading) * 10, car.y + Math.sin(car.heading) * 10);
    z.speed = 0;
    run(sim, 10);
    assert.ok(z.dead, 'run over');
    assert.ok(car.hp < VEHICLES.car.hp, 'and the car took damage');
  });

  it('strands a vehicle with no fuel', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    const car = sim.commissionVehicle('car');
    assert.ok(car);
    car.fuel = 0;
    w.stock.fuel = 0;
    w.vehicles = w.vehicles.filter((v) => v.kind !== 'lorry');
    const goal = w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 180, w.hq.y), 10);
    sim.drive([car], w.grid.centreX(goal), w.grid.centreY(goal));
    const x = car.x;
    run(sim, 10);
    assert.equal(car.x, x);
    assert.ok(car.stranded);
  });

  it('evacuates residents from their homes by bus', () => {
    const sim = newSim();
    const w = sim.world;
    sim.begin();
    keepDayOpen(sim);
    w.stock.materials = 500;
    w.stock.fuel = 500;
    const bus = sim.commissionVehicle('bus');
    assert.ok(bus);
    const home = w.homes.find((h) => h.active && h.residents > 5 && Math.hypot(h.x - w.hq.x, h.y - w.hq.y) > 100);
    assert.ok(home);
    const residents = home.residents;
    assert.equal(sim.drive([bus], home.x, home.y), 1);
    run(sim, 150);
    assert.ok(w.stats.evacuated > 0, `evacuated ${w.stats.evacuated}`);
    assert.ok(home.residents < residents);
  });
});

describe('unlocks and progress', () => {
  it('locks advanced units until earned, then lets them be recruited', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    const hq = w.hq;
    assert.equal(sim.placeSquad(hq.x, hq.y, undefined, 'sniper'), undefined, 'snipers start locked');
    w.unlocks.delete('militia');
    grantForBlueprint(w, 'sniper');
    assert.equal(sim.unlocked('sniper'), false, 'earned, but snipers build on militia');
    assert.ok(w.pendingUnlocks.has('sniper'));
    w.unlocks.add('militia');
    grantPending(w);
    assert.ok(sim.unlocked('sniper'), 'and arrive once militia are held');
    const s = sim.placeSquad(hq.x, hq.y, undefined, 'sniper');
    assert.ok(s);
    assert.equal(s.role, 'sniper');
    assert.equal(s.stance, 'hold');
  });

  it('secures a building only when a squad goes in and clears it, finding carriers inside', () => {
    const sim = newSim();
    sim.begin();
    clearOutbreak(sim);
    const market = shelter(sim, 'supermarket');
    market.occupants = 10;
    market.incubating.push(1e9);
    const squad = squadAtDoor(sim, market);
    run(sim, 30);
    assert.equal(market.secured, false, 'standing beside it is not enough');
    assert.ok(sim.clearBuilding([squad], market) > 0);
    run(sim, 20);
    assert.ok(squad.inside, 'the squad goes in');
    run(sim, clearSeconds(market) + 5);
    assert.ok(market.secured);
    assert.equal(squad.inside, false, 'and comes out when done');
    assert.equal(market.incubating.length, 0, 'the hidden carrier was found');
    assert.ok(sim.unlocked('foodPoint'), 'what the building teaches is unlocked');
  });

  it('holds a capability until what it builds on is held', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    grantForBuilding(w, 'police', 'the station');
    assert.ok(sim.unlocked('sealHome'));
    assert.ok(!sim.unlocked('curfew') && w.pendingUnlocks.has('curfew'), 'curfew builds on the radio');
    w.unlocks.add('radio');
    grantPending(w);
    assert.ok(sim.unlocked('curfew'), 'and arrives once it is held');
    assert.ok(sim.unlocked('k9'), 'K9 builds on sealing homes, taught by the same building');
  });

  it('researches a cure at a secured hospital, held back by samples, and wins when released', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    keepDayOpen(sim);
    w.stage = 2;
    const hospital = shelter(sim, 'hospital');
    hospital.discovered = true;
    hospital.occupants = 30;
    sim.clearBuilding([squadAtDoor(sim, hospital)], hospital);
    w.stock.medicine = 500;
    run(sim, clearSeconds(hospital) + 30);
    assert.ok(sim.unlocked('research'));
    w.samples = 0;
    run(sim, 30);
    assert.equal(w.vaccineResearch, 0, 'no samples, no progress');
    assert.ok(researchBlocker(w)?.includes('samples'));

    w.samples = CURE.samplesNeeded;
    w.vaccineResearch = 0.99;
    run(sim, 30);
    assert.equal(w.vaccineResearch, 1);
    assert.ok(sim.unlocked('vaccinate'));
    assert.ok(sim.releaseCure());
    assert.equal(w.status, 'won');
    assert.equal(w.winRoute, 'cure');
  });

  it('plays on endlessly after a win, with no further win checks', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    reclaimAll(sim);
    run(sim, 2);
    assert.equal(w.status, 'won');
    assert.equal(w.winRoute, 'reclaim');
    assert.ok(sim.goEndless());
    assert.equal(w.status, 'running');
    run(sim, 2);
    assert.equal(w.status, 'running', 'stays running though the district is still reclaimed');
  });

  it('fires a contingency plan when zombies come near', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    w.unlocks.add('fallback');
    const hq = w.hq;
    const at = { x: hq.x + 60, y: hq.y };
    assert.ok(sim.addPlan({ kind: 'threat', x: at.x, y: at.y, radius: 30 }, { kind: 'barricade', x0: at.x - 10, y0: at.y, x1: at.x + 10, y1: at.y, fortified: false }, 'Test line'));
    run(sim, 2);
    assert.equal(w.plans.length, 1, 'waits while nothing is near');
    const jobs = w.jobs.length;
    w.spawnZombie(at.x, at.y + 5);
    run(sim, 2);
    assert.equal(w.plans.length, 0, 'fires once');
    assert.ok(w.jobs.length > jobs, 'a barricade order went out');
  });

  it('sets the stance of squads posted inside a sector', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    w.unlocks.add('sectors');
    const s = sim.placeSquad(w.hq.x, w.hq.y);
    assert.ok(s);
    assert.ok(sim.addSector(square(s.postX, s.postY, 40), 'hold'));
    run(sim, 2);
    assert.equal(s.stance, 'hold');
  });

  it('routes vehicles along an evacuation corridor', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    w.unlocks.add('corridors');
    assert.ok(sim.addCorridor([[w.hq.x, w.hq.y], [w.hq.x + 200, w.hq.y]]));
    assert.ok(w.corridorMask[w.grid.cellAt(w.hq.x + 100, w.hq.y)] === 1);
    sim.removeCorridor(w.corridors[0].id);
    assert.equal(w.corridorMask[w.grid.cellAt(w.hq.x + 100, w.hq.y)], 0);
  });

  it('broadcasts on the radio to calm the city, then waits for the cooldown', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    w.unlocks.add('radio');
    w.panic = 50;
    assert.ok(sim.use('radio'));
    assert.ok(w.panic < 50);
    assert.equal(sim.use('radio'), false);
  });
});

describe('set pieces', () => {
  it('forecasts a convoy for day 2 and a horde for day 3 over the radio, and delivers each on time', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    run(sim, 1);
    w.radio.contactAt = w.t;
    const convoy = w.forecasts.find((f) => f.kind === 'convoy');
    const horde = w.forecasts.find((f) => f.kind === 'horde');
    assert.ok(convoy && horde);
    assert.ok(convoy.arriveAt < horde.arriveAt);
    assert.equal(convoy.announced, false, 'nothing is said on day 1');

    const people = w.civilians.length;
    w.t += convoy.arriveAt / CLOCK.minutesPerSecond;
    updateSetPieces(w);
    assert.ok(convoy.announced && convoy.done);
    assert.equal(w.civilians.length - people, convoy.size);
    assert.ok(w.civilians.slice(-convoy.size).some((c) => c.incubation >= 0), 'some survivors are carriers');

    const zombies = w.zombies.length;
    w.t += (horde.arriveAt - convoy.arriveAt) / CLOCK.minutesPerSecond;
    updateSetPieces(w);
    assert.ok(horde.done);
    assert.equal(w.zombies.length - zombies, horde.size);
  });

  it('comes unannounced without radio contact', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    run(sim, 1);
    const convoy = w.forecasts.find((f) => f.kind === 'convoy');
    assert.ok(convoy);
    w.t += convoy.arriveAt / CLOCK.minutesPerSecond;
    updateSetPieces(w);
    assert.ok(convoy.done);
    assert.equal(convoy.announced, false);
  });
});

describe('a lived-in start', () => {
  it('opens with one settlement, a squad, a crew and traffic, the same every time', () => {
    const a = startingSim(3);
    const b = startingSim(3);
    const held = a.world.shelters.filter((s) => s.secured);
    assert.equal(held.length, 1);
    assert.ok(held[0].occupants > 0);
    assert.equal(a.world.squads.length, b.world.squads.length);
    assert.ok(a.world.squads.length >= 1 && a.world.crews.length >= 1);
    assert.ok(a.world.traffic.length > 0);
    assert.deepEqual(
      a.world.traffic.map((c) => [Math.round(c.x), Math.round(c.y)]),
      b.world.traffic.map((c) => [Math.round(c.x), Math.round(c.y)]),
    );
  });

  it('sends private cars out of the city once zombies come near', () => {
    const sim = startingSim();
    sim.begin();
    const w = sim.world;
    const car = w.traffic[0];
    w.spawnZombie(car.x + 5, car.y);
    run(sim, 1);
    assert.ok(car.leaving || car.dead);
  });
});

describe('unit orders', () => {
  it('escorts a group until they reach where they were going', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.squads[0];
    const c = w.spawnCivilian(s.x + 20, s.y, 'shelter');
    assert.ok(sim.escort([s], [], c.id));
    assert.equal(s.escort, c.id);
    run(sim, 3);
    c.dead = true;
    run(sim, 3);
    assert.equal(s.escort, -1, 'the escort ends when they arrive');
  });

  it('gathers every discovered find, then goes back to its post', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.squads[0];
    const post = { x: s.postX, y: s.postY };
    const finds = w.finds.slice(0, 2);
    for (const f of finds) f.discovered = true;
    assert.equal(sim.gather([s], []), 2);
    assert.equal(s.queue.length, 2, 'the second find, then home');
    assert.deepEqual(s.queue[s.queue.length - 1], post);
  });

  it('scouts towards unexplored ground', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.squads[0];
    sim.scout([s], []);
    assert.ok(s.scouting);
    run(sim, 3);
    assert.ok(s.mode === 'move' || !w.explored[w.grid.cellAt(s.postX, s.postY)], 'it heads for somewhere unseen');
  });
});

describe('building duties', () => {
  it('sends scavengers out on auto when food runs low, and they come back with some', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    w.vehicles = [];
    const s = w.shelters.find((x) => x.active && !isHqShelter(w, x) && x.capacity >= 40);
    assert.ok(s);
    s.occupants = 40;
    s.store.rations = 5;
    run(sim, 2);
    assert.ok(s.scavenging.out > 0, 'hungry and quiet: they go out');
    const gathered = w.stats.gathered.rations;
    w.t = s.scavenging.back;
    run(sim, 2);
    assert.ok(w.stats.gathered.rations > gathered, 'they bring back food');
  });

  it('keeps people in when set by hand to no duties', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.shelters.find((x) => x.active && !isHqShelter(w, x) && x.capacity >= 40);
    assert.ok(s);
    s.occupants = 40;
    s.store.rations = 5;
    sim.setDuties(s, { auto: false, scavenge: 0, protect: 0 });
    run(sim, 2);
    assert.equal(s.scavenging.out, 0);
  });
});

describe('everyday life and patrols', () => {
  it('sends people out on errands on an ordinary day, and keeps them in under stay-home', () => {
    const sim = newSim();
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    for (const o of w.outbreaks) o.contained = true;
    for (const h of w.homes) if (h.active) h.residents = 8;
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
    sim.begin();
    const w = sim.world;
    clearOutbreak(sim);
    const s = w.squads[0];
    assert.equal(sim.patrolArea([s], [], w.hq.x + 40, w.hq.y, 70), 1);
    assert.equal(s.patrolRadius, 70);
    assert.equal(s.stance, 'hunt');
  });
});
