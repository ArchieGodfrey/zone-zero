import { pointInPolygon, polygonCentroid } from '../map/geom.ts';
import { forEachCellInPolygon } from '../map/grid.ts';
import type { Pt } from '../map/types.ts';
import { PANIC } from './config.ts';
import { headline } from './narrative.ts';
import { addPanic, relievePanic } from './panic.ts';
import { DIRECTIVES, directiveCode, type Directive, type Intent } from './types.ts';
import type { AreaOrder, Civilian, World } from './world.ts';

export const DIRECTIVE_LABEL: Record<Directive, string> = {
  normal: 'Life as usual',
  stay: 'Stay at home',
  shelter: 'Go to shelter',
  evacuate: 'Evacuate',
};

const DIRECTIVE_PHRASE: Record<Directive, string> = {
  normal: 'carry on as usual',
  stay: 'stay at home',
  shelter: 'go to a shelter',
  evacuate: 'evacuate through the cordon',
};

export function directiveAtCell(w: World, cell: number): Directive {
  const code = cell >= 0 ? w.directiveGrid[cell] : 0;
  return code === 0 ? w.zoneDirective : DIRECTIVES[code - 1];
}

export const directiveAt = (w: World, x: number, y: number) => directiveAtCell(w, w.grid.cellAt(x, y));

export const intentFor = (d: Directive): Intent => (d === 'stay' || d === 'normal' ? 'home' : d);

/** Makes a street civilian act on whatever directive covers where they're authority. */
export function redirect(w: World, c: Civilian): void {
  // On an ordinary day, anyone done with the street (or shaken by a scare) heads home; errands
  // start only from home.
  c.intent = intentFor(directiveAt(w, c.x, c.y));
  if (c.intent !== 'shelter') c.targetShelter = -1;
}

export function setZoneDirective(w: World, d: Directive): void {
  if (!w.canAct || d === w.zoneDirective) return;
  w.zoneDirective = d;
  w.directiveVersion++;
  let homes = 0;
  for (const h of w.homes) if (h.active && !h.breached && w.directiveGrid[h.cell] === 0) homes++;
  for (const c of w.civilians) {
    if (c.dead || c.intent === 'flee' || c.intent === 'idle') continue;
    if (w.directiveGrid[w.grid.cellAt(c.x, c.y)] === 0) redirect(w, c);
  }
  react(w, d, null, homes);
  w.say('directive', 'info', `Zone-wide directive: everyone is to ${DIRECTIVE_PHRASE[d]}.`);
}

export interface AreaResult {
  homes: number;
  residents: number;
  street: number;
}

/**
 * Paints a directive over a ground polygon. `null` clears it back to the zone-wide directive.
 * `targetShelter` sends everyone in the area to one shelter instead of the nearest.
 */
export function setAreaDirective(w: World, polygon: Pt[], d: Directive | null, targetShelter = -1): AreaResult {
  const result: AreaResult = { homes: 0, residents: 0, street: 0 };
  if (!w.canAct || polygon.length < 3) return result;
  const code = directiveCode(d);
  forEachCellInPolygon(w.grid, polygon, (i) => {
    w.directiveGrid[i] = code;
  });
  w.directiveVersion++;

  const effective = d ?? w.zoneDirective;
  const target = effective === 'shelter' ? targetShelter : -1;
  for (const h of w.homes) {
    if (!h.active || h.breached || !pointInPolygon(h.x, h.y, polygon)) continue;
    h.targetShelter = target;
    result.homes++;
    result.residents += h.residents;
  }
  for (const c of w.civilians) {
    if (c.dead || c.intent === 'flee' || !pointInPolygon(c.x, c.y, polygon)) continue;
    c.intent = intentFor(effective);
    c.targetShelter = target;
    result.street++;
  }

  const [cx, cy] = polygonCentroid(polygon);
  // Orders whose middle has been painted over by this one are superseded.
  w.areaOrders = w.areaOrders.filter((o) => !pointInPolygon(o.x, o.y, polygon));
  if (d !== null) w.areaOrders.push({ id: w.newId(), area: polygon, x: cx, y: cy, directive: d, target, t: w.t });
  const place = w.places.describe(cx, cy);
  react(w, effective, place, result.homes);
  const who = `${result.residents + result.street} people`;
  const text =
    target >= 0
      ? `${who} ${place} sent to ${w.shelters[target].name}`
      : d === null
        ? `Area order lifted ${place}; ${who} follow the zone-wide directive`
        : `${who} ${place} told to ${DIRECTIVE_PHRASE[d]}`;
  w.say('directive', 'info', text, { x: cx, y: cy });
  return result;
}

function react(w: World, d: Directive, place: string | null, homes: number): void {
  if (d === 'evacuate') {
    addPanic(w, place === null ? PANIC.evacuateOrder : Math.min(PANIC.evacuateOrder, homes * PANIC.evacuatePerHome), 'evacuation');
    headline(w, 'evacuation', place ?? '');
  } else if (d === 'shelter') {
    addPanic(w, PANIC.shelterOrder, 'shelter-order');
    headline(w, 'shelter-order', place ?? '');
  } else if (w.t - w.lastStayOrderAt > PANIC.stayOrderCooldown) {
    w.lastStayOrderAt = w.t;
    relievePanic(w, PANIC.stayOrderRelief, 'stay-order');
    headline(w, 'stay-home');
  }
}

/** What an area looked like before an order, so the order can be taken back. */
export interface AreaSnapshot {
  cells: number[];
  codes: number[];
  homes: [number, number][];
  orders: AreaOrder[];
}

export function snapshotArea(w: World, polygon: Pt[]): AreaSnapshot {
  const cells: number[] = [];
  const codes: number[] = [];
  forEachCellInPolygon(w.grid, polygon, (i) => {
    cells.push(i);
    codes.push(w.directiveGrid[i]);
  });
  const homes = w.homes.filter((h) => h.active && pointInPolygon(h.x, h.y, polygon)).map((h): [number, number] => [h.id, h.targetShelter]);
  return { cells, codes, homes, orders: w.areaOrders.map((o) => ({ ...o })) };
}

/** Puts an area back as it was. The fear the order caused has already spread and stays. */
export function restoreArea(w: World, snap: AreaSnapshot): void {
  snap.cells.forEach((i, k) => {
    w.directiveGrid[i] = snap.codes[k];
  });
  for (const [id, target] of snap.homes) {
    const h = w.homes[id];
    if (h) h.targetShelter = target;
  }
  w.areaOrders = snap.orders.map((o) => ({ ...o, area: [...o.area] }));
  w.directiveVersion++;
  const touched = new Set(snap.cells);
  for (const c of w.civilians) if (!c.dead && c.intent !== 'flee' && touched.has(w.grid.cellAt(c.x, c.y))) redirect(w, c);
  w.say('directive', 'info', 'Order withdrawn');
}
