import type { Selection } from '../render/renderer.ts';
import { ABILITY, CAR_AMMO, CURE, FUEL_TANK, HOME, VEHICLES } from '../sim/config.ts';
import { SPECIALITY_TEXT } from '../sim/abilities.ts';
import { researchBlocker } from '../sim/progress.ts';
import { clearSeconds } from '../sim/clearing.ts';
import { UNLOCKS, UNLOCK_IDS } from '../sim/unlocks.ts';
import type { Speciality } from '../sim/world.ts';
import { homeHeadcount } from '../sim/homes.ts';
import { headcount, KIND_TRAITS, maxHp, productionPerSecond, upgradeOptions, type UpgradeId } from '../sim/shelters.ts';
import type { Sim } from '../sim/sim.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { Behaviour, Home, Shelter, Squad, SquadMode, Vehicle, VehicleState } from '../sim/world.ts';
import { squadMaxHp } from '../sim/squads.ts';
import { costHtml, esc, resourceIcon } from './dom.ts';
import { peopleHtml, ROUTE_KEEP_STEP, routeHtml, storeSummary, suppliesHtml, tabsHtml, type BuildingTab } from './buildingpanel.ts';
import { dutyTargets, spareHands } from '../sim/duties.ts';
import { isHqShelter, nodeByRef } from '../sim/supplies.ts';
import { inContact } from '../sim/recruit.ts';
import { nextStep, type RadioStep } from '../sim/radio.ts';
import { LANDMARK_TEXT } from '../sim/landmarks.ts';
import { RADIO } from '../sim/config.ts';
import { SituationPanel } from './situation.ts';
import { AgentCard, type AgentSubject } from './agentcard.ts';
import type { InfoSubject } from './controls.ts';
import type { Resource } from '../sim/types.ts';

const REFRESH_MS = 150;
/** An automatic siren goes off when zombies come this close to the shelter. */
const AUTO_SIREN_M = 150;
const ROLE_NAME = { regular: 'Squad', militia: 'Militia', sniper: 'Sniper team', k9: 'K9 team' } as const;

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
  /** A report on an alert or find, or a card on a person, shown in place of a selection. */
  private extra: { kind: 'info'; subject: InfoSubject } | { kind: 'agent'; subject: AgentSubject } | null = null;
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

  showAgent(subject: AgentSubject | null): void {
    this.extra = subject ? { kind: 'agent', subject } : this.extra?.kind === 'agent' ? null : this.extra;
    this.refreshedAt = 0;
    if (subject) this.onNewSubject();
  }

  private extraHtml(e: NonNullable<Inspector['extra']>): string {
    return e.kind === 'info' ? this.reports.htmlFor(e.subject) : this.people.htmlFor(e.subject);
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
    if (!s.discovered) {
      return `<h2>A building</h2><div class="sub">Not yet explored</div>
        <p class="hint">Nobody knows what is inside. Select a squad and click it: the squad goes in, clears it and claims it for you.</p>`;
    }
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
      <div class="sub">${hq ? 'Home · ' : ''}${s.landmark ? `${LANDMARK_TEXT[s.landmark].name} · ` : ''}${traits.label}${s.overrun ? ' · <b class="danger">OVERRUN</b>' : ''}${s.secured ? ' · <b class="good">Secured</b>' : ''}${s.hungry ? ' · <b class="danger">Hungry</b>' : ''}</div>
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
      ${s.landmark === 'radio' ? this.mast(s) : s.landmark && !s.landmarkClaimed ? `<div class="mast"><h3>${LANDMARK_TEXT[s.landmark].name}</h3><p>Clear it to take what is inside: ${esc(LANDMARK_TEXT[s.landmark].reward.toLowerCase())}.</p></div>` : ''}
      ${this.securing(s)}`;
    return `${header}${tabs}${body}`;
  }

  /** The radio mast's way out: claim, repair, power, broadcast, then hold until the flight lands. */
  private mast(s: Shelter): string {
    const w = this.sim.world;
    const r = w.radio;
    if (r.rescueAt >= 0) {
      const minutes = Math.max(0, Math.ceil(((r.rescueAt - w.t) * 2) / 60));
      return `<div class="mast"><h3>Radio</h3><p>In contact. The rescue flight lands here in about <b>${Math.floor(minutes / 60)} h ${minutes % 60} min</b>. The broadcast draws the dead: hold the building.</p></div>`;
    }
    if (!s.secured) return '<div class="mast"><h3>Radio</h3><p>A mast on the roof could reach the outside. Clear the building first.</p></div>';
    const next = nextStep(w);
    if (!next) return '';
    const label = next.step === 'repair' ? `Repair the mast` : next.step === 'power' ? 'Power it' : 'Broadcast';
    const cost = next.step === 'repair' ? costHtml(RADIO.repairCost) : next.step === 'power' ? costHtml(RADIO.powerCost) : '';
    return `<div class="mast"><h3>Radio</h3><p>${esc(next.why)}.</p>
      <div class="actions"><button data-radio="${next.step}" ${next.ready ? '' : 'disabled'}><span>${label}</span><span>${cost}</span>
      <em>${next.step === 'broadcast' ? 'Supply drops, and a rescue flight in two days. Every zombie nearby will hear it.' : 'Paid from home'}</em></button></div></div>`;
  }

  /** Home when it isn't a public building: its store pays for every order. */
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
    return `<h2>★ Home</h2><div class="sub">Where it started</div>${tabs}${body}`;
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
        <div>${Math.floor(w.vaccineResearch * 100)}% <span class="progress cure"><i style="width:${Math.round(w.vaccineResearch * 100)}%"></i></span> · samples ${w.samples}/${CURE.samplesNeeded}</div>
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
    if (!w.explored[h.cell]) {
      return `<h2>A house</h2><div class="sub">Not yet explored</div>
        <p class="hint">Nobody knows who is inside. Send a unit to look: anyone hiding here can then be invited to join you.</p>`;
    }
    const people = homeHeadcount(h);
    const state = h.demolished ? 'Knocked down' : h.breached ? 'Broken into' : h.sealed ? 'Sealed' : people === 0 ? 'Empty' : 'Survivors inside';
    const flags = [h.suspected ? '<b class="warn">Suspected carrier</b>' : '', h.immune ? '<b class="good">Vaccinated</b>' : ''].filter(Boolean).join(' · ');
    const extra: string[] = [];
    if (people > 0 && !h.breached && !h.sealed) {
      const contact = inContact(w, h);
      extra.push(
        `<button class="primary" data-invite-home ${contact ? '' : 'disabled'} data-tip="${contact ? 'They walk to your nearest settlement with room. Escort them to keep them safe on the way' : 'Send a unit here first: someone has to knock on the door'}">Invite ${people} to join you</button>`,
      );
    }
    if (this.sim.unlocked('sealHome') && h.active && !h.breached && !h.sealed && !h.demolished) {
      extra.push(`<button data-seal data-tip="Nothing gets in or out. If a carrier inside turns, the home is lost, but the infection stays inside.">Seal this home</button>`);
    }
    if (this.sim.unlocked('firebreak') && h.active && !h.demolished) {
      extra.push(`<button data-firebreak data-tip="A crew knocks it down, opening a gap or blocking an alley.">Knock it down ${costHtml(ABILITY.firebreak.cost)}</button>`);
    }
    return `
      <h2>House</h2>
      <div class="sub">${state} · ${h.levels} floor${h.levels > 1 ? 's' : ''}</div>
      <dl>
        <dt>Survivors</dt><dd>${people}</dd>
        <dt>Doors</dt><dd>${h.breached ? 'Broken' : `${Math.ceil(h.hp)} / ${h.maxHp} HP`}</dd>
      </dl>
      ${flags ? `<p>${flags}</p>` : ''}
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
    const target = el.closest('button');
    if (!target || target.disabled) return;
    const sel = this.current;
    const d = target.dataset;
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
    if (d.radio) this.sim.radio(d.radio as RadioStep);
    if (sel?.kind === 'shelter' && target.dataset.autoSiren !== undefined) {
      const s = sel.shelter;
      this.sim.addPlan({ kind: 'threat', x: s.x, y: s.y, radius: AUTO_SIREN_M }, { kind: 'siren', shelter: s.id }, `${s.name}'s siren sounds when zombies come near`);
    }
    if (sel?.kind === 'home' && target.dataset.seal !== undefined) this.sim.sealHome(sel.home);
    if (sel?.kind === 'home' && d.inviteHome !== undefined) this.sim.invite([sel.home], []);
    if (d.inviteCiv !== undefined && this.extra?.kind === 'agent' && this.extra.subject.kind === 'civilian') this.sim.invite([], [this.extra.subject.who]);
    if (sel?.kind === 'home' && target.dataset.firebreak !== undefined) this.sim.use('firebreak', sel.home.x, sel.home.y);
    if (sel?.kind === 'group' && target.dataset.patrol !== undefined) this.onPatrol();
    if (sel?.kind === 'group' && target.dataset.patrolStop !== undefined) {
      const s = sel.squads[0];
      if (s) this.sim.setPatrol([s], [{ x: s.x, y: s.y }]);
    }
    this.refreshedAt = 0;
  }
}
