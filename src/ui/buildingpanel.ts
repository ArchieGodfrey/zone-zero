import { SHELTER } from '../sim/config.ts';
import { foodLasts, nodeByRef, priorityOf, storeOf, wantOf } from '../sim/supplies.ts';
import { dutyTargets, spareHands } from '../sim/duties.ts';
import type { Sim } from '../sim/sim.ts';
import { RESOURCES, type Resource } from '../sim/types.ts';
import type { Shelter, SupplyRoute } from '../sim/world.ts';
import { esc, resourceIcon } from './dom.ts';

export type BuildingTab = 'overview' | 'people' | 'supplies' | 'upgrades';

const NAME: Record<Resource, string> = { materials: 'Materials', rations: 'Food', ammo: 'Ammo', medicine: 'Medicine', fuel: 'Fuel' };
const PRIORITY = ['Off', 'Normal', 'High'] as const;
const PRIORITY_TIP = [
  "Lorries won't bring this here or take it away",
  'Kept stocked to what the building needs',
  'Kept stocked to twice that, and served first',
] as const;
const KEEP_STEP = 10;

export function tabsHtml(current: BuildingTab, tabs: BuildingTab[]): string {
  const label = { overview: 'Overview', people: 'People', supplies: 'Supplies', upgrades: 'Upgrades' };
  return `<nav class="tabs">${tabs.map((t) => `<button data-tab="${t}" class="${t === current ? 'active' : ''}">${label[t]}</button>`).join('')}</nav>`;
}

/** How long, as a short duration in game time. */
function lasts(seconds: number): string {
  if (!Number.isFinite(seconds)) return '';
  const minutes = seconds * 2;
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes)} min`;
}

/**
 * A building's Supplies tab: what it holds against what it wants, a priority per resource, the
 * routes in and out, and a way to start a new one.
 */
export function suppliesHtml(sim: Sim, ref: string, shelter: Shelter | null): string {
  const w = sim.world;
  const node = nodeByRef(w, ref);
  if (!node) return '<p class="hint">Not yet discovered: send someone to look before supplying it.</p>';
  const rows = RESOURCES.filter((r) => node.store[r] >= 1 || wantOf(w, ref, r) > 0 || priorityOf(w, ref, r) !== 1)
    .map((r) => {
      const have = Math.floor(node.store[r]);
      const want = Math.ceil(wantOf(w, ref, r));
      const share = want > 0 ? Math.min(1, have / want) : 1;
      const tone = share >= 0.75 ? 'good' : share >= 0.25 ? 'warn' : 'danger';
      const p = priorityOf(w, ref, r);
      const prio = PRIORITY.map((name, i) => `<button data-prio="${ref}|${r}|${i}" class="${i === p ? 'active' : ''}" data-tip="${PRIORITY_TIP[i]}">${name}</button>`).join('');
      return `<div class="supply-row">
        <span class="res">${resourceIcon(r)}${NAME[r]}</span>
        <b>${have.toLocaleString()}</b>
        <span class="progress ${want > 0 ? tone : ''}" data-tip="${want > 0 ? `Wants ${want}` : 'Wants none: surplus can be taken elsewhere'}"><i style="width:${Math.round(share * 100)}%"></i></span>
        <span class="segmented small">${prio}</span>
        <button class="link" data-new-route="${ref}|${r}" data-tip="Draw a standing route sending ${NAME[r].toLowerCase()} from here to another building">Send ▸</button>
      </div>`;
    })
    .join('');
  const people = shelter ? shelter.occupants + shelter.incubating.length : 0;
  const food = shelter && people > 0 ? `<p class="lasts ${shelter.hungry ? 'danger' : ''}">${shelter.hungry ? 'Out of food: people are leaving' : `Food for ${people} people lasts ~${lasts(foodLasts(w, shelter))}`}</p>` : '';
  const incoming = w.vehicles.filter((v) => !v.dead && v.kind === 'lorry' && v.job?.to === ref);
  const routes = w.routes.filter((r) => r.from === ref || r.to === ref);
  const routeList = routes.length
    ? `<ul class="route-list">${routes.map((r) => `<li><button class="link" data-route="${r.id}">${resourceIcon(r.resource)} ${r.from === ref ? 'to' : 'from'} ${esc(nodeByRef(w, r.from === ref ? r.to : r.from)?.name ?? 'somewhere gone')}${r.path ? '' : ' · <b class="danger">blocked</b>'}</button></li>`).join('')}</ul>`
    : '<p class="hint">No standing routes. Lorries keep everything topped up on their own; a route makes one run regularly.</p>';
  return `${food}
    <div class="supply-table">${rows || '<p class="hint">Holds nothing yet.</p>'}</div>
    ${incoming.length ? `<p class="hint">${incoming.length} lorr${incoming.length > 1 ? 'ies' : 'y'} on the way</p>` : ''}
    <h3>Routes</h3>${routeList}`;
}

/**
 * A shelter's People tab: who is inside and what they are doing. On auto the building decides:
 * it scavenges when food runs low and the street is quiet, and posts protectors when threatened.
 */
export function peopleHtml(sim: Sim, s: Shelter): string {
  const w = sim.world;
  const hands = spareHands(s);
  const want = dutyTargets(w, s);
  const away = s.scavenging.out;
  const back = away > 0 ? lasts(Math.max(0, s.scavenging.back - w.t)) : '';
  const stepper = (duty: 'scavenge' | 'protect', n: number) =>
    s.duties.auto
      ? `<b>${n}</b>`
      : `<div class="stepper"><button data-duty="${duty}|-1">−</button><b>${n}</b><button data-duty="${duty}|1">+</button></div>`;
  return `<dl>
      <dt>Sheltering</dt><dd>${s.occupants + s.incubating.length} / ${s.capacity}</dd>
      <dt>Able to help</dt><dd>${hands}</dd>
    </dl>
    <div class="choice"><span>Duties</span><div class="segmented"><button data-duty-auto="1" class="${s.duties.auto ? 'active' : ''}" data-tip="The building decides: scavenging when food runs low and the street is quiet, protecting when it's threatened">Auto</button><button data-duty-auto="0" class="${s.duties.auto ? '' : 'active'}" data-tip="You set how many do each">Set by hand</button></div></div>
    <div class="duty"><span data-tip="They search nearby buildings for food and supplies, and bring back word of any finds. Dangerous when zombies are about.">🔍 Scavenging</span>${stepper('scavenge', s.duties.auto ? want.scavenge : s.duties.scavenge)}</div>
    ${away ? `<p class="hint">${away} out now, back in ~${back}.</p>` : ''}
    <div class="duty"><span data-tip="They guard the doors: the building takes less damage, and with ammo every ${4} of them fire like a level of guards.">⛨ Protecting</span>${stepper('protect', s.duties.auto ? want.protect : s.duties.protect)}</div>`;
}

/** A standing route's own panel. */
export function routeHtml(sim: Sim, r: SupplyRoute): string {
  const w = sim.world;
  const from = nodeByRef(w, r.from);
  const to = nodeByRef(w, r.to);
  const lorries = w.vehicles.filter((v) => !v.dead && v.kind === 'lorry');
  const onIt = lorries.filter((v) => v.job?.route === r.id).length;
  const assign = [`<button data-route-lorry="${r.id}|-1" class="${r.lorry < 0 ? 'active' : ''}" data-tip="Whichever lorry is free takes each trip">Any lorry</button>`]
    .concat(lorries.map((v, i) => `<button data-route-lorry="${r.id}|${v.id}" class="${r.lorry === v.id ? 'active' : ''}" data-tip="Keep this lorry on this route alone">Lorry ${i + 1}</button>`))
    .join('');
  const length = r.path ? Math.round(r.path.length * 3) : 0;
  return `<h2>${resourceIcon(r.resource)} ${NAME[r.resource]} route</h2>
    <div class="sub">${esc(from?.name ?? 'Gone')} → ${esc(to?.name ?? 'Gone')}</div>
    ${r.path ? `<p>By road, ${length} m. ${onIt ? `${onIt} lorr${onIt > 1 ? 'ies' : 'y'} on it now.` : 'Waiting for the destination to run low.'}</p>` : '<p class="danger"><b>Blocked:</b> barricades or the river cut every road between them. Open a street, or send it somewhere else.</p>'}
    <div class="choice"><span>Keep ${esc(to?.name ?? 'it')} stocked to</span>
      <div class="stepper"><button data-route-keep="${r.id}|-1">−</button><b>${r.keep}</b><button data-route-keep="${r.id}|1">+</button></div></div>
    ${to ? `<p class="hint">It has ${Math.floor(to.store[r.resource])} now.</p>` : ''}
    <div class="choice"><span>Driven by</span><div class="segmented wrap">${assign}</div></div>
    <div class="actions"><button data-route-delete="${r.id}">Remove route</button></div>`;
}

export const ROUTE_KEEP_STEP = KEEP_STEP;

/** One line for a shelter's header: what it holds most of and whether food is running out. */
export function storeSummary(sim: Sim, s: Shelter): string {
  const store = storeOf(sim.world, s);
  const top = RESOURCES.filter((r) => store[r] >= 1)
    .sort((a, b) => store[b] - store[a])
    .slice(0, 3)
    .map((r) => `<span class="cost">${resourceIcon(r)}${Math.floor(store[r])}</span>`)
    .join('');
  const people = s.occupants + s.incubating.length;
  const low = people > 0 && store.rations < people * SHELTER.rationsPerOccupantPerSec * 120;
  return `${top}${low ? ' <b class="danger">food low</b>' : ''}`;
}
