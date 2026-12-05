import { reportOutbreak } from './outbreaks.ts';
import { updateSetPieces } from './setpieces.ts';
import { polygonArea } from '../map/geom.ts';
import { CELL } from '../map/grid.ts';
import type { PoiKind } from '../map/types.ts';
import { isHealthy } from './civilians.ts';
import { dayIndex, elapsedMinutes, updateDarkness } from './clock.ts';
import { CAMPAIGN, CIVILIAN, CLOCK, CURE, RECLAIM, SCORE, SETTLEMENT, TRAFFIC } from './config.ts';
import { chooseLandmarks } from './landmarks.ts';
import { chooseMast } from './radio.ts';
import { createSquad } from './squads.ts';
import { spawnTraffic } from './traffic.ts';
import { createCrew } from './logistics.ts';
import { placeFinds } from './exploration.ts';
import { settleRouteFields } from './fields.ts';
import { UNREACHED } from './flowfield.ts';
import { homeHeadcount, openDoor, openHomes, populateHomes } from './homes.ts';
import { briefingFor, headline } from './narrative.ts';
import { grantPending, grantStarting } from './unlocks.ts';
import { activateShelters, headcount, refreshAccepting, maxHp } from './shelters.ts';
import { computeVision } from './vision.ts';
import { mutate, mutationOrder } from './virus.ts';
import { emptyDayStats, type Home, type World } from './world.ts';

const HQ_SEARCH_M = 450;
const SITE_ATTEMPTS = 120;
const MINUTES_PER_DAY = 24 * 60;
const FIRST_NIGHTFALL_MIN = CLOCK.nightfall - CLOCK.startMinute;
const WIN_BONUS = 1000;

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
  settleRouteFields(w);
  const km2 = (grid.w * grid.h * CELL * CELL) / 1e6;
  const residents = populate(w, homes, CIVILIAN.densityPerKm2 * km2);
  foundSettlement(w);
  w.startPopulation = yourPeople(w);
  w.day = emptyDayStats();
  w.day.population = w.startPopulation;

  placeFinds(w);
  // The crew starts inside the settlement, coming out through its door when there is work.
  for (let i = 0; i < SETTLEMENT.crews; i++) createCrew(w, w.hq.x, w.hq.y);
  for (let i = 0; i < SETTLEMENT.squads; i++) createSquad(w, w.hq.x, w.hq.y);
  spawnTraffic(w, Math.min(TRAFFIC.max, Math.round(TRAFFIC.perKm2 * km2)));
  w.mutationOrder = mutationOrder(w.rng);
  chooseMast(w);
  chooseLandmarks(w);

  const site = firstOutbreakSite(w);
  const at = { x: grid.centreX(site), y: grid.centreY(site) };
  for (let i = 0; i < CAMPAIGN.visibleZombies; i++) {
    const p = w.pointIn(site);
    w.spawnZombie(p.x, p.y);
  }
  seedCarriers(w, at, CAMPAIGN.hiddenCarriers);
  seedDormant(w);
  scatterWanderers(w);
  const place = w.places.describe(at.x, at.y);
  // Nobody reports anything any more: an outbreak is known only once someone sees it.
  reportOutbreak(w, at, false);

  w.briefing = briefingFor(w.hqBuilding?.kind === 'shelter' ? w.shelters[w.hqBuilding.id].name : place, residents, (grid.w * CELL) / 1000);
  updateDarkness(w);
  computeVision(w);
  w.status = 'preparing';
}

/** The building the survivors have held since the city fell: their first settlement. */
function foundSettlement(w: World): void {
  const hq = w.hqBuilding;
  if (hq?.kind !== 'shelter') return;
  const s = w.shelters[hq.id];
  s.secured = true;
  s.discovered = true;
  s.occupants = Math.min(s.capacity, SETTLEMENT.people);
  // A week behind barricaded doors: the first settlement is already fortified.
  s.walls = SETTLEMENT.walls;
  s.guards = SETTLEMENT.guards;
  s.hp = maxHp(w, s);
  refreshAccepting(w, s);
}

/** The fallen city has its dead walking everywhere, alone or in small groups, away from the start. */
function scatterWanderers(w: World): void {
  for (let i = 0; i < CAMPAIGN.wanderers; i++) {
    for (let tries = 0; tries < 20; tries++) {
      const h = w.rng.pick(w.homes);
      if (Math.hypot(h.x - w.hq.x, h.y - w.hq.y) < CAMPAIGN.wandererClearance) continue;
      const cell = w.grid.nearestOpen(h.cell, 8);
      if (cell < 0) continue;
      const p = w.pointIn(cell);
      w.spawnZombie(p.x, p.y);
      break;
    }
  }
}

/** Ends the briefing and lets time run. */
export function beginDay(w: World): void {
  if (w.status !== 'preparing') return;
  w.status = 'running';
  // The first report's location stays in view only for the briefing.
  w.reveals = w.reveals.filter((r) => r.until !== Infinity);
  w.say('stage-started', 'info', 'Day 1: the response is under way');
}

/** Clock-driven events: nightfall (mutation and new nests) and the dawn review. */
export function updateCampaign(w: World): void {
  const minutes = elapsedMinutes(w);
  const nightfalls = minutes < FIRST_NIGHTFALL_MIN ? 0 : 1 + Math.floor((minutes - FIRST_NIGHTFALL_MIN) / MINUTES_PER_DAY);
  if (nightfalls > w.nightfallsSeen) {
    w.nightfallsSeen = nightfalls;
    nightfall(w);
  }
  if (dayIndex(w) > w.stage) dawn(w);
  updateSetPieces(w);
}

function nightfall(w: World): void {
  mutate(w);
  const nests = CAMPAIGN.nestsPerNight + Math.floor(w.stage / CAMPAIGN.nestEveryNights);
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

/** A new day: nothing is handed out, but anything earned and waiting may now arrive. */
function dawn(w: World): void {
  w.stage = dayIndex(w);
  grantPending(w);
  w.say('review', 'info', `Day ${w.stage + 1}. ${settlements(w).length} settlement${settlements(w).length === 1 ? '' : 's'}, ${yourPeople(w)} people.`);
  w.day = emptyDayStats();
  w.day.population = yourPeople(w);
  w.dayStartTick = w.ticks;
}

export function checkOutcome(w: World): void {
  if (w.status !== 'running') return;
  if (w.ticks % 20 !== 0) return;
  if (settlements(w).length === 0) {
    w.status = 'lost';
    w.say('run-lost', 'danger', 'Your last settlement has fallen.');
    return;
  }
  if (!w.endless && reclaimed(w).done) {
    w.status = 'won';
    w.winRoute = 'reclaim';
    headline(w, 'day-secured');
    w.say('run-won', 'good', `The district is yours again. ${yourPeople(w).toLocaleString()} people, ${settlements(w).length} settlements.`);
  }
}

/**
 * Reclaim: enough of the district's public buildings held, enough of the map explored, and no
 * outbreak you know of still running.
 */
export function reclaimed(w: World): { held: number; needed: number; explored: number; outbreaks: number; done: boolean } {
  const buildings = w.shelters.filter((s) => s.active).length;
  const needed = Math.ceil(buildings * RECLAIM.buildingShare);
  const held = claimed(w).length;
  const explored = exploredShare(w);
  const outbreaks = w.outbreaks.filter((o) => o.known && !o.contained).length;
  return { held, needed, explored, outbreaks, done: held >= needed && explored >= RECLAIM.exploredShare && outbreaks === 0 };
}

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

/** Ends the run in victory by releasing a finished cure across the city. */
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

/** The buildings you hold: claimed, open and not overrun. */
/** Buildings you hold, whether or not anyone lives there yet. */
export const claimed = (w: World) => w.shelters.filter((s) => s.active && s.secured && !s.overrun);
/** Claimed buildings with people in them: an empty building is not a settlement. */
export const settlements = (w: World) => claimed(w).filter((s) => headcount(s) > 0);

/** Your people: everyone in your settlements and out with your units. */
export function yourPeople(w: World): number {
  let n = 0;
  for (const s of settlements(w)) n += s.occupants;
  for (const q of w.squads) if (!q.dead) n += SQUAD_SIZE;
  for (const c of w.crews) if (!c.dead) n += CREW_SIZE;
  return n;
}

const SQUAD_SIZE = 4;
const CREW_SIZE = 3;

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
  return yourPeople(w);
}

/** People kept, settlements held and days survived, with a bonus for a win. */
export function score(w: World): number {
  return Math.max(0, Math.round(yourPeople(w) * SCORE.perPerson + settlements(w).length * SCORE.perSettlement + w.stage * SCORE.perDay + (w.winRoute ? WIN_BONUS : 0)));
}

/**
 * Requisitions a building near the centre as home: a police station if there is one,
 * otherwise another public building, otherwise the largest nearby block.
 */
function placeCommandPost(w: World): void {
  const { grid } = w;
  const cx = grid.w * 1.5;
  const cy = grid.h * 1.5;
  const near = (x: number, y: number) => Math.hypot(x - cx, y - cy);
  const reachable = (doors: number[]) => doors.filter((d) => w.exitField.dist[d] !== UNREACHED);
  // A modest building to start from: the bigger prizes (police, hospital) are for later.
  const preference: PoiKind[] = ['community', 'school', 'fire', 'police', 'supermarket', 'hardware', 'pharmacy', 'hospital'];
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
  // Home is ours from the start.
  if (kind === 'shelter') w.shelters[id].secured = true;
  w.hq = { x: w.grid.centreX(door), y: w.grid.centreY(door) };
}

function populate(w: World, homes: Home[], target: number): number {
  const hqHome = w.hqBuilding?.kind === 'home' ? w.hqBuilding.id : -1;
  const connected = homes.filter((h) => h.id !== hqHome && h.doors.some((d) => w.exitField.dist[d] !== UNREACHED));
  // The city has fallen: most homes stand empty, and the survivors left are holed up in a few.
  const hiding = connected.filter(() => w.rng.next() < CIVILIAN.survivorShare);
  const placed = populateHomes(w, hiding, target * CIVILIAN.survivorShare);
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

/** Day 1 begins at a hospital within reach of home, if there is one. */
function firstOutbreakSite(w: World): number {
  const near = (x: number, y: number) => Math.hypot(x - w.hq.x, y - w.hq.y);
  const hospitals = w.shelters.filter((s) => s.kind === 'hospital' && near(s.x, s.y) > 120 && near(s.x, s.y) < 600);
  if (hospitals.length > 0) {
    const door = w.rng.pick(hospitals).doors.find((d) => usableSite(w, d));
    if (door !== undefined) return door;
  }
  for (let attempt = 0; attempt < SITE_ATTEMPTS; attempt++) {
    const h = w.rng.pick(w.homes);
    const d = near(h.x, h.y);
    if (d < 150 || d > 450) continue;
    const cell = w.grid.nearestOpen(h.cell, 15);
    if (usableSite(w, cell)) return cell;
  }
  return w.grid.nearestOpen(w.grid.cellAt(w.hq.x + 200, w.hq.y), 40);
}

/** Somewhere nobody is watching, well away from home. */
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
