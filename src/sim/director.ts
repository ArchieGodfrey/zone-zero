import { routeFrom } from './setpieces.ts';
import { createCouncils } from './councils.ts';
import { chargeUpkeep } from './defences.ts';
import { chooseLandmarks } from './landmarks.ts';
import { buildWards, heldWards, payWards, wardPeople } from './wards.ts';
import { reportOutbreak } from './outbreaks.ts';
import { updateSetPieces } from './setpieces.ts';
import { polygonArea } from '../map/geom.ts';
import { CELL } from '../map/grid.ts';
import type { PoiKind } from '../map/types.ts';
import { isHealthy } from './civilians.ts';
import { dayIndex, elapsedMinutes, updateDarkness } from './clock.ts';
import { CAMPAIGN, CIVILIAN, CLOCK, CURE, OBJECTIVE_REWARD, SCORE, AUTHORITY, STARTING_LORRIES, STARTING_UNITS, TRAFFIC, SUPPORT } from './config.ts';
import { board, createVehicle, orderVehicle } from './vehicles.ts';
import { createSquad } from './squads.ts';
import { spawnTraffic } from './traffic.ts';
import { placeFinds } from './exploration.ts';
import { settleRouteFields } from './fields.ts';
import { UNREACHED } from './flowfield.ts';
import { homeHeadcount, openDoor, openHomes, populateHomes } from './homes.ts';
import { briefingFor, headline } from './narrative.ts';
import { OBJECTIVES, type ObjectiveId } from './objectives.ts';
import { grantForRequest, grantPending, grantStarting } from './unlocks.ts';
import { activateShelters, headcount } from './shelters.ts';
import { computeVision } from './vision.ts';
import { BRANCH_IDS, mutate } from './virus.ts';
import { emptyDayStats, type Home, type World } from './world.ts';

const HQ_SEARCH_M = 450;
const SITE_ATTEMPTS = 120;
const MINUTES_PER_DAY = 24 * 60;
const FIRST_NIGHTFALL_MIN = CLOCK.nightfall - CLOCK.startMinute;
const EARLY_WIN_BONUS = 1000;

/** Sets up the whole map, the opening outbreak and the hidden ones to come; pauses on a briefing. */
export function startCampaign(w: World): void {
  grantStarting(w);
  const { grid } = w;
  grid.setZone({ x0: 0, y0: 0, x1: grid.w, y1: grid.h });
  w.zoneVersion++;
  w.exitCells = [];
  for (let i = 0; i < grid.w * grid.h; i++) if (grid.isEdge(i) && !grid.solid(i)) w.exitCells.push(i);
  // Doors are only usable if they connect to the street network, which this map answers.
  w.exitField.compute(w.exitCells);
  placeCommandPost(w);
  activateShelters(w);
  const homes = openHomes(w, () => true);
  buildWards(w);
  // The run opens at dusk.
  w.t = (CLOCK.openMinute - CLOCK.startMinute) / CLOCK.minutesPerSecond;
  w.phase = 'night';
  w.authority = AUTHORITY.start;
  chooseLandmarks(w);
  settleRouteFields(w);
  const km2 = (grid.w * grid.h * CELL * CELL) / 1e6;
  const residents = populate(w, homes, CIVILIAN.densityPerKm2 * km2);
  w.startPopulation = safeInZone(w);
  w.peakPeople = heldWards(w).reduce((n, ward) => n + wardPeople(w, ward), 0);
  w.day = emptyDayStats();
  w.day.population = w.startPopulation;

  placeFinds(w);
  // The crews start inside the command post, coming out through its door when there is work.
  for (let i = 0; i < STARTING_LORRIES; i++) createVehicle(w, 'lorry', { x: w.hq.x + 4 + i * 3, y: w.hq.y + 4 });
  spawnTraffic(w, Math.min(TRAFFIC.max, Math.round(TRAFFIC.perKm2 * km2)));
  w.virus = { points: 0, favourite: w.rng.pick(BRANCH_IDS) };
  createCouncils(w);

  const site = firstOutbreakSite(w);
  const at = { x: grid.centreX(site), y: grid.centreY(site) };
  // The first outbreak doesn't stay put: it heads for the command post, breaking in along the way.
  const route = routeFrom(w, site);
  for (let i = 0; i < CAMPAIGN.visibleZombies; i++) {
    const p = w.pointIn(site);
    const z = w.spawnZombie(p.x, p.y);
    if (route.length > 1) {
      z.march = route;
      z.marchAt = 0;
    }
  }
  seedCarriers(w, at, CAMPAIGN.hiddenCarriers);
  seedDormant(w);
  const place = w.places.describe(at.x, at.y);
  reportOutbreak(w, at, true);
  deployStartingUnits(w);
  w.reveals.push({ ...at, radius: 50, until: Infinity });
  w.say('outbreak', 'danger', `Outbreak reported ${place}`, at);

  w.objective = w.rng.pick(Object.keys(OBJECTIVES) as ObjectiveId[]);
  w.briefing = briefingFor([place], residents, w.shelters.filter((s) => s.active).length, grid.w * CELL / 1000);
  updateDarkness(w);
  computeVision(w);
  w.status = 'preparing';
}

/**
 * The police and civil defence already on duty: patrol cars, one heading for the reported attack
 * and one circling the command post, and a van with a squad aboard parked at the command post.
 */
function deployStartingUnits(w: World): void {
  for (let i = 0; i < STARTING_UNITS.patrolCars; i++) {
    const car = createVehicle(w, 'car', w.hq);
    orderVehicle(w, car, w.hq.x, w.hq.y);
  }
  for (let i = 0; i < STARTING_UNITS.squadVans; i++) {
    const van = createVehicle(w, 'van', { x: w.hq.x - 4, y: w.hq.y + 4 });
    board(w, van, createSquad(w, van.x, van.y));
  }
}

/** The day is over when the player says so: the clock jumps to dusk and the night begins. */
export function surviveNight(w: World): boolean {
  if (w.status !== 'running' || w.phase !== 'day') return false;
  const dusk = w.stage * MINUTES_PER_DAY + (CLOCK.nightfallMinute - CLOCK.startMinute);
  w.t = Math.max(w.t, dusk / CLOCK.minutesPerSecond);
  w.phase = 'night';
  w.say('stage-started', 'info', `Dusk, day ${w.stage + 1}. Survive the night.`);
  return true;
}

/** Ends the briefing and lets time run. */
export function beginDay(w: World): void {
  if (w.status !== 'preparing') return;
  w.status = 'running';
  w.phase = 'night';
  // The first report's location stays in view only for the briefing.
  w.reveals = w.reveals.filter((r) => r.until !== Infinity);
  w.say('stage-started', 'info', 'Night falls on day 1. Get through it.');
}

/** Clock-driven events: nightfall (mutation and new nests) and the dawn review. */
export function updateCampaign(w: World): void {
  const minutes = elapsedMinutes(w);
  const nightfalls = minutes < FIRST_NIGHTFALL_MIN ? 0 : 1 + Math.floor((minutes - FIRST_NIGHTFALL_MIN) / MINUTES_PER_DAY);
  if (nightfalls > w.nightfallsSeen) {
    w.nightfallsSeen = nightfalls;
    nightfall(w);
  }
  if (dayIndex(w) > w.stage) review(w);
  updateSetPieces(w);
}

function nightfall(w: World): void {
  const s = w.stats;
  w.nightMark = { kills: s.kills, turned: s.turned, homesBreached: s.homesBreached, sheltersOverrun: s.sheltersOverrun };
  mutate(w);
  const nests = CAMPAIGN.nestsPerNight + Math.floor(w.stage / CAMPAIGN.nestEveryNights) + (w.mutations.includes('nests') ? 1 : 0);
  const places: string[] = [];
  for (let i = 0; i < nests; i++) {
    const cell = nestSite(w);
    if (cell < 0) continue;
    for (let k = 0; k < CAMPAIGN.nestZombies + CAMPAIGN.nestGrowth * w.stage; k++) {
      const p = w.pointIn(cell);
      w.spawnZombie(p.x, p.y);
    }
    seedCarriers(w, { x: w.grid.centreX(cell), y: w.grid.centreY(cell) }, CAMPAIGN.nestCarriers + w.stage);
    reportOutbreak(w, { x: w.grid.centreX(cell), y: w.grid.centreY(cell) }, false);
    places.push(compass(w, w.grid.centreX(cell), w.grid.centreY(cell)));
  }
  w.say('nightfall', 'warn', `Night falls. Unconfirmed reports of attacks ${[...new Set(places)].join(' and ')}.`);
  headline(w, 'nightfall');
}

function review(w: World): void {
  w.stage = dayIndex(w);
  grantPending(w);
  const safeShare = safeInZone(w) / Math.max(1, w.startPopulation);
  const objective = w.objective ? OBJECTIVES[w.objective] : null;
  const met = objective !== null && !objective.failed(w);
  const review = reviewAuthority(w);
  const gained = Math.round(review.safe + review.panic + (met ? AUTHORITY.reviewObjective : 0));
  w.gainAuthority(Math.round(review.safe + review.panic), 'review');
  if (met) w.gainAuthority(AUTHORITY.reviewObjective, 'objectives');
  if (met && objective) {
    w.objectivesMet++;
    w.gain(OBJECTIVE_REWARD);
    grantForRequest(w);
  }
  w.gain(CAMPAIGN.dawnBonus);
  w.say('review', 'info', nightReport(w));
  const upkeep = chargeUpkeep(w);
  if (upkeep.paid > 0 || upkeep.idle > 0) w.say('review', upkeep.idle ? 'warn' : 'info', `Upkeep: ${upkeep.paid} supplies${upkeep.idle ? `; ${upkeep.idle} defence${upkeep.idle === 1 ? '' : 's'} left unpaid and standing idle` : ''}`);
  const posts = w.structures.filter((s) => !s.dead && !s.idle && s.kind === 'requisition').length;
  if (posts > 0) w.gain({ supplies: posts * SUPPORT.requisition.suppliesAtDawn });
  const paid = payWards(w);
  w.say('review', 'good', `${heldWards(w).length} ward${heldWards(w).length === 1 ? '' : 's'} paid ${paid.supplies} supplies and ${paid.authority} authority`);
  w.say(
    'review',
    'good',
    `Dawn review, day ${w.stage + 1}: ${Math.round(safeShare * 100)}% of the city is safe; authority ${gained >= 0 ? '+' : ''}${gained}.${objective ? ` Request "${objective.title}" ${met ? 'achieved' : 'missed'}.` : ''}`,
  );

  w.day = emptyDayStats();
  w.day.population = safeInZone(w);
  w.dayStartTick = w.ticks;
  w.startLedgerDay();
  w.objective = w.rng.pick(Object.keys(OBJECTIVES) as ObjectiveId[]);
  // Dawn: time stops for the day. The player plans, then sends the city into the next night.
  if (w.status === 'running') w.phase = 'day';
}

/** What the night cost and what it took: the first line of every dawn. */
function nightReport(w: World): string {
  const s = w.stats;
  const m = w.nightMark;
  const lost = s.turned - m.turned;
  const homes = s.homesBreached - m.homesBreached;
  const shelters = s.sheltersOverrun - m.sheltersOverrun;
  const parts = [`${s.kills - m.kills} zombies put down`, `${lost} ${lost === 1 ? 'person' : 'people'} lost to the infection`];
  if (homes > 0) parts.push(`${homes} home${homes === 1 ? '' : 's'} broken into`);
  if (shelters > 0) parts.push(`${shelters} shelter${shelters === 1 ? '' : 's'} overrun`);
  return `The night is over: ${parts.join(', ')}.`;
}

/** What the next dawn review would award for the city's state right now, before the request. */
export function reviewAuthority(w: World): { safe: number; panic: number; safeShare: number } {
  const safeShare = safeInZone(w) / Math.max(1, w.startPopulation);
  return {
    safeShare,
    safe: safeShare * AUTHORITY.reviewSafeShare,
    panic: -w.day.peakPanic / AUTHORITY.reviewPanicPer,
  };
}

export function checkOutcome(w: World): void {
  if (w.status !== 'running') return;
  if (w.ticks % 20 !== 0) return;
  const hq = w.hqBuilding?.kind === 'shelter' ? w.shelters[w.hqBuilding.id] : undefined;
  if ((hq && hq.overrun) || (w.wards.length > 0 && heldWards(w).length === 0)) {
    w.status = 'lost';
    w.say('run-lost', 'danger', 'The command post has fallen. The city is lost.');
    return;
  }
  // Only the people in districts you hold are yours to lose: the fog's losses are the city's.
  const yours = heldWards(w).reduce((n, ward) => n + wardPeople(w, ward), 0);
  w.peakPeople = Math.max(w.peakPeople, yours);
  if (yours < w.peakPeople * CAMPAIGN.fallenBelowShare) {
    w.status = 'lost';
    w.say('run-lost', 'danger', 'Too few of your people are left. The response has failed.');
    return;
  }
  if (!w.endless && cityReclaimed(w)) {
    w.status = 'won';
    w.winRoute = 'eradicate';
    w.eradicated = true;
    headline(w, 'day-secured');
    w.say('run-won', 'good', `Every district is yours and every outbreak is out. ${saved(w).toLocaleString()} people saved.`);
  }
}

/** The expansion win: every district held, and no outbreak still running anywhere. */
export function cityReclaimed(w: World): boolean {
  return w.wards.length > 0 && heldWards(w).length === w.wards.length && w.outbreaks.every((o) => o.contained);
}

/** Ends the run in victory by releasing a finished cure across the city. */
const exploredCache = new WeakMap<World, { tick: number; share: number }>();
const EXPLORED_EVERY_TICKS = 20;

/** The share of open ground ever seen; a full scan, so it is recounted at most once a sim second. */
export function exploredShare(w: World): number {
  const cached = exploredCache.get(w);
  if (cached && w.ticks - cached.tick < EXPLORED_EVERY_TICKS) return cached.share;
  let open = 0;
  let seen = 0;
  for (let i = 0; i < w.explored.length; i++) {
    if (w.grid.solid(i)) continue;
    open++;
    if (w.explored[i]) seen++;
  }
  const share = open ? seen / open : 0;
  exploredCache.set(w, { tick: w.ticks, share });
  return share;
}

export function releaseCure(w: World): boolean {
  if (w.status !== 'running' || w.endless || w.vaccineResearch < 1) return false;
  if (!w.spend(CURE.releaseCost, 'releasing the cure')) return false;
  for (const c of w.civilians) if (!c.dead) c.immune = true;
  w.status = 'won';
  w.winRoute = 'cure';
  w.say('run-won', 'good', `The cure has been released. ${saved(w).toLocaleString()} people saved.`);
  return true;
}

/** Plays on after a win: the city keeps going, with only the losing conditions left. */
export function goEndless(w: World): boolean {
  if (w.status !== 'won' || w.endless) return false;
  w.endless = true;
  w.status = 'running';
  w.say('stage-started', 'info', 'Endless: the response carries on. How long can you hold?');
  return true;
}

/** Everyone carrying the infection without showing it, wherever they are. The player sees only an estimate. */
export function hiddenCarriers(w: World): number {
  let n = 0;
  for (const c of w.civilians) if (!c.dead && c.incubation >= 0) n++;
  for (const h of w.homes) n += h.incubating.length;
  for (const s of w.shelters) n += s.incubating.length;
  for (const v of w.vehicles) n += v.carriers.length;
  return n;
}

export function isEradicated(w: World): boolean {
  return (
    w.zombies.length === 0 &&
    w.civilians.every(isHealthy) &&
    w.shelters.every((s) => s.incubating.length === 0) &&
    w.homes.every((h) => h.incubating.length === 0)
  );
}

/** People who are neither infected nor already gone, plus everyone safely evacuated. */
export function safeInZone(w: World): number {
  let n = 0;
  for (const c of w.civilians) if (isHealthy(c)) n++;
  for (const h of w.homes) if (h.active && !h.breached) n += h.residents;
  for (const s of w.shelters) if (s.active && !s.overrun) n += s.occupants;
  return n + w.stats.evacuated;
}

export function sheltered(w: World): number {
  return w.shelters.reduce((n, s) => n + (s.active && !s.overrun ? headcount(s) : 0), 0);
}

export function atHome(w: World): number {
  return w.homes.reduce((n, h) => n + (h.active && !h.breached ? homeHeadcount(h) : 0), 0);
}

export function saved(w: World): number {
  return safeInZone(w);
}

export function score(w: World): number {
  const days = w.stage;
  return Math.max(
    0,
    Math.round(
      saved(w) +
        days * SCORE.perDay +
        w.objectivesMet * SCORE.perObjective -
        w.stats.breaches * SCORE.perBreach +
        w.authority +
        (w.winRoute === 'eradicate' || w.winRoute === 'cure' ? EARLY_WIN_BONUS : 0),
    ),
  );
}

/**
 * Requisitions a building near the centre as the command post: a police station if there is one,
 * otherwise another public building, otherwise the largest nearby block.
 */
function placeCommandPost(w: World): void {
  const { grid } = w;
  const cx = grid.w * 1.5;
  const cy = grid.h * 1.5;
  const near = (x: number, y: number) => Math.hypot(x - cx, y - cy);
  const reachable = (doors: number[]) => doors.filter((d) => w.exitField.dist[d] !== UNREACHED);
  const preference: PoiKind[] = ['police', 'fire', 'community', 'school', 'hospital'];
  for (const kind of preference) {
    const s = w.shelters
      .filter((x) => x.kind === kind && near(x.x, x.y) < HQ_SEARCH_M && reachable(x.doors).length > 0)
      .sort((a, b) => near(a.x, a.y) - near(b.x, b.y))[0];
    if (s) return setHq(w, 'shelter', s.id, s, reachable(s.doors));
  }
  const home = w.homes
    .filter((h) => near(h.x, h.y) < HQ_SEARCH_M && reachable(h.doors).length > 0)
    .sort((a, b) => polygonArea(b.pts) * b.levels - polygonArea(a.pts) * a.levels)[0];
  if (home) return setHq(w, 'home', home.id, home, reachable(home.doors));
  const cell = grid.nearestOpen(grid.cellAt(cx, cy), 80);
  w.hq = { x: grid.centreX(cell), y: grid.centreY(cell) };
}

function setHq(w: World, kind: 'shelter' | 'home', id: number, at: { x: number; y: number }, doors: number[]): void {
  const door = doors.reduce((a, b) =>
    Math.hypot(w.grid.centreX(a) - at.x, w.grid.centreY(a) - at.y) <= Math.hypot(w.grid.centreX(b) - at.x, w.grid.centreY(b) - at.y) ? a : b,
  );
  w.hqBuilding = { kind, id };
  // The command post is ours from the start.
  if (kind === 'shelter') w.shelters[id].secured = true;
  w.hq = { x: w.grid.centreX(door), y: w.grid.centreY(door) };
}

function populate(w: World, homes: Home[], target: number): number {
  const hqHome = w.hqBuilding?.kind === 'home' ? w.hqBuilding.id : -1;
  const connected = homes.filter((h) => h.id !== hqHome && h.doors.some((d) => w.exitField.dist[d] !== UNREACHED));
  const placed = populateHomes(w, connected, target);
  // Some people are out and about when the day starts.
  let onStreet = Math.min(CIVILIAN.maxStreetOnSpawn, Math.round(placed * CIVILIAN.streetShare));
  for (let tries = 0; onStreet > 0 && tries < onStreet * 4 && connected.length > 0; tries++) {
    const h = w.rng.pick(connected);
    if (h.residents <= 0) continue;
    const door = openDoor(w, h.doors);
    if (door < 0) continue;
    h.residents--;
    const p = w.pointIn(door);
    w.spawnCivilian(p.x, p.y, 'idle');
    onStreet--;
  }
  return placed;
}

/** Infects residents of homes near a site; nobody knows who they are until they turn. */
function seedCarriers(w: World, at: { x: number; y: number }, n: number): void {
  const nearby = w.homes.filter((h) => h.active && h.residents > 0 && Math.hypot(h.x - at.x, h.y - at.y) <= CAMPAIGN.carrierRadius);
  for (let i = 0; i < n && nearby.length > 0; i++) {
    const h = w.rng.pick(nearby);
    if (h.residents <= 0 || h.immune) continue;
    h.residents--;
    h.incubating.push(w.rng.range(...CAMPAIGN.carrierIncubation));
  }
}

const usableSite = (w: World, cell: number) => {
  if (cell < 0 || w.exitField.dist[cell] === UNREACHED) return false;
  const x = cell % w.grid.w;
  const y = Math.floor(cell / w.grid.w);
  return Math.min(x, w.grid.w - 1 - x, y, w.grid.h - 1 - y) * CELL >= CAMPAIGN.minSiteEdgeMetres;
};

/** Carriers scattered across the whole city, unaware, who will turn at any time through the week. */
function seedDormant(w: World): void {
  // Not right by the cordon: a carrier turning there would be a breach before anyone could act.
  const homes = w.homes.filter((h) => h.active && h.residents > 1 && usableSite(w, h.cell));
  const n = Math.round(w.startPopulation * CAMPAIGN.dormantShare);
  for (let i = 0; i < n && homes.length > 0; i++) {
    const h = w.rng.pick(homes);
    if (h.residents <= 1) continue;
    h.residents--;
    h.incubating.push(w.rng.range(...CAMPAIGN.dormantIncubation));
  }
}

/** Day 1 begins at a hospital within reach of the command post, if there is one. */
function firstOutbreakSite(w: World): number {
  const near = (x: number, y: number) => Math.hypot(x - w.hq.x, y - w.hq.y);
  for (let attempt = 0; attempt < SITE_ATTEMPTS; attempt++) {
    const h = w.rng.pick(w.homes);
    const d = near(h.x, h.y);
    if (d < 150 || d > 450) continue;
    const cell = w.grid.nearestOpen(h.cell, 15);
    if (usableSite(w, cell)) return cell;
  }
  return w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 200, w.hq.y), 40);
}

/** Somewhere nobody is watching, well away from the command post. */
function nestSite(w: World): number {
  for (let attempt = 0; attempt < SITE_ATTEMPTS; attempt++) {
    const h = w.rng.pick(w.homes);
    if (Math.hypot(h.x - w.hq.x, h.y - w.hq.y) < CAMPAIGN.minNestDistanceFromHq) continue;
    const cell = w.grid.nearestOpen(h.cell, 15);
    if (usableSite(w, cell) && w.visible[cell] === 0) return cell;
  }
  return -1;
}

function compass(w: World, x: number, y: number): string {
  const dx = x - w.map.size / 2;
  const dy = y - w.map.size / 2;
  if (Math.hypot(dx, dy) < w.map.size * 0.15) return 'near the centre';
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return `in the ${names[(sector + 8) % 8]}`;
}
