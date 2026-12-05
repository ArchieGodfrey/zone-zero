import { settlePeople } from './people.ts';
import { scheduleOutbreak } from './setpieces.ts';
import { createCouncils } from './councils.ts';
import { chargeUpkeep } from './defences.ts';
import { chooseLandmarks } from './landmarks.ts';
import { buildWards, heldWards, payWards, wardPeople } from './wards.ts';
import { updateSetPieces } from './setpieces.ts';
import { polygonArea } from '../map/geom.ts';
import { CELL } from '../map/grid.ts';
import type { PoiKind } from '../map/types.ts';
import { isHealthy } from './civilians.ts';
import { dayIndex, elapsedMinutes, updateDarkness } from './clock.ts';
import { CAMPAIGN, CIVILIAN, CLOCK, CURE, OBJECTIVE_REWARD, SCORE, AUTHORITY, SUPPORT } from './config.ts';
import { placeFinds } from './exploration.ts';
import { settleRouteFields } from './fields.ts';
import { UNREACHED } from './flowfield.ts';
import { homeHeadcount, openHomes, populateHomes } from './homes.ts';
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
  w.virus = { points: 0, favourite: w.rng.pick(BRANCH_IDS) };
  createCouncils(w);

  const site = firstOutbreakSite(w);
  const at = { x: grid.centreX(site), y: grid.centreY(site) };
  // The first outbreak waits in its building through the first day, then sets off for the command
  // post the moment night falls: its route is marked, so people can be moved out of its way.
  scheduleOutbreak(w, site, CAMPAIGN.visibleZombies, elapsedMinutes(w));
  const place = w.places.describe(at.x, at.y);
  w.say('outbreak', 'danger', `Outbreak reported ${place}. Its infected will head for the command post: the red line is their route.`, at);

  w.objective = w.rng.pick(Object.keys(OBJECTIVES) as ObjectiveId[]);
  w.briefing = briefingFor([place], residents, w.shelters.filter((s) => s.active).length, grid.w * CELL / 1000);
  updateDarkness(w);
  computeVision(w);
  w.status = 'preparing';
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
  // The run opens on a stopped day: plan around the red route, then send the city into the night.
  w.phase = 'day';
  settlePeople(w);
  w.reveals = w.reveals.filter((r) => r.until !== Infinity);
  w.say('stage-started', 'info', 'Day 1. Time is stopped: get people off the red route, then survive the night.');
}

/** Clock-driven events: nightfall (mutation and new nests) and the dawn review. */
export function updateCampaign(w: World): void {
  const minutes = elapsedMinutes(w);
  const nightfalls = minutes < FIRST_NIGHTFALL_MIN ? 0 : 1 + Math.floor((minutes - FIRST_NIGHTFALL_MIN) / MINUTES_PER_DAY);
  if (nightfalls > w.nightfallsSeen) {
    w.nightfallsSeen = nightfalls;
    nightfall(w);
  }
  updateSetPieces(w);
  if (w.phase === 'night' && nightCleared(w)) w.t = Math.max(w.t, ((w.stage + 1) * MINUTES_PER_DAY) / CLOCK.minutesPerSecond);
  if (dayIndex(w) > w.stage) review(w);
}

/** The night is over once a wave has come, the rest have set off, and every one of the dead is down. */
function nightCleared(w: World): boolean {
  if (w.wavesTonight === 0) return false;
  const dawn = (w.stage + 1) * MINUTES_PER_DAY;
  if (w.forecasts.some((f) => f.kind === 'horde' && !f.done && f.arriveAt < dawn)) return false;
  // Only the dead still walking a route hold up the dawn; a straggler with nowhere to go does not.
  return !w.zombies.some((z) => !z.dead && z.march);
}

function nightfall(w: World): void {
  const s = w.stats;
  w.nightMark = { kills: s.kills, turned: s.turned, homesBreached: s.homesBreached, sheltersOverrun: s.sheltersOverrun };
  mutate(w);
  w.say('nightfall', 'warn', 'Night falls.');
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

  w.wavesTonight = 0;
  w.day = emptyDayStats();
  w.day.population = safeInZone(w);
  w.dayStartTick = w.ticks;
  w.startLedgerDay();
  w.objective = w.rng.pick(Object.keys(OBJECTIVES) as ObjectiveId[]);
  // Dawn: time stops for the day. The player plans, then sends the city into the next night.
  if (w.status === 'running') {
    w.phase = 'day';
    settlePeople(w);
  }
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
  if ((hq && hq.overrun) || w.hqLives <= 0 || (w.wards.length > 0 && heldWards(w).length === 0)) {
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

/** The expansion win: every district held, and none of the infected left anywhere. */
export function cityReclaimed(w: World): boolean {
  return w.wards.length > 0 && heldWards(w).length === w.wards.length && w.zombies.every((z) => z.dead) && w.forecasts.every((f) => f.done || !f.outbreak);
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
  return placed;
}

const usableSite = (w: World, cell: number) => {
  if (cell < 0 || w.exitField.dist[cell] === UNREACHED) return false;
  const x = cell % w.grid.w;
  const y = Math.floor(cell / w.grid.w);
  return Math.min(x, w.grid.w - 1 - x, y, w.grid.h - 1 - y) * CELL >= CAMPAIGN.minSiteEdgeMetres;
};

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

