import { polygonArea } from '../../../map/geom.ts';
import { CELL } from '../../../map/grid.ts';
import type { Feature } from '../../core/feature.ts';
import { distance, followRoute, walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { World } from '../../core/world.ts';
import { confirmedIn, headcount } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { contactFactor } from '../measures/queries.ts';
import { cureMod } from '../cure/queries.ts';
import { driveTo, roadBetween } from '../transport/api.ts';
import type { Vehicle } from '../transport/types.ts';
import { useKit } from './api.ts';
import { TESTING } from './config.ts';
import type { Booth, Carries, Centre, DistrictTesting } from './types.ts';

/**
 * Testing you can watch. Turning it on in a district opens a test centre in a school, community
 * centre or shop (or failing those its largest home) and booths on the roads out. People walk to
 * the centre through the day, known cases, the unwell and those living with a confirmed case most
 * of all: whoever tests positive is isolated. Booths check the cars that cross and cut the
 * spread over that border.
 */
export const testing: Feature = {
  name: 'testing',
  init(w) {
    w.testing = {
      byDistrict: w.city.districts.map((): DistrictTesting => ({ centre: null, booths: [], visitCarry: 0, sickPending: 0, foundPending: 0, reportAt: 0 })),
      visitors: [],
      positivesAt: [],
      tested: 0,
      positives: 0,
      kits: TESTING.kits.start,
      shortBy: 0,
      warnedAt: -Infinity,
    };
  },
  tick(w, dt) {
    const st = w.testing;
    st.kits = Math.min(TESTING.kits.max, st.kits + TESTING.kits.perSecond * dt);
    if (st.shortBy > 0 && w.t - st.warnedAt > TESTING.kitWarnSeconds) {
      w.say('test', 'warn', `Out of test kits: ${st.shortBy} ${st.shortBy === 1 ? 'test' : 'tests'} could not be done. Test in fewer places, or wait for more kits`);
      st.shortBy = 0;
      st.warnedAt = w.t;
    }
    st.positivesAt = st.positivesAt.filter((p) => w.t - p.t < TESTING.markSeconds);
    for (const d of w.city.districts) {
      const t = st.byDistrict[d.id];
      if (!w.measures.byDistrict[d.id].testing) continue;
      if (!t.centre) open(w, d, t);
      sendVisitors(w, d, t, dt);
      report(w, d, t);
    }
    for (const v of st.visitors) {
      if (!w.measures.byDistrict[v.district].testing) {
        v.dead = true;
        continue;
      }
      const before = { x: v.x, y: v.y };
      const there = v.route ? followRoute(v, TESTING.driveSpeed * dt) : walkPath(w.grid, v, (v.driving ? TESTING.driveSpeed : TESTING.speed) * dt);
      if (there) {
        v.dead = true;
        test(w, v.district, w.city.homes[v.home], v.carries);
      } else if (v.x !== before.x || v.y !== before.y) v.heading = Math.atan2(v.y - before.y, v.x - before.x);
    }
    st.visitors = st.visitors.filter((v) => !v.dead);
    for (const car of w.transport.vehicles) if (car.kind === 'car' && !car.checked) checkAtBooth(w, car);
  },
};

function open(w: World, d: District, t: DistrictTesting): void {
  const central = (p: { x: number; y: number }) => distance(p, d) <= TESTING.centreWithinM;
  const shelters = w.city.shelters.filter((s) => s.district === d.id && !s.overrun && central(s));
  const rank = (kind: string) => (TESTING.centreKinds as readonly string[]).indexOf(kind);
  const shelter = shelters.filter((s) => rank(s.kind) >= 0).sort((a, b) => rank(a.kind) - rank(b.kind) || distance(a, d) - distance(b, d))[0];
  let centre: Centre | null = null;
  if (shelter) centre = { kind: 'shelter', id: shelter.id, door: doorOf(w, shelter.doors[0]) };
  else {
    const homes = w.city.homes.filter((h) => h.district === d.id && !h.breached);
    const near = homes.filter(central);
    const home = (near.length ? near : homes).sort((a, b) => polygonArea(b.pts) * b.levels - polygonArea(a.pts) * a.levels)[0];
    if (home) centre = { kind: 'home', id: home.id, door: doorOf(w, home.doors[0]) };
  }
  t.centre = centre;
  t.booths = boothsOut(w, d);
  if (centre) {
    const name = centre.kind === 'shelter' ? w.city.shelters[centre.id].name : 'a large house';
    w.note('test', `A test centre has opened at ${name} in ${d.name}, with ${t.booths.length} booths on the roads out`, centre.door, d.id);
  }
}

const doorOf = (w: World, cell: number) => ({ x: w.grid.centreX(cell), y: w.grid.centreY(cell) });

/** A booth on each road out of the district, where it crosses the border. */
function boothsOut(w: World, d: District): Booth[] {
  const out: Booth[] = [];
  for (const nb of d.neighbours) {
    const route = roadBetween(w, d.id, nb);
    if (!route) continue;
    for (let k = 1; k < route.length; k++) {
      const cell = w.grid.cellAt(route[k].x, route[k].y);
      if (cell < 0 || w.city.districtOf[cell] === d.id) continue;
      const p = route[k - 1];
      out.push({ x: p.x, y: p.y, toward: nb, heading: Math.atan2(route[k].y - p.y, route[k].x - p.x) });
      break;
    }
  }
  return out;
}

/** Day and night, people come to be tested: the unwell and traced contacts most of all. */
function sendVisitors(w: World, d: District, t: DistrictTesting, dt: number): void {
  if (!t.centre) return;
  const m = w.measures.byDistrict[d.id];
  const trust = TESTING.untrustingShare + (1 - TESTING.untrustingShare) * m.trust;
  const day = 1 - w.dark * (1 - TESTING.nightShare);
  const homes = w.transport.homesBy[d.id].map((id) => w.city.homes[id]).filter((h) => !h.breached && headcount(h) > 0);
  const people = homes.reduce((n, h) => n + headcount(h), 0);
  t.visitCarry += ((TESTING.visitsPerThousand * people) / 1000) * cureMod(w, 'visits') * trust * day * contactFactor(w, d) * dt;
  while (t.visitCarry >= 1) {
    t.visitCarry -= 1;
    if (w.testing.visitors.length >= TESTING.maxVisitors) continue;
    const hidden = (h: Home) => h.infected * TESTING.hiddenBias * (confirmedIn(h) > 0 ? TESTING.tracedBias * cureMod(w, 'traced') : 1);
    const unwell = (h: Home) => (h.ill.length - confirmedIn(h)) * TESTING.unwellBias;
    const weight = (h: Home) => h.residents + hidden(h) + unwell(h) + confirmedIn(h) * TESTING.confirmedBias;
    const home = pickWeighted(w, homes, weight);
    if (!home) continue;
    const r = w.rng.next() * weight(home);
    const carries: Carries =
      r < home.residents ? 'healthy' : r < home.residents + hidden(home) ? 'hidden' : r < home.residents + hidden(home) + unwell(home) ? 'unwell' : 'confirmed';
    const from = home.doors[0];
    const to = w.grid.cellAt(t.centre.door.x, t.centre.door.y);
    const path = findPath(w.grid, from, to, false);
    if (!path || path.length === 0) {
      test(w, d.id, home, carries);
      continue;
    }
    const start = { x: w.grid.centreX(from), y: w.grid.centreY(from) };
    const driving = path.length * CELL > TESTING.walkUpToM;
    const route = driving ? driveTo(w, start, t.centre.door) : null;
    w.testing.visitors.push({ id: w.newId(), ...(route ? route[0] : start), dead: false, district: d.id, home: home.id, path, pathAt: 0, heading: 0, carries, driving, route, at: 1 });
  }
}

function pickWeighted<T>(w: World, items: T[], weight: (x: T) => number): T | undefined {
  const total = items.reduce((n, x) => n + weight(x), 0);
  if (total <= 0) return undefined;
  let r = w.rng.next() * total;
  for (const x of items) {
    r -= weight(x);
    if (r < 0) return x;
  }
  return items[items.length - 1];
}

/** A test: a positive is isolated, out of the home and out of the spread, and found; the map marks where they lived. */
function test(w: World, district: number, home: Home, carries: Carries): void {
  if (!useKit(w)) return;
  const t = w.testing.byDistrict[district];
  w.testing.tested++;
  let positive = false;
  if (carries === 'unwell' || carries === 'confirmed') {
    const k = home.ill.findIndex((i) => i.confirmed === (carries === 'confirmed'));
    if (k >= 0) {
      home.ill.splice(k, 1);
      t.sickPending++;
      positive = true;
    }
  } else if (carries === 'hidden' && home.infected > 0) {
    home.infected--;
    t.foundPending++;
    positive = true;
  }
  if (!positive) return;
  w.infection.byDistrict[district].found++;
  w.testing.positives++;
  w.testing.positivesAt.push({ x: home.x, y: home.y, t: w.t });
}

function report(w: World, d: District, t: DistrictTesting): void {
  if (t.sickPending + t.foundPending === 0 || w.t < t.reportAt || !t.centre) return;
  const parts = [t.sickPending ? `${t.sickPending} sick` : '', t.foundPending ? `${t.foundPending} hidden ${t.foundPending === 1 ? 'case' : 'cases'}` : ''].filter(Boolean);
  w.say('test', 'warn', `Testing in ${d.name} confirmed and isolated ${parts.join(' and ')}`, t.centre.door, d.id);
  t.sickPending = 0;
  t.foundPending = 0;
  t.reportAt = w.t + TESTING.reportEverySeconds;
}

/** A car passing a booth is checked: anyone unwell aboard is confirmed and isolated, and a breakout's hidden cases are found. */
function checkAtBooth(w: World, car: Vehicle): void {
  for (const id of [car.from, car.to]) {
    if (id < 0 || !w.measures.byDistrict[id].testing) continue;
    const booth = w.testing.byDistrict[id].booths.find((b) => distance(b, car) <= TESTING.boothCatchM);
    if (!booth) continue;
    car.checked = true;
    if (!useKit(w)) return;
    const t = w.testing.byDistrict[id];
    if (car.sickAboard && !car.confirmed) {
      car.confirmed = true;
      const home = w.transport.homesBy[car.from].map((h) => w.city.homes[h]).find((h) => h.ill.some((i) => !i.confirmed));
      if (home) test(w, id, home, 'unwell');
    }
    if (car.load && car.load.infected + car.load.ill.length > 0) {
      const n = car.load.infected + car.load.ill.length;
      w.infection.byDistrict[id].found += n;
      t.foundPending += n;
      car.load.infected = 0;
      car.load.ill = [];
      car.confirmed = true;
    }
    return;
  }
}
