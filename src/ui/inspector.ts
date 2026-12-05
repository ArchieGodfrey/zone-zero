import type { Selection } from '../render/renderer.ts';
import { ABILITY, CAR_AMMO, CURE, DEFENCE, FUEL_TANK, HOME, STRUCTURES, VEHICLES, WARDS } from '../sim/config.ts';
import { SPECIALITY_TEXT } from '../sim/abilities.ts';
import { researchBlocker, samplesNeeded } from '../sim/progress.ts';
import { clearSeconds } from '../sim/clearing.ts';
import { UNLOCKS, UNLOCK_IDS } from '../sim/unlocks.ts';
import type { Speciality } from '../sim/world.ts';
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
import { recordUndo } from './undo.ts';
import { peopleHtml, ROUTE_KEEP_STEP, routeHtml, storeSummary, suppliesHtml, tabsHtml, type BuildingTab } from './buildingpanel.ts';
import { dutyTargets, spareHands } from '../sim/duties.ts';
import { isHqShelter, nodeByRef } from '../sim/supplies.ts';
import { SituationPanel } from './situation.ts';
import { AgentCard, type AgentSubject } from './agentcard.ts';
import type { InfoSubject } from './controls.ts';
import type { Resource } from '../sim/types.ts';
import { canAnnex, compliance, wardAt, wardPeople } from '../sim/wards.ts';
import { LANDMARK_TEXT } from '../sim/landmarks.ts';
import { canUpgrade, DEFENCE_PATHS, isDefence, nestRange, refundOf, towerVision, upgradeCost, upkeepOf, type PathIndex } from '../sim/defences.ts';
import { STRUCTURE_TEXT } from '../sim/structures.ts';
import type { Structure } from '../sim/world.ts';
import type { Ward } from '../sim/world.ts';

const REFRESH_MS = 150;
/** An automatic siren goes off when zombies come this close to the shelter. */
const AUTO_SIREN_M = 150;
const ROLE_NAME = { regular: 'Squad', militia: 'Militia', sniper: 'Sniper team', k9: 'K9 team' } as const;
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
  /** Something new was selected: a folded inspector opens for it. */
  onNewSubject: () => void = () => {};
  /** Starts drawing a patrol route for the selected squad. */
  onPatrol: () => void = () => {};
  /** Home orders also cover the neighbours around it. */
  private neighbours = false;
  /** A report on an alert or find, or a card on a person, shown in place of a selection. */
  private extra: { kind: 'info'; subject: InfoSubject } | { kind: 'agent'; subject: AgentSubject } | { kind: 'ward'; ward: Ward } | null = null;
  private lastSelection: Selection = null;
  private readonly reports: SituationPanel;
  private readonly people: AgentCard;
  /** Flies the camera to a report's subject. */
  onFocus: (x: number, y: number) => void = () => {};

  showInfo(subject: InfoSubject): void {
    this.extra = { kind: 'info', subject };
    this.refreshedAt = 0;
    this.onNewSubject();
  }

  showWard(ward: Ward): void {
    this.extra = { kind: 'ward', ward };
    this.refreshedAt = 0;
    this.onNewSubject();
  }

  showAgent(subject: AgentSubject | null): void {
    this.extra = subject ? { kind: 'agent', subject } : this.extra?.kind === 'agent' ? null : this.extra;
    this.refreshedAt = 0;
    if (subject) this.onNewSubject();
  }

  private extraHtml(e: NonNullable<Inspector['extra']>): string {
    if (e.kind === 'ward') return this.wardHtml(e.ward);
    return e.kind === 'info' ? this.reports.htmlFor(e.subject) : this.people.htmlFor(e.subject);
  }

  /** A defence or support structure: its upgrade paths, upkeep, and selling it back. */
  private structureHtml(s: Structure): string {
    const w = this.sim.world;
    if (s.dead) return '';
    const text = STRUCTURE_TEXT[s.kind];
    const max = STRUCTURES[s.kind].hp;
    const paths = isDefence(s.kind)
      ? DEFENCE_PATHS[s.kind]
          .map((p, k) => {
            const tier = s.paths?.[k] ?? 0;
            const check = canUpgrade(s, k as PathIndex);
            const cost = upgradeCost(s, k as PathIndex);
            const pips = [0, 1, 2, 3].map((i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('');
            const next = tier < 4 ? p.tiers[tier] : 'Fully upgraded';
            const ok = check.ok && !!cost && w.canAfford(cost) && w.canAct;
            return `<button class="path" data-path="${k}" ${ok ? '' : 'disabled'} data-tip="${esc(check.ok ? next : check.why)}">
              <span class="path-name">${esc(p.name)} <span class="pips">${pips}</span></span>
              <span>${cost && check.ok ? costHtml(cost) : ''}</span>
              <em>${esc(check.ok ? next : check.why)}</em></button>`;
          })
          .join('')
      : '';
    const refund = refundOf(w, s);
    const early = w.t - s.builtAt < DEFENCE.fullRefundSeconds;
    return `<h2>${esc(text.name)}</h2><div class="sub">${esc(w.places.describe(s.x, s.y))}${s.idle ? ' · <b class="danger">Idle: upkeep unpaid</b>' : ''}</div>
      <p class="capability">${esc(text.effect)}</p>
      <dl>
        <dt>HP</dt><dd>${Math.ceil(s.hp)} / ${max}</dd>
        ${s.kind === 'gunNest' ? `<dt>Ammo</dt><dd>${Math.floor(s.store.ammo)}</dd><dt>Range</dt><dd>${Math.round(nestRange(s))} m</dd>` : ''}
        ${s.kind === 'watchtower' ? `<dt>Sees</dt><dd>${Math.round(towerVision(s))} m</dd>` : ''}
        <dt>Upkeep</dt><dd>${upkeepOf(w, s.kind)} supplies at dawn</dd>
      </dl>
      ${paths ? `<h3>Upgrades</h3><div class="actions paths">${paths}</div><p class="hint">Two paths per defence; only one past tier 2.</p>` : ''}
      <div class="actions">
        ${s.idle ? `<button class="primary" data-pay-upkeep><span>Pay upkeep</span><span>${costHtml({ supplies: upkeepOf(w, s.kind) })}</span></button>` : ''}
        <button data-sell data-tip="${early ? 'Built in the last minute: most of it comes back' : 'Half of what went into it comes back'}"><span>Sell</span><span>${costHtml(refund)}</span></button>
      </div>`;
  }

  /** A ward: who lives there, how they feel, what it pays, and annexing or developing it. */
  private wardHtml(ward: Ward): string {
    const w = this.sim.world;
    const people = wardPeople(w, ward);
    const outbreaks = w.outbreaks.filter((o) => !o.contained && wardAt(w, o) === ward).length;
    const status = ward.status === 'developed' ? 'Developed' : ward.status === 'claimed' ? 'Yours' : 'Not yours';
    const yieldNow = Math.round((WARDS.yieldBase + people * WARDS.yieldPerPerson) * (ward.status === 'developed' ? WARDS.developedYield : 1));
    let action = '';
    if (ward.status === 'unclaimed') {
      const check = canAnnex(w, ward);
      action = `<button class="primary" data-annex="${ward.id}" ${check.ok ? '' : 'disabled'} data-tip="${esc(check.ok ? 'Bring it under your administration: you can build in it, it pays you at dawn, and tonight\'s wave may come for it' : check.why)}"><span>Annex</span><span>${check.cost} authority</span></button>${check.ok ? '' : `<p class="hint">${esc(check.why)}.</p>`}`;
    } else if (ward.status === 'claimed') {
      action = `<button data-develop="${ward.id}" ${w.canAfford(WARDS.developCost) ? '' : 'disabled'} data-tip="Develop it: it pays half again at dawn"><span>Develop</span><span>${costHtml(WARDS.developCost)}</span></button>`;
    }
    return `<h2>${esc(ward.name)}</h2><div class="sub">Ward · ${status}</div>
      <dl>
        <dt>People</dt><dd>${people.toLocaleString()}</dd>
        <dt>Compliance</dt><dd>${compliance(w, ward)}%</dd>
        <dt>Outbreaks known</dt><dd>${outbreaks || 'none'}</dd>
        <dt>Pays at dawn</dt><dd>${ward.status === 'unclaimed' ? '—' : `${yieldNow} supplies, ${WARDS.authorityPerWard} authority`}</dd>
      </dl>
      <div class="actions">${action}</div>
      <button class="link" data-ward-focus="${ward.id}">Go there</button>`;
  }
  /** Which tab of a building's panel is showing; kept as the player moves between buildings. */
  private tab: BuildingTab = 'overview';
  /** Starts a supply route from a building; the next click on the map picks its destination. */
  onBeginRoute: (from: string, resource: Resource) => void = () => {};
  /** Selects something else, e.g. a route from a building's list. */
  onSelect: (selection: Selection) => void = () => {};

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    // Their own panels are gone: they render into this one.
    const detached = document.createElement('div');
    this.reports = new SituationPanel(detached, sim, () => {});
    this.people = new AgentCard(detached, sim.world, () => ({ x: 0, y: 0 }));
    // pointerdown rather than click: the panel re-renders often and could swap a button mid-click.
    root.addEventListener('pointerdown', (e) => this.onAction(e));
  }

  update(selection: Selection): void {
    const now = performance.now();
    if (selection === this.current && now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    if (selection !== this.current && selection) this.onNewSubject();
    this.current = selection;
    const single = selection?.kind === 'group' && !selection.area && selection.squads.length + selection.vehicles.length === 1;
    const squad = single ? selection.squads[0] : undefined;
    const vehicle = single ? selection.vehicles[0] : undefined;
    const w = this.sim.world;
    if (selection !== this.lastSelection) {
      // Selecting something else replaces a report or person card.
      if (selection) this.extra = null;
      this.lastSelection = selection;
    }
    const extraHtml = this.extra ? this.extraHtml(this.extra) : '';
    if (this.extra && !extraHtml) this.extra = null;
    const hqHome = selection?.kind === 'home' && w.hqBuilding?.kind === 'home' && w.hqBuilding.id === selection.home.id;
    const html = extraHtml
      ? extraHtml
      : selection?.kind === 'route'
        ? routeHtml(this.sim, selection.route)
        : selection?.kind === 'structure'
        ? this.structureHtml(selection.structure)
        : selection?.kind === 'shelter'
        ? this.shelterHtml(selection.shelter)
        : hqHome
          ? this.hqHtml()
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
    const hq = isHqShelter(w, s);
    const header = `
      <h2>${hq ? '★ ' : ''}${esc(s.name)}</h2>
      <div class="sub">${hq ? 'Command post · ' : ''}${s.landmark ? `${LANDMARK_TEXT[s.landmark].name} · ` : ''}${traits.label}${s.overrun ? ' · <b class="danger">OVERRUN</b>' : ''}${s.secured ? ' · <b class="good">Secured</b>' : ''}${s.hungry ? ' · <b class="danger">Hungry</b>' : ''}</div>
${s.landmark && !s.landmarkClaimed ? `<p class="hint">Secure it to take what is inside: ${esc(LANDMARK_TEXT[s.landmark].reward.toLowerCase())}.</p>` : ''}
            <div class="bar"><i style="width:${hpPct}%"></i></div>
      <div class="glance"><span data-tip="Sheltering">👥 ${headcount(s)}/${s.capacity}</span>${storeSummary(this.sim, s)}</div>`;
    const tabs = tabsHtml(this.tab, ['overview', 'people', 'supplies', 'upgrades']);
    const body =
      this.tab === 'people'
        ? peopleHtml(this.sim, s)
        : this.tab === 'supplies'
        ? suppliesHtml(this.sim, hq ? 'hq' : `s:${s.id}`, s)
        : this.tab === 'upgrades'
          ? `<div class="actions">${buttons}</div>${this.shelterPlans(s)}`
          : `<p class="capability">${esc(traits.capability)}</p>
      <dl>
        <dt>HP</dt><dd>${Math.ceil(s.hp)} / ${Math.round(max)}</dd>
        <dt>Walls · guards</dt><dd>Lv ${s.walls} · Lv ${s.guards}</dd>
        <dt>Door policy</dt><dd>${s.treatment ? 'Treating the infected' : s.screening ? 'Screening' : 'Open to all'}</dd>
        ${output ? `<dt>Known for</dt><dd>${resourceIcon(output.resource)} ${output.resource}</dd>` : ''}
      </dl>
      ${this.securing(s)}`;
    return `${header}${tabs}${body}`;
  }

  /** The command post when it isn't a public building: its store pays for every order. */
  private hqHtml(): string {
    const w = this.sim.world;
    const lorries = w.vehicles.filter((v) => !v.dead && v.kind === 'lorry');
    const busy = lorries.filter((v) => v.job).length;
    const tabs = tabsHtml(this.tab === 'upgrades' || this.tab === 'people' ? 'overview' : this.tab, ['overview', 'supplies']);
    const body =
      this.tab === 'supplies'
        ? suppliesHtml(this.sim, 'hq', null)
        : `<p class="capability">Every order is paid for from here. Lorries bring in what other buildings can spare.</p>
      <dl>
        <dt>Work crews</dt><dd>${w.crews.filter((c) => !c.dead).length}</dd>
        <dt>Lorries</dt><dd>${lorries.length} (${busy} on a run)</dd>
        <dt>Routes</dt><dd>${w.routes.length}</dd>
      </dl>`;
    return `<h2>★ Command post</h2><div class="sub">Your headquarters</div>${tabs}${body}`;
  }

  /** Whether the building is secured, how close it is, and what securing it unlocks. */
  private securing(s: Shelter): string {
    const w = this.sim.world;
    const teaches = UNLOCK_IDS.filter((id) => UNLOCKS[id].sources.some((src) => src.kind === 'building' && src.poi === s.kind));
    const names = teaches.map((id) => `${w.unlocks.has(id) ? '✓' : '🔒'} ${UNLOCKS[id].name}`).join(' · ');
    const inside = w.squads.filter((q) => !q.dead && q.inside && q.mission.kind === 'clear' && q.mission.shelterId === s.id).length;
    const total = clearSeconds(s);
    const status = s.secured
      ? '<b class="good">Secured</b>'
      : inside
        ? `Clearing: ${inside} squad${inside > 1 ? 's' : ''} inside, ${Math.round((s.securedFor / total) * 100)}% <span class="progress"><i style="width:${Math.round((s.securedFor / total) * 100)}%"></i></span>`
        : `<b>Not secured.</b> <span class="hint">Select a squad and click this building: it goes in and clears it (about ${Math.round(total * 2)} min of game time), finding any carriers hiding inside.</span>`;
    let research = '';
    if (s.kind === 'hospital' && s.secured) {
      const blocker = researchBlocker(w);
      research = `<h3>Cure research</h3>
        <div>${Math.floor(w.vaccineResearch * 100)}% <span class="progress cure"><i style="width:${Math.round(w.vaccineResearch * 100)}%"></i></span> · samples ${w.samples}/${samplesNeeded(w)}</div>
        ${blocker ? `<p class="hint">${esc(blocker)}</p>` : ''}
        ${w.vaccineResearch >= 1 ? `<button class="primary" data-cure>Release the cure ${costHtml(CURE.releaseCost)}</button>` : ''}`;
    }
    let roles = '';
    if (this.sim.unlocked('specialise') && !s.speciality && !s.overrun) {
      roles = `<h3>Give it a role</h3><div class="actions">${(Object.keys(SPECIALITY_TEXT) as Speciality[])
        .map((r) => `<button data-role="${r}" data-tip="${esc(SPECIALITY_TEXT[r].effect)}"><span>${SPECIALITY_TEXT[r].name}</span><em>${esc(SPECIALITY_TEXT[r].effect)}</em></button>`)
        .join('')}</div>`;
    } else if (s.speciality) {
      roles = `<p class="capability"><b>${SPECIALITY_TEXT[s.speciality].name}:</b> ${esc(SPECIALITY_TEXT[s.speciality].effect)}</p>`;
    }
    return `<div class="securing">${status}${teaches.length ? `<div class="teaches">Teaches: ${names}</div>` : ''}</div>${research}${roles}`;
  }

  private shelterPlans(s: Shelter): string {
    const w = this.sim.world;
    if (!this.sim.unlocked('contingency') || s.overrun) return '';
    const planned = w.plans.some((p) => p.action.kind === 'siren' && p.action.shelter === s.id);
    return planned
      ? `<p class="hint">⚑ Its siren sounds by itself when zombies come within ${AUTO_SIREN_M} m.</p>`
      : `<button data-auto-siren data-tip="A contingency plan: the siren sounds by itself the first time zombies come within ${AUTO_SIREN_M} m.">Sound the siren automatically</button>`;
  }

  private homeHtml(h: Home): string {
    const w = this.sim.world;
    const directive = directiveAtCell(w, h.cell);
    const state = !h.active
      ? 'Outside the cordon'
      : h.demolished
        ? 'Knocked down'
        : h.breached
          ? 'Broken into'
          : h.sealed
            ? 'Sealed'
            : homeHeadcount(h) === 0
              ? 'Empty'
              : 'Occupied';
    const flags = [h.suspected ? '<b class="warn">Suspected carrier</b>' : '', h.immune ? '<b class="good">Vaccinated</b>' : ''].filter(Boolean).join(' · ');
    const extra: string[] = [];
    if (this.sim.unlocked('sealHome') && h.active && !h.breached && !h.sealed && !h.demolished) {
      extra.push(`<button data-seal data-tip="Nothing gets in or out. If a carrier inside turns, the home is lost, but the infection stays inside.">Seal this home</button>`);
    }
    if (this.sim.unlocked('firebreak') && h.active && !h.demolished) {
      extra.push(`<button data-firebreak data-tip="A crew knocks it down, opening a gap or blocking an alley.">Knock it down ${costHtml(ABILITY.firebreak.cost)}</button>`);
    }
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
      ${flags ? `<p>${flags}</p>` : ''}
      ${orders}
      ${extra.length ? `<div class="actions">${extra.join('')}</div>` : ''}
      <p class="hint">Zombies notice occupied homes within about 150 m. A break-in releases up to ${HOME.maxBreachZombies}.</p>`;
  }

  private squadHtml(s: Squad): string {
    const w = this.sim.world;
    const mission = s.mission.kind === 'supply' ? w.shelters[s.mission.shelterId] : null;
    return `
      <h2>${s.elite ? 'National Guard' : ROLE_NAME[s.role]}</h2>
      <div class="sub">${MODE_TEXT[s.mode]}${mission ? ` from ${esc(mission.name)}` : ''}${s.route ? ` · patrolling ${s.route.length} stops` : ''}</div>
      <dl>
        <dt>HP</dt><dd>${Math.floor(s.hp)} / ${squadMaxHp(s)}</dd>
        <dt>Ammo</dt><dd>${Math.floor(s.magazine)} + ${s.elite ? '∞' : Math.floor(s.pack)} spare</dd>
        <dt>Patrol circle</dt><dd>${Math.round(s.patrolRadius)} m</dd>
      </dl>
      <h3>Standing orders</h3>
      ${choice('Stance', 'stance', s.stance, [
        ['hunt', 'Hunt', `Chase zombies within ${Math.round(s.patrolRadius)} m of the post`],
        ['hold', 'Hold', 'Stay on the post; shoot only what comes in range'],
      ])}
      ${choice('When badly hurt', 'fallBack', String(s.fallBack), [
        ['true', 'Fall back', 'Retreat to the nearest base, heal, then return to the post'],
        ['false', 'Stand', 'Fight on wherever it is'],
      ])}
      ${
        this.sim.unlocked('patrols')
          ? `<div class="actions"><button data-patrol data-tip="Click each stop on the map; Enter or double-click to finish.">${s.route ? 'New patrol route…' : 'Patrol route…'}</button>
             ${s.route ? '<button data-patrol-stop data-tip="Stop patrolling and hold the current stop.">Stop patrolling</button>' : ''}</div>`
          : ''
      }
`;
  }

  private lorryJob(v: Vehicle): string {
    const j = v.job;
    if (!j) return 'Waiting for a supply run';
    const w = this.sim.world;
    const name = (ref: string) => esc(nodeByRef(w, ref)?.name ?? 'somewhere');
    return j.stage === 'collect' ? `Collecting ${j.amount} ${j.resource} from ${name(j.from)}` : `Taking ${j.load} ${j.resource} to ${name(j.to)}`;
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
        ${v.kind === 'lorry' ? `<dt>Doing</dt><dd>${this.lorryJob(v)}</dd>` : ''}
        <dt>Fuel</dt><dd>${Math.floor(v.fuel)} / ${FUEL_TANK}${v.stranded ? ' · waiting for a lorry' : ''}</dd>
        ${v.kind === 'car' ? `<dt>Ammo</dt><dd>${Math.floor(v.ammo)} / ${CAR_AMMO}</dd>` : ''}
        <dt>Speed</dt><dd>${spec.speed} m/s</dd>
      </dl>
      ${
        v.kind === 'car'
          ? `<h3>Standing orders</h3>
      ${choice('On the way', 'engage', String(v.engage), [
        ['true', 'Stop and fight', 'Halts to shoot any zombie within range'],
        ['false', 'Press on', 'Drives straight through; only fights once it gets there'],
      ])}
      ${choice('On arrival', 'arrival', v.arrival, [
        ['patrol', 'Patrol', `Circles the streets within ${Math.round(v.patrolRadius)} m`],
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
    const d = target.dataset;
    if (sel?.kind === 'structure') {
      if (d.path !== undefined) this.sim.upgradeDefence(sel.structure, Number(d.path) as PathIndex);
      if (d.payUpkeep !== undefined) this.sim.payUpkeep(sel.structure);
      if (d.sell !== undefined && this.sim.sell(sel.structure)) this.onSelect(null);
    }
    if (d.annex !== undefined) this.sim.annexWard(this.sim.world.wards[Number(d.annex)]);
    if (d.develop !== undefined) this.sim.developWard(this.sim.world.wards[Number(d.develop)]);
    if (d.wardFocus !== undefined) {
      const ward = this.sim.world.wards[Number(d.wardFocus)];
      this.onFocus(ward.x, ward.y);
    }
    if (d.focus !== undefined && this.extra?.kind === 'info') {
      const s = this.extra.subject;
      const at = s.kind === 'alert' ? s.alert : s.find;
      this.onFocus(at.x, at.y);
    }
    if (d.tab) this.tab = d.tab as BuildingTab;
    if (sel?.kind === 'shelter' && (d.dutyAuto || d.duty)) {
      const s = sel.shelter;
      const now = dutyTargets(this.sim.world, s);
      // Switching to hand starts from what auto was doing.
      const next = { ...s.duties, ...(s.duties.auto ? { scavenge: now.scavenge, protect: now.protect } : {}) };
      if (d.dutyAuto) next.auto = d.dutyAuto === '1';
      if (d.duty) {
        const [duty, dir] = d.duty.split('|');
        const key = duty as 'scavenge' | 'protect';
        next[key] = Math.max(0, Math.min(spareHands(s), next[key] + Number(dir)));
      }
      this.sim.setDuties(s, next);
    }
    if (d.prio) {
      const [ref, r, n] = d.prio.split('|');
      this.sim.setSupplyPriority(ref, r as Resource, Number(n) as 0 | 1 | 2);
    }
    if (d.newRoute) {
      const [ref, r] = d.newRoute.split('|');
      this.onBeginRoute(ref, r as Resource);
    }
    if (d.route) {
      const route = this.sim.world.routes.find((x) => x.id === Number(d.route));
      if (route) this.onSelect({ kind: 'route', route });
    }
    if (d.routeKeep) {
      const [id, dir] = d.routeKeep.split('|').map(Number);
      const route = this.sim.world.routes.find((x) => x.id === id);
      if (route) this.sim.editRoute(id, { keep: route.keep + dir * ROUTE_KEEP_STEP });
    }
    if (d.routeLorry) {
      const [id, lorry] = d.routeLorry.split('|').map(Number);
      this.sim.editRoute(id, { lorry });
    }
    if (d.routeDelete) {
      this.sim.removeRoute(Number(d.routeDelete));
      this.onSelect(null);
    }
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
    if (sel?.kind === 'shelter' && target.dataset.role) this.sim.specialise(sel.shelter, target.dataset.role as Speciality);
    if (target.dataset.cure !== undefined) this.sim.releaseCure();
    if (sel?.kind === 'shelter' && target.dataset.autoSiren !== undefined) {
      const s = sel.shelter;
      this.sim.addPlan({ kind: 'threat', x: s.x, y: s.y, radius: AUTO_SIREN_M }, { kind: 'siren', shelter: s.id }, `${s.name}'s siren sounds when zombies come near`);
    }
    if (sel?.kind === 'home' && target.dataset.seal !== undefined) this.sim.sealHome(sel.home);
    if (sel?.kind === 'home' && target.dataset.firebreak !== undefined) this.sim.use('firebreak', sel.home.x, sel.home.y);
    if (sel?.kind === 'group' && target.dataset.patrol !== undefined) this.onPatrol();
    if (sel?.kind === 'group' && target.dataset.patrolStop !== undefined) {
      const s = sel.squads[0];
      if (s) this.sim.setPatrol([s], [{ x: s.x, y: s.y }]);
    }
    if (sel?.kind === 'home' && target.dataset.home) {
      const h = sel.home;
      const area = this.neighbours ? circle(h.x, h.y, NEIGHBOURHOOD_M) : h.pts;
      const before = this.sim.snapshotArea(area);
      this.sim.setAreaDirective(area, target.dataset.home as Directive);
      recordUndo('home order', () => this.sim.restoreArea(before));
    }
    this.refreshedAt = 0;
  }
}
