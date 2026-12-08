import { clockText, dayIndex } from '../../game/core/clock.ts';
import type { Sim } from '../../game/sim.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { knowsTurning, pendingMilestone, workingLabs } from '../../game/features/cure/queries.ts';
import type { BreakthroughId } from '../../game/features/cure/types.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import type { TeamId } from '../../game/features/measures/types.ts';
import { ARMY, SQUADS } from '../../game/features/squads/config.ts';
import { isUnlocked, maxSquads, squadsInField, squadsReady, tierOf, tierOpen, unlockCost } from '../../game/features/squads/queries.ts';
import { scientistsLeft, scientistsReady } from '../../game/features/scientists/queries.ts';
import type { Behaviour, Squad, UnlockId } from '../../game/features/squads/types.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { esc, percent, render } from '../dom.ts';
import { describeJob, jobAt, jobCost, queueOf } from '../../game/features/dispatch/queries.ts';
import type { Unit } from '../../game/features/dispatch/types.ts';
import { onJobClick } from './jobs.ts';
import type { Selection } from '../shell/selection.ts';
import type { Order, Placement } from '../shell/placement.ts';

const REFRESH_MS = 200;
export type Tab = 'cure' | 'army' | 'virus';
const TABS: { id: Tab; name: string; key: string }[] = [
  { id: 'cure', name: 'Cure', key: '1' },
  { id: 'army', name: 'Army', key: '2' },
  { id: 'virus', name: 'Virus', key: '3' },
];
const TEAMS: TeamId[] = ['foot', 'car', 'heli'];
const UNLOCKS = ARMY.tiers.flat() as UnlockId[];
/** A mutation is news for this long. */
const FRESH_MUTATION_S = 60;

/**
 * The command menu on the left: the city's name and the time, then one tab for each effort that
 * runs across the whole city. Cure: labs, research and the breakthroughs it brings. Army: squads in
 * the field, orders for the selected district, and what funds unlock. Virus: what it
 * has become, and what comes in from outside. A dot on a tab means something there wants you.
 */
export class CommandPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private readonly title: string;
  private tab: Tab = 'cure';
  /** Folded away at the start, so the city is in view; any tab opens it. */
  private collapsed = true;
  /** Tabs whose units (scientists, squads) are listed beside the menu. */
  private readonly units = new Set<Tab>();
  private refreshedAt = 0;
  private mutationsSeen = 0;
  private mutatedAt = -Infinity;
  onFly: (x: number, y: number) => void = () => {};
  onSquad: (id: number) => void = () => {};

  private readonly side: HTMLElement;

  private readonly placement: Placement;

  constructor(root: HTMLElement, sim: Sim, selection: Selection, title: string, placement: Placement) {
    this.placement = placement;
    this.root = root;
    this.side = document.createElement('aside');
    this.side.className = 'game-ui panel command-side';
    this.side.hidden = true;
    root.after(this.side);
    this.side.addEventListener('click', (e) => this.onClick(e));
    this.sim = sim;
    this.selection = selection;
    this.title = title;
    root.addEventListener('click', (e) => this.onClick(e));
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      const t = TABS.find((x) => x.key === e.key);
      if (t) this.open(t.id);
    });
  }

  /** Brings a tab forward, opening the menu if it was folded away. */
  open(tab: Tab): void {
    this.tab = tab;
    this.collapsed = false;
    this.refreshedAt = 0;
  }

  private onClick(e: MouseEvent): void {
    if (onJobClick(this.sim, e.target as HTMLElement)) {
      this.refreshedAt = 0;
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('button, [data-fly], [data-squad], [data-line], [data-scientist]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const d = b.dataset;
    const w = this.sim.world;
    if (d.tab) this.tab = d.tab as Tab;
    if (d.open) this.open(d.open as Tab);
    if (d.fold !== undefined) this.collapsed = !this.collapsed;
    if (d.units) {
      const t = d.units as Tab;
      if (this.units.has(t)) this.units.delete(t);
      else this.units.add(t);
    }
    if (d.pick) this.sim.apply({ kind: 'breakthrough', id: d.pick as BreakthroughId });
    if (d.unlock) this.sim.apply({ kind: 'unlock', id: d.unlock as UnlockId });
    if (d.behaviour) this.sim.apply({ kind: 'behaviour', squad: Number(d.of), mode: d.behaviour as Behaviour });
    if (d.arm) this.placement.arm(d.arm.startsWith('team:') ? { kind: 'team', team: d.arm.slice(5) as TeamId } : ({ kind: d.arm } as Order));
    if (d.fly) {
      const [x, y] = d.fly.split(',').map(Number);
      this.onFly(x, y);
    }
    if (d.scientist) this.selection.selectScientist(Number(d.scientist));
    if (d.line) {
      const k = Number(d.line);
      this.selection.selectLine(k);
      // Follow the bus or train on it if one is running, else look at its stop.
      const v = w.transport.vehicles.find((x) => !x.dead && x.line === k);
      const l = w.transport.lines[k];
      if (v) this.onFly(v.x, v.y);
      else if (l) this.onFly(l.stop.x, l.stop.y);
    }
    // Anywhere on a squad's card, its buttons included, looks at that squad.
    const card = b.closest<HTMLElement>('[data-squad]');
    if (card) {
      const s = w.squads.list.find((q) => q.id === Number(card.dataset.squad));
      if (s) this.onSquad(s.id);
    }
    this.refreshedAt = 0;
  }

  update(): void {
    const now = performance.now();
    const w = this.sim.world;
    if (w.virus.traits.length !== this.mutationsSeen) {
      this.mutationsSeen = w.virus.traits.length;
      this.mutatedAt = w.t;
    }
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const wants: Record<Tab, boolean> = {
      cure: pendingMilestone(w) >= 0 || (w.cure.labs.length === 0 && w.cure.samples > 0),
      army: UNLOCKS.some((u) => {
        const c = unlockCost(w, u);
        return c !== null && tierOpen(w, tierOf(u)) && w.measures.funds >= c;
      }),
      virus: w.t - this.mutatedAt < FRESH_MUTATION_S && this.mutationsSeen > 0,
    };
    const tabs = TABS.map(
      (t) => `<button data-tab="${t.id}" class="${this.tab === t.id ? 'active' : ''}" data-tip="Key ${t.key}">${t.name}${wants[t.id] ? '<i class="dot"></i>' : ''}</button>`,
    ).join('');
    this.root.classList.toggle('collapsed', this.collapsed);
    if (this.collapsed) {
      const rail = TABS.map((t) => `<button data-open="${t.id}" data-tip="${t.name} (key ${t.key})">${t.name}${wants[t.id] ? '<i class="dot"></i>' : ''}</button>`).join('');
      render(this.root, `<div class="rail"><button class="close" data-fold aria-label="Open the menu">▸</button>${rail}</div>`);
      this.side.hidden = true;
      return;
    }
    const body = this.tab === 'cure' ? this.cure() : this.tab === 'army' ? this.army() : this.virus();
    render(
      this.root,
      `<header><div><h2>${esc(this.title)}</h2><span class="muted">Day ${dayIndex(w) + 1} · ${clockText(w)}</span></div>
        <button class="close" data-fold aria-label="Fold away to the left">◂</button></header>
      <nav class="tabs big">${tabs}</nav>${body}`,
    );
    const out = this.flyout();
    this.side.hidden = out === '';
    if (out) render(this.side, out);
  }

  private cure(): string {
    const w = this.sim.world;
    const st = w.cure;
    const pending = pendingMilestone(w);
    const ticks = CURE.milestones.map((m) => `<i class="tick" style="left:${percent(m.at)}"></i>`).join('');
    const track = CURE.milestones
      .map((m, k) => {
        const picked = st.picks[k];
        const reached = st.research >= m.at;
        const options = m.options as BreakthroughId[];
        let body: string;
        if (picked) {
          const other = options.find((o) => o !== picked) as BreakthroughId;
          body = `<b>${CURE.breakthroughs[picked].name} ✓</b><span>${esc(CURE.breakthroughs[picked].effect)}</span><span class="faint">Not taken: ${CURE.breakthroughs[other].name}</span>`;
        } else {
          const buttons = options
            .map((o) => `<button class="measure pick" data-pick="${o}" ${reached && k === pending ? '' : 'disabled'}><b>${CURE.breakthroughs[o].name}</b><span>${esc(CURE.breakthroughs[o].effect)}</span></button>`)
            .join('');
          body = `${reached ? '<b class="accent">Choose one</b>' : '<span class="faint">Choose one of these when research gets here</span>'}<div class="measures two">${buttons}</div>`;
        }
        return `<li class="${picked ? 'done' : reached ? 'now' : ''}"><em>${percent(m.at)}</em><div>${body}</div></li>`;
      })
      .join('');
    return `<div class="cure-bar"><span class="bar"><i style="width:${percent(st.research)}"></i>${ticks}</span><b>${percent(st.research)}</b></div>
      <p class="muted">${Math.floor(st.samples)} samples waiting · ${workingLabs(w).length} of ${st.labs.length} labs working. Samples come from scientists sent to sick homes, cases testing isolates, and the dead put down.</p>
      <p class="muted">${w.cure.research >= CURE.fieldProtocolAt ? '<b class="good">Field protocol:</b> free scientists go out to new reports by themselves.' : `At ${percent(CURE.fieldProtocolAt)} research, <b>Field protocol</b>: free scientists go out to new reports by themselves.`}</p>
      ${this.unitToggle('cure', 'Scientists', scientistsLeft(w), `${scientistsReady(w)} ready · ${w.scientists.list.filter((s) => !s.dead).length} out${queueOf(w, 'scientist').length ? ` · <b class="warn">${queueOf(w, 'scientist').length} queued</b>` : ''}${w.scientists.lost ? ` · <b class="danger">${w.scientists.lost} lost</b>` : ''}`)}
      <p class="muted">Turn estimates: ${knowsTurning(w) ? '<b class="good">known</b> (open a sick home to see)' : `${Math.floor(st.studied)} of ${CURE.knowTurningAfter} samples studied`}</p>
      <h3>Breakthroughs</h3>
      <ol class="track">${track}<li class="${st.research >= 1 ? 'done' : ''}"><em>100%</em><div><b>The cure</b><span>Rolls out to the worst-hit districts first</span></div></li></ol>
      <p class="hint">More labs study faster: click a hospital on the map to open one.</p>`;
  }

  private army(): string {
    const w = this.sim.world;
    const auth = w.measures.funds;
    const full = squadsReady(w) === 0;
    const a = MEASURES.actions;
    const armed = (o: Order) => (this.placement.armed(o) ? 'pressed' : '');
    const teams = TEAMS.map((t) => {
      const spec = MEASURES.teams[t];
      const locked = t === 'heli' && !isUnlocked(w, 'heli');
      return `<button class="measure ${armed({ kind: 'team', team: t })}" data-arm="team:${t}" ${locked || (!full && auth < spec.cost) ? 'disabled' : ''} data-tip="${esc(spec.blurb)}"><b>${spec.name}</b><span>${locked ? 'Locked' : full ? 'Queue one: sent when a squad is free' : esc(spec.blurb)}</span><em>${locked ? '🔒' : spec.cost}</em></button>`;
    }).join('');
    const orders = `<h3>Orders</h3>
      <p class="hint">Pick an order, then click a district on the map (a spot, for a siren).${full ? ' <b class="warn">All squads are in the field: a squad ordered now is queued.</b>' : ''}</p>
      <h4>Station a squad</h4>
      <p class="hint">It hunts the dead anywhere in the district, and waits for them if there are none yet. You pay for how fast it gets there.</p>
      <div class="measures three">${teams}</div>
      <div class="measures one">
        <button class="measure wide ${armed({ kind: 'strike' })}" data-arm="strike" ${!isUnlocked(w, 'strike') || auth < a.strike.cost ? 'disabled' : ''}><b>${a.strike.name}${isUnlocked(w, 'strike') ? '' : ' 🔒'}</b><span>${esc(a.strike.blurb)}<small class="trust-cost">Authority −${percent(a.strike.trust)} at once if people die</small></span><em>${a.strike.cost}</em></button>
        <button class="measure wide ${armed({ kind: 'evacuate' })}" data-arm="evacuate" ${auth < a.evacuate.cost ? 'disabled' : ''}><b>${a.evacuate.name}</b><span>${esc(a.evacuate.blurb)}<small class="trust-cost">Authority −${percent(a.evacuate.trust)} at once</small></span><em>${a.evacuate.cost}</em></button>
        <button class="measure wide ${armed({ kind: 'siren' })}" data-arm="siren" ${auth < a.siren.cost ? 'disabled' : ''}><b>${a.siren.name}</b><span>${esc(a.siren.blurb)}</span><em>${a.siren.cost}</em></button>
        <button class="measure wide harsh ${armed({ kind: 'fortify' })}" data-arm="fortify"><b>${a.fortify.name}</b><span>${esc(a.fortify.blurb)}<small class="trust-cost">Authority falls hard for everyone shut inside, and a little everywhere</small></span><em>By length</em></button>
      </div>`;
    const tiers = ARMY.tiers
      .map((tier, k) => {
        const open = tierOpen(w, k);
        const nodes = (tier as UnlockId[])
          .map((u) => {
            const spec = ARMY.unlocks[u];
            const cost = unlockCost(w, u);
            const taken = isUnlocked(w, u);
            const repeat = u === 'extraSquad' && taken;
            const label = cost === null ? '✓ Taken' : !open ? '🔒' : `${cost}${repeat ? ' · again' : ''}`;
            return `<button class="measure pick ${taken ? 'on' : ''}" data-unlock="${u}" ${cost === null || !open || auth < cost ? 'disabled' : ''}><b>${spec.name}${taken ? ' ✓' : ''}</b><span>${esc(spec.effect)}</span><em>${label}</em></button>`;
          })
          .join('');
        const state = (tier as UnlockId[]).some((u) => isUnlocked(w, u)) ? 'done' : open ? 'now' : '';
        return `<li class="${state}"><em>${['I', 'II', 'III'][k]}</em><div>${open ? '' : '<span class="faint">Take anything in the tier above to open these</span>'}<div class="measures two">${nodes}</div></div></li>`;
      })
      .join('');
    return `${this.unitToggle('army', 'Squads', maxSquads(w), `${squadsReady(w)} ready · ${squadsInField(w)} in the field${queueOf(w, 'squad').length ? ` · <b class="warn">${queueOf(w, 'squad').length} queued</b>` : ''}${w.squads.lost ? ` · <b class="danger">${w.squads.lost} lost</b>` : ''}`)}
      ${orders}
      <h3>Unlocks</h3><p class="hint">Bought with funds. Taking anything in a tier opens the next, and brings the army another squad.</p><ol class="track">${tiers}</ol>`;
  }

  /** The count of a tab's units, which opens the list of them beside the menu. */
  private unitToggle(tab: Tab, name: string, count: number, detail: string): string {
    const open = this.units.has(tab);
    return `<button class="unit-toggle ${open ? 'open' : ''}" data-units="${tab}" aria-expanded="${open}"><span><b>${name}: ${count}</b><small>${detail}</small></span><em>${open ? '◂ Hide' : 'Show ▸'}</em></button>`;
  }

  /** Beside the menu, when asked for: what each of the tab's units is doing. */
  private flyout(): string {
    if (!this.units.has(this.tab)) return '';
    if (this.tab === 'cure') return this.scientistList();
    if (this.tab === 'army') return this.squadList();
    return '';
  }

  private heading(tab: Tab, title: string): string {
    return `<button class="list-head open" data-units="${tab}" aria-label="Hide the list"><span>${title}</span><b>×</b></button>`;
  }

  /** Every scientist: those out, where they are going and how far through sampling; then those ready at each hospital. */
  private scientistList(): string {
    const w = this.sim.world;
    const out = w.scientists.list.filter((s) => !s.dead);
    const head = this.heading('cure', `Scientists · ${scientistsLeft(w)}`);
    const ready = Object.entries(w.scientists.ready)
      .filter(([, n]) => n > 0)
      .map(([lab, n]) => {
        const where = Number(lab) >= 0 ? w.city.shelters[Number(lab)] : null;
        const at = where ? { x: w.grid.centreX(where.doors[0]), y: w.grid.centreY(where.doors[0]) } : w.city.hq;
        return `<div class="card squad-card idle-card" data-fly="${at.x},${at.y}"><div class="card-row"><span class="muted">${n} ready at ${esc(where?.name ?? 'the command post')}</span></div></div>`;
      })
      .join('');
    const none = out.length === 0 ? '<p class="hint">None out. Send one from a sick home\'s card.</p>' : '';
    return `${head}${none}${out
      .map((s, k) => {
        const base = s.lab >= 0 ? w.city.shelters[s.lab]?.name ?? 'hospital' : 'the command post';
        const home = w.city.homes[s.stops[Math.min(s.stop, s.stops.length - 1)]];
        const stops = s.stops.length > 1 ? ` · stop ${Math.min(s.stop + 1, s.stops.length)} of ${s.stops.length}` : '';
        const doing =
          s.phase === 'back'
            ? `bringing samples from ${s.taken.length} ${s.taken.length === 1 ? 'home' : 'homes'} back to ${base} for testing`
            : s.phase === 'sampling'
              ? `taking samples ${w.places.describe(home.x, home.y)}: ${percent(Math.min(1, (w.t - s.from) / Math.max(0.01, s.until - s.from)))}`
              : `driving to a home ${w.places.describe(home.x, home.y)}`;
        return `<div class="card squad-card scientist-card ${this.selection.scientist === s.id ? 'picked' : ''}" data-fly="${s.x},${s.y}" data-scientist="${s.id}">
          <div class="card-head"><b>Scientist ${k + 1}</b><span class="muted">${esc(base)}</span></div>
          <div class="card-row"><span class="muted">${esc(doing)}${stops}</span></div></div>`;
      })
      .join('')}${ready}${this.waiting('scientist')}`;
  }

  /** What waits for a unit to come free, first in first, each with prioritise, to the front and cancel. */
  private waiting(unit: Unit): string {
    const w = this.sim.world;
    const line = queueOf(w, unit);
    if (line.length === 0) return '';
    const rows = line
      .map((q, k) => {
        const at = jobAt(w, q.job);
        const cost = jobCost(w, q.job);
        const data = esc(JSON.stringify(q.job));
        return `<div class="card squad-card queued-card" data-fly="${at.x},${at.y}">
          <div class="card-head"><b>${k + 1}. ${esc(describeJob(w, q.job))}</b>${cost ? `<span class="${q.unpaid && w.measures.funds < cost ? 'danger' : 'muted'}">${cost}</span>` : ''}</div>
          ${q.unpaid && w.measures.funds < cost ? '<div class="card-row"><span class="danger">Waiting for funds</span></div>' : ''}
          <div class="card-row behaviours"><button class="mini" data-prioritise="${data}" data-tip="Send it now, re-routing the ${unit} busy longest">Prioritise</button>${k > 0 ? `<button class="mini" data-queue-first="${q.id}" data-tip="Next to go when one is free">To front</button>` : ''}<button class="mini" data-unqueue="${q.id}">Cancel</button></div></div>`;
      })
      .join('');
    return `<h4 class="list-sub">Waiting · ${line.length}</h4>${rows}`;
  }

  /** Every squad in the field, what it is doing, and how it should behave. */
  private squadList(): string {
    const w = this.sim.world;
    const squads = w.squads.list.filter((s) => !s.dead);
    const max = SQUADS.hp * (isUnlocked(w, 'armour') ? ARMY.armourHp : 1);
    const head = this.heading('army', `Squads · ${maxSquads(w)}`);
    const ready = squadsReady(w) ? `<div class="card squad-card idle-card" data-fly="${w.city.hq.x},${w.city.hq.y}"><div class="card-row"><span class="muted">${squadsReady(w)} ready at the command post</span></div></div>` : '';
    const none = squads.length === 0 ? '<p class="hint">None in the field. Pick an order, then a district.</p>' : '';
    return `${head}${none}${squads
      .map((s, k) => {
        const mode = s.returning ? 'return' : s.hunt !== null ? 'hunt' : 'hold';
        const b = (m: Behaviour, name: string, tip: string) => `<button class="mini ${mode === m ? 'active' : ''}" data-behaviour="${m}" data-of="${s.id}" data-tip="${tip}">${name}</button>`;
        return `<div class="card squad-card ${this.selection.squads.has(s.id) ? 'picked' : ''}" data-squad="${s.id}">
          <div class="card-head"><b>Squad ${k + 1} · ${MEASURES.teams[s.team].name.toLowerCase()}</b><span>${Math.ceil(s.hp)}/${max} hp</span></div>
          <div class="card-row"><span class="muted">${esc(this.doing(s))}</span></div>
          <div class="card-row behaviours">${b('hunt', 'Hunt', 'Hunt the dead anywhere in the district it is in')}${b('hold', 'Hold here', 'Stay where it is and fire at whatever comes in range')}${b('return', 'Stand down', s.patrol !== null ? 'Back to the command post: the curfew or quarantine it patrols ends' : 'Back to the command post, freeing a place in the field')}</div></div>`;
      })
      .join('')}${ready}${this.waiting('squad')}`;
  }

  private doing(s: Squad): string {
    const w = this.sim.world;
    if (s.clear !== null) return 'on the way to clear a home';
    if (s.collect !== null) return 'on the way to take a household into quarantine';
    if (s.ward !== null) {
      const n = s.patients.length + s.carriers + s.household;
      return `driving ${n} ${n === 1 ? 'person' : 'people'} to quarantine at ${w.city.shelters[s.ward]?.name ?? 'hospital'}`;
    }
    if (s.returning) return 'standing down, heading back';
    if (s.patrol !== null) {
      const m = w.measures.byDistrict[s.patrol];
      return `${s.transit ? 'on the way to patrol' : 'patrolling'} ${w.city.districts[s.patrol].name} under its ${m.quarantine ? 'quarantine' : 'curfew'}`;
    }
    if (s.hunt !== null) return `${s.transit ? 'heading to' : 'hunting in'} ${w.city.districts[s.hunt].name}`;
    return s.transit ? 'on the move' : `holding ${w.places.describe(s.post.x, s.post.y)}`;
  }

  private virus(): string {
    const w = this.sim.world;
    const traits = w.virus.traits.length
      ? w.virus.traits.map((t) => `<li><b>${VIRUS.traits[t].name}</b><span>${esc(VIRUS.traits[t].effect)}</span></li>`).join('')
      : '<li class="faint">Not yet. It changes faster the more people carry it.</li>';
    const t = w.transport;
    const lines = t.lines
      .map((l, k) => {
        const s = t.stations[k];
        const how = s.mode === 'closed' ? (s.ignored ? 'closure ignored' : `closed, ${s.waiting.length} waiting`) : 'open';
        return `<li data-line="${k}" class="link ${this.selection.line === k ? 'picked' : ''}"><b>${esc(l.name)}</b><span>${l.kind === 'train' ? 'Trains' : l.kind === 'tube' ? 'Underground' : 'Buses'} in ${esc(w.city.districts[l.district].name)} · ${how} · ${s.departures} departures</span></li>`;
      })
      .join('');
    const resumed = `${t.arrived.toLocaleString()} people in and ${t.departed.toLocaleString()} out so far.`;
    return `<h3>Mutations · ${w.virus.traits.length}</h3>
      <div class="cure-bar"><span class="bar danger"><i style="width:${percent(mutationProgress(w))}"></i></span><span class="muted">next</span></div>
      <ul class="traits">${traits}</ul>
      <h3>In and out of the city</h3>
      <p class="muted">${resumed} Nobody coming in carries it; if anyone carrying it leaves, the city is lost. Pick a station to see who travels from where, and screen or close it.</p>
      <ul class="traits">${lines || '<li class="faint">No ways in</li>'}</ul>`;
  }
}

