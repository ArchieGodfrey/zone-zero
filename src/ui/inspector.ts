import type { Selection } from '../render/renderer.ts';
import { HOME, SQUAD, VEHICLES } from '../sim/config.ts';
import { DIRECTIVE_LABEL, directiveAtCell } from '../sim/directives.ts';
import { homeHeadcount } from '../sim/homes.ts';
import { headcount, KIND_TRAITS, maxHp, productionPerSecond, upgradeOptions, type UpgradeId } from '../sim/shelters.ts';
import type { Sim } from '../sim/sim.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { Behaviour, Home, Shelter, Squad, SquadMode, Vehicle, VehicleState } from '../sim/world.ts';
import { squadMaxHp } from '../sim/squads.ts';
import type { Directive } from '../sim/types.ts';
import { costHtml, esc, resourceIcon } from './dom.ts';
import { circle, directiveButtons } from './orders.ts';

const REFRESH_MS = 150;
const NEIGHBOURHOOD_M = 60;

const MODE_TEXT: Record<SquadMode, string> = {
  hold: 'Holding position',
  hunt: 'Hunting nearby zombies',
  move: 'Moving to a new post',
  return: 'Returning to post',
  supply: 'On a supply run',
};

const VEHICLE_STATE: Record<VehicleState, string> = {
  idle: 'Parked, waiting for orders',
  driving: 'Driving',
  patrolling: 'Patrolling the streets around its post',
  loading: 'Collecting residents',
  evacuating: 'Driving evacuees out',
};

/** A labelled pair of mutually exclusive options for a standing order. */
function choice(label: string, key: string, current: string, options: [string, string, string][]): string {
  return `<div class="choice"><span>${label}</span><div class="segmented">${options
    .map(([value, name, tip]) => `<button data-behaviour="${key}:${value}" class="${value === current ? 'active' : ''}" data-tip="${esc(tip)}">${name}</button>`)
    .join('')}</div></div>`;
}

/** The right panel: details and actions for one shelter, home or squad. */
export class Inspector {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private html = '';
  private refreshedAt = 0;
  private current: Selection = null;
  /** Home orders also cover the neighbours around it. */
  private neighbours = false;

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    // pointerdown rather than click: the panel re-renders often and could swap a button mid-click.
    root.addEventListener('pointerdown', (e) => this.onAction(e));
  }

  update(selection: Selection): void {
    const now = performance.now();
    if (selection === this.current && now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    this.current = selection;
    const single = selection?.kind === 'group' && !selection.area && selection.squads.length + selection.vehicles.length === 1;
    const squad = single ? selection.squads[0] : undefined;
    const vehicle = single ? selection.vehicles[0] : undefined;
    const html =
      selection?.kind === 'shelter'
        ? this.shelterHtml(selection.shelter)
        : selection?.kind === 'home'
          ? this.homeHtml(selection.home)
          : squad && !squad.dead
            ? this.squadHtml(squad)
            : vehicle && !vehicle.dead
              ? this.vehicleHtml(vehicle)
              : '';
    this.root.hidden = html === '';
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
    }
  }

  private shelterHtml(s: Shelter): string {
    const w = this.sim.world;
    const traits = KIND_TRAITS[s.kind];
    const max = maxHp(w, s);
    const hpPct = Math.max(0, Math.round((s.hp / max) * 100));
    const output = productionPerSecond(w, s);
    const buttons = upgradeOptions(w, s)
      .map((o) => {
        const ok = o.cost !== null && w.canAfford(o.cost) && w.canAct;
        return `<button data-upgrade="${o.id}" ${ok ? '' : 'disabled'} data-tip="${esc(o.detail)}">
          <span>${esc(o.label)}</span><span>${o.cost ? costHtml(o.cost) : ''}</span>
          <em>${esc(o.detail)}</em></button>`;
      })
      .join('');
    return `
      <h2>${esc(s.name)}</h2>
      <div class="sub">${traits.label}${s.overrun ? ' · <b class="danger">OVERRUN</b>' : ''}</div>
      <p class="capability">${esc(traits.capability)}</p>
      <div class="bar"><i style="width:${hpPct}%"></i></div>
      <dl>
        <dt>HP</dt><dd>${Math.ceil(s.hp)} / ${Math.round(max)}</dd>
        <dt>Sheltering</dt><dd>${headcount(s)} / ${s.capacity}</dd>
        ${output ? `<dt>Produces</dt><dd>${resourceIcon(output.resource)} ${(output.perSec * 60).toFixed(0)}/min</dd>` : ''}
        ${output ? `<dt>Waiting for collection</dt><dd>${Math.floor(s.stock)}</dd>` : ''}
        <dt>Walls · guards</dt><dd>Lv ${s.walls} · Lv ${s.guards}</dd>
        <dt>Door policy</dt><dd>${s.treatment ? 'Treating the infected' : s.screening ? 'Screening' : 'Open to all'}</dd>
      </dl>

      <div class="actions">${buttons}</div>`;
  }

  private homeHtml(h: Home): string {
    const w = this.sim.world;
    const directive = directiveAtCell(w, h.cell);
    const state = !h.active ? 'Outside the cordon' : h.breached ? 'Broken into' : homeHeadcount(h) === 0 ? 'Empty' : 'Occupied';
    const orders =
      h.active && !h.breached
        ? `<h3>Tell ${this.neighbours ? `everyone within ${NEIGHBOURHOOD_M} m` : 'this household'} to…</h3>
        ${directiveButtons(directive, 'data-home', false)}
        <label class="toggle"><input type="checkbox" data-neighbours${this.neighbours ? ' checked' : ''}><span>Include neighbours within ${NEIGHBOURHOOD_M} m</span></label>`
        : '';
    return `
      <h2>Home</h2>
      <div class="sub">${state} · ${h.levels} floor${h.levels > 1 ? 's' : ''} · ${DIRECTIVE_LABEL[directive]}</div>
      <dl>
        <dt>Residents</dt><dd>${homeHeadcount(h)}</dd>
        <dt>Doors</dt><dd>${h.breached ? 'Broken' : `${Math.ceil(h.hp)} / ${h.maxHp} HP`}</dd>
      </dl>
      ${orders}
      <p class="hint">Zombies notice occupied homes within about 150 m. A break-in releases up to ${HOME.maxBreachZombies}.</p>`;
  }

  private squadHtml(s: Squad): string {
    const w = this.sim.world;
    const mission = s.mission.kind === 'supply' ? w.shelters[s.mission.shelterId] : null;
    return `
      <h2>Squad</h2>
      <div class="sub">${MODE_TEXT[s.mode]}${mission ? ` from ${esc(mission.name)}` : ''}</div>
      <dl>
        <dt>HP</dt><dd>${Math.floor(s.hp)} / ${squadMaxHp(s)}</dd>
        <dt>Magazine</dt><dd>${Math.floor(s.magazine)} / ${SQUAD.magazine}</dd>
        <dt>Patrol radius</dt><dd>${SQUAD.leash} m</dd>
      </dl>
      <h3>Standing orders</h3>
      ${choice('Stance', 'stance', s.stance, [
        ['hunt', 'Hunt', `Chase zombies within ${SQUAD.leash} m of the post`],
        ['hold', 'Hold', 'Stay on the post; shoot only what comes in range'],
      ])}
      ${choice('When badly hurt', 'fallBack', String(s.fallBack), [
        ['true', 'Fall back', 'Retreat to the nearest base, heal, then return to the post'],
        ['false', 'Stand', 'Fight on wherever it is'],
      ])}
`;
  }

  private vehicleHtml(v: Vehicle): string {
    const spec = VEHICLES[v.kind];
    const text = VEHICLE_TEXT[v.kind];
    const state = v.stranded ? 'Out of fuel' : VEHICLE_STATE[v.state];
    const bus =
      v.kind === 'bus'
        ? `<dt>Passengers</dt><dd>${v.passengers} / ${VEHICLES.bus.capacity}</dd>`
        : v.kind === 'van'
          ? `<dt>Aboard</dt><dd>${v.cargo ? 'A squad' : v.collect >= 0 ? 'Collecting a squad' : 'Empty'}</dd>`
          : '';
    return `
      <h2>${text.name}</h2>
      <div class="sub">${state}</div>
      <dl>
        <dt>HP</dt><dd>${v.hp} / ${spec.hp}</dd>
        ${bus}
        <dt>Speed</dt><dd>${spec.speed} m/s</dd>
        <dt>Fuel use</dt><dd>${(spec.fuelPerSec * 60).toFixed(1)} a minute while moving</dd>
      </dl>
      ${
        v.kind === 'car'
          ? `<h3>Standing orders</h3>
      ${choice('On the way', 'engage', String(v.engage), [
        ['true', 'Stop and fight', 'Halts to shoot any zombie within range'],
        ['false', 'Press on', 'Drives straight through; only fights once it gets there'],
      ])}
      ${choice('On arrival', 'arrival', v.arrival, [
        ['patrol', 'Patrol', `Circles the streets within ${VEHICLES.car.patrolRadius} m`],
        ['hold', 'Hold', 'Parks and watches the spot'],
      ])}`
          : ''
      }
`;
  }

  private onAction(e: PointerEvent): void {
    const el = e.target as HTMLElement;
    if (el.matches('input[data-neighbours]')) {
      this.neighbours = !(el as HTMLInputElement).checked;
      this.refreshedAt = 0;
      return;
    }
    const target = el.closest('button');
    if (!target || target.disabled) return;
    const sel = this.current;
    const order = target.dataset.behaviour;
    if (order && sel?.kind === 'group') {
      const [key, value] = order.split(':');
      const set: Behaviour =
        key === 'stance'
          ? { stance: value as Behaviour['stance'] }
          : key === 'fallBack'
            ? { fallBack: value === 'true' }
            : key === 'engage'
              ? { engage: value === 'true' }
              : { arrival: value as Behaviour['arrival'] };
      this.sim.setBehaviour(sel.squads, sel.vehicles, set);
    }
    if (sel?.kind === 'shelter' && target.dataset.upgrade) this.sim.upgradeShelter(sel.shelter, target.dataset.upgrade as UpgradeId);
    if (sel?.kind === 'home' && target.dataset.home) {
      const h = sel.home;
      this.sim.setAreaDirective(this.neighbours ? circle(h.x, h.y, NEIGHBOURHOOD_M) : h.pts, target.dataset.home as Directive);
    }
    this.refreshedAt = 0;
  }
}
