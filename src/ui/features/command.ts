import { clockText, dayIndex } from '../../game/core/clock.ts';
import type { Sim } from '../../game/sim.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { knowsTurning, pendingMilestone, workingLabs } from '../../game/features/cure/queries.ts';
import type { BreakthroughId } from '../../game/features/cure/types.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { barricadeCost, evacueesLeft, fortifyTrust, isCutOff } from '../../game/features/measures/queries.ts';
import type { TeamId } from '../../game/features/measures/types.ts';
import { ARMY, SQUADS } from '../../game/features/squads/config.ts';
import { isUnlocked, maxSquads, squadsInField, squadsReady, tierOf, tierOpen, unlockCost } from '../../game/features/squads/queries.ts';
import { scientistsLeft, scientistsReady } from '../../game/features/scientists/queries.ts';
import type { Squad, UnlockId } from '../../game/features/squads/types.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { costs, esc, ICON, percent, render } from '../dom.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { describeJob, jobAt, jobCost, queueOf } from '../../game/features/dispatch/queries.ts';
import type { Unit } from '../../game/features/dispatch/types.ts';
import { onJobClick } from './jobs.ts';
import { onSquadOrder, squadButtons } from './orders.ts';
import type { Selection } from '../shell/selection.ts';
import type { Order, Placement } from '../shell/placement.ts';

const REFRESH_MS = 200;
export type Tab = 'cure' | 'army' | 'virus';
type Flyout = 'units' | 'tree';
const TABS: { id: Tab; name: string; key: string }[] = [
  { id: 'cure', name: 'Cure', key: '1' },
  { id: 'army', name: 'Army', key: '2' },
  { id: 'virus', name: 'Virus', key: '3' },
];
/** On foot is never worth it: the army sends cars, or helicopters once unlocked. */
const TEAMS: TeamId[] = ['car', 'heli'];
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
  /** What each tab has open beside the menu: its units (scientists, squads), or its tree. */
  private readonly flyouts = new Map<Tab, Flyout>();
  private refreshedAt = 0;
  private mutationsSeen = 0;
  private mutatedAt = -Infinity;
  onFly: (x: number, y: number) => void = () => {};
  onSquad: (id: number) => void = () => {};
  /** Picking a district from the Army tab's list; and going back to all of them. */
  onDistrict: (id: number) => void = () => {};
  onAllDistricts: () => void = () => {};
  /** Takes you to a hospital to open the first lab. */
  onOpenLab: () => void = () => {};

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

  get isOpen(): boolean {
    return !this.collapsed;
  }

  /** The tab in front while the menu is open, for the map's lens; null while folded away. */
  get lens(): Tab | null {
    return this.collapsed ? null : this.tab;
  }

  fold(): void {
    this.collapsed = true;
    this.refreshedAt = 0;
  }

  /** Brings a tab forward, opening the menu if it was folded away. */
  open(tab: Tab): void {
    this.tab = tab;
    this.collapsed = false;
    this.refreshedAt = 0;
  }

  private onClick(e: MouseEvent): void {
    if (onJobClick(this.sim, e.target as HTMLElement) || onSquadOrder(this.sim, this.placement, e.target as HTMLElement, () => this.open('army'))) {
      this.refreshedAt = 0;
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('button, [data-fly], [data-squad], [data-line], [data-scientist], [data-district]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const d = b.dataset;
    const w = this.sim.world;
    if (d.tab) this.tab = d.tab as Tab;
    if (d.open) this.open(d.open as Tab);
    if (d.fold !== undefined) this.collapsed = !this.collapsed;
    if (d.flyout) {
      const [t, kind] = d.flyout.split(':') as [Tab, Flyout];
      if (this.flyouts.get(t) === kind) this.flyouts.delete(t);
      else this.flyouts.set(t, kind);
    }
    if (d.order && this.selection.district !== null) {
      const district = this.selection.district;
      const [kind, team] = d.order.split(':');
      if (kind === 'team') {
        const job = { kind: 'team' as const, district, team: team as TeamId };
        this.sim.apply(squadsReady(w) === 0 ? { kind: 'queue', job } : job);
      } else this.sim.apply({ kind: kind as 'strike' | 'evacuate' | 'fortify', district });
    }
    const patrol = this.placement.order?.kind === 'patrol' ? this.placement.order : null;
    if (d.district && patrol) {
      this.sim.apply({ kind: 'hunt', squads: patrol.squads, district: Number(d.district) });
      this.placement.cancel();
    } else if (d.district) {
      this.selection.selectDistrict(Number(d.district));
      this.onDistrict(Number(d.district));
    }
    if (d.openLab !== undefined) this.onOpenLab();
    if (d.allDistricts !== undefined) {
      this.selection.clear();
      this.onAllDistricts();
    }
    if (d.pick) this.sim.apply({ kind: 'breakthrough', id: d.pick as BreakthroughId });
    if (d.unlock) this.sim.apply({ kind: 'unlock', id: d.unlock as UnlockId });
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
      const units: Partial<Record<Tab, string>> = {
        cure: `<small class="rail-count" data-tip="Scientists free of all">${ICON.scientist}${scientistsReady(w)}/${scientistsLeft(w)}</small>`,
        army: `<small class="rail-count" data-tip="Squads ready of all">${ICON.squad}${squadsReady(w)}/${maxSquads(w)}</small>`,
      };
      const rail = TABS.map((t) => `<button data-open="${t.id}" data-tip="${t.name} (key ${t.key})"><span>${t.name}</span>${units[t.id] ?? ''}${wants[t.id] ? '<i class="dot"></i>' : ''}</button>`).join('');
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
    this.side.classList.toggle('tree-side', this.flyouts.get(this.tab) === 'tree');
    if (out) render(this.side, out);
  }

  private cure(): string {
    const w = this.sim.world;
    const st = w.cure;
    const pending = pendingMilestone(w);
    const ticks = CURE.milestones.map((m) => `<i class="tick" style="left:${percent(m.at)}"></i>`).join('');
    const taken = st.picks.filter(Boolean).length;
    const next = CURE.milestones.find((m) => st.research < m.at);
    const tree = pending >= 0 ? '<b class="warn">A breakthrough to choose</b>' : `${taken} of ${CURE.milestones.length} chosen${next ? ` · next at ${percent(next.at)}` : ''}`;
    const scientists = `${scientistsReady(w)} ready · ${w.scientists.list.filter((s) => !s.dead).length} out${queueOf(w, 'scientist').length ? ` · <b class="warn">${queueOf(w, 'scientist').length} queued</b>` : ''}${w.scientists.lost ? ` · <b class="danger">${w.scientists.lost} lost</b>` : ''}`;
    const lab = st.announced && st.labs.length === 0 ? '<button class="measure wide primary-measure" data-open-lab><b>Open a lab</b><span>Samples are waiting: they go nowhere until a hospital has a lab. Takes you to one.</span><em>▸</em></button>' : '';
    return `${lab}${this.toggle('cure', 'tree', 'Breakthroughs', tree)}
      ${this.toggle('cure', 'units', `Scientists: ${scientistsLeft(w)}`, scientists)}
      <h3>Research</h3>
      <div class="cure-bar"><span class="bar"><i style="width:${percent(st.research)}"></i>${ticks}</span><b>${percent(st.research)}</b></div>
      <p class="muted">${Math.floor(st.samples)} samples waiting · ${workingLabs(w).length} of ${st.labs.length} labs working. Samples come from scientists sent to sick homes, cases testing isolates, and the dead put down.</p>
      <p class="muted">${st.research >= CURE.fieldProtocolAt ? '<b class="good">Field protocol:</b> free scientists go out to new reports by themselves.' : `At ${percent(CURE.fieldProtocolAt)} research, <b>Field protocol</b>: free scientists go out to new reports by themselves.`}</p>
      <p class="muted">Turn estimates: ${knowsTurning(w) ? '<b class="good">known</b> (open a sick home to see)' : `${Math.floor(st.studied)} of ${CURE.knowTurningAfter} samples studied`}</p>
      <p class="hint">More labs study faster: click a hospital on the map to open one.</p>`;
  }

  /** The breakthroughs: at each mark research reaches, one of two, the other gone for good. */
  private cureTree(): string {
    const w = this.sim.world;
    const st = w.cure;
    const pending = pendingMilestone(w);
    const tiers = CURE.milestones
      .map((m, k) => {
        const picked = st.picks[k];
        const reached = st.research >= m.at;
        const choosing = reached && k === pending;
        const [a, b] = (m.options as BreakthroughId[]).map((o) => {
          const spec = CURE.breakthroughs[o];
          const state = picked === o ? 'taken' : picked ? 'lost' : choosing ? 'open' : 'locked';
          const foot = picked === o ? '✓ Chosen' : picked ? 'Not chosen' : choosing ? 'Choose' : `At ${percent(m.at)}`;
          return `<button class="node ${state}" data-pick="${o}" ${choosing ? '' : 'disabled'}><b>${spec.name}</b><span>${esc(spec.effect)}</span><em>${foot}</em></button>`;
        });
        const state = picked ? 'done' : choosing ? 'now' : '';
        const note = picked ? 'Chosen' : choosing ? '<b class="accent">Reached: choose one</b>' : 'Choose one of the two';
        return `<section class="tier ${state}"><header><em>${percent(m.at)}</em><span>${note}</span></header><div class="tree-row choice">${a}<i class="or">or</i>${b}</div></section>`;
      })
      .join('');
    const cured = `<section class="tier ${st.research >= 1 ? 'done' : ''}"><header><em>100%</em><span>The cure</span></header><p class="hint">Rolls out to the worst-hit districts first.</p></section>`;
    return `${this.heading('cure', 'tree', 'Breakthroughs')}<p class="hint">At each mark research reaches, choose one of two. The other is gone for good.</p><div class="tree">${tiers}${cured}</div>`;
  }

  private army(): string {
    const w = this.sim.world;
    const auth = w.measures.funds;
    const full = squadsReady(w) === 0;
    const a = MEASURES.actions;
    if (this.placement.order?.kind === 'patrol') return this.armyFrame(this.districtList(true));
    const here = this.selection.district === null ? null : w.city.districts[this.selection.district];
    if (!here) return this.armyFrame(this.districtList());
    const teams = TEAMS.filter((t) => t !== 'heli' || isUnlocked(w, 'heli'))
      .map((t) => {
        const spec = MEASURES.teams[t];
        return `<button class="measure wide" data-order="team:${t}" ${!full && auth < spec.cost ? 'disabled' : ''}><b>${spec.name}</b><span>${full ? 'Queued till a squad is free' : esc(spec.blurb)}</span>${costs({ funds: spec.cost, squad: 1, short: full })}</button>`;
      })
      .join('');
    const walls = barricadeCost(w, here);
    const walled = walls.cells === 0 || isCutOff(w, here);
    const shut = fortifyTrust(w, here);
    const fortifyNote = walled ? '<small class="trust-cost">Already barricaded</small>' : shut.trapped > 0 ? `<small class="trust-cost">${shut.trapped.toLocaleString()} trapped inside; −${percent(shut.elsewhere)} authority everywhere else</small>` : '';
    const m = w.measures.byDistrict[here.id];
    const evacuate = m.evacuated
      ? `<button class="measure wide" disabled><b>${a.evacuate.name}</b><span>${m.evacuatingAt !== null ? `Under way: ${evacueesLeft(w, here).toLocaleString()} still to go. Standing measures wait until it is done.` : 'Done: it cannot be ordered again.'}</span></button>`
      : `<button class="measure wide" data-order="evacuate" ${auth < a.evacuate.cost ? 'disabled' : ''}><b>${a.evacuate.name}</b><span>${esc(a.evacuate.blurb)}. Once only, and it stops the standing measures while it runs.</span>${costs({ funds: a.evacuate.cost, authority: a.evacuate.trust, where: here.name })}</button>`;
    const incoming = w.measures.strikes.find((x) => x.district === here.id);
    const strike = !isUnlocked(w, 'strike')
      ? ''
      : incoming
        ? `<button class="measure wide" disabled><b>${a.strike.name}</b><span>Incoming: it lands in ${Math.max(0, Math.ceil(incoming.at - w.t))}s. Another can be called once it has.</span></button>`
        : `<button class="measure wide" data-order="strike" ${auth < a.strike.cost ? 'disabled' : ''}><b>${a.strike.name}</b><span>${esc(a.strike.blurb)}</span>${costs({ funds: a.strike.cost, authority: a.strike.trust, where: `${here.name}, if people die` })}</button>`;
    const orders = `${full ? '<p class="hint"><b class="warn">All squads are in the field: a squad ordered now is queued.</b></p>' : ''}
      <h4>Station a squad</h4>
      <p class="hint">It patrols ${esc(here.name)}, hunting the dead there.</p>
      <div class="measures one">${teams}</div>
      <div class="measures one">
        ${evacuate}
        ${strike}
        ${
          m.fortifying.length > 0
            ? `<button class="measure wide harsh" disabled><b>${a.fortify.name}</b><span>Going up: ${m.fortifying.length} lengths still to stand. Until it closes, people can still get out.</span></button>`
            : `<button class="measure wide harsh" data-order="fortify" ${walled || auth < walls.cost ? 'disabled' : ''}><b>${a.fortify.name}</b><span>${esc(a.fortify.blurb)}${fortifyNote}</span>${walled ? '' : costs({ funds: walls.cost, authority: shut.here, where: here.name })}</button>`
        }
      </div>`;
    return this.armyFrame(`<button class="back" data-all-districts>← All districts</button><h3>Orders in ${esc(here.name)}</h3>${orders}`);
  }

  /** The Army tab around its body: the unlocks and the squads, then orders. */
  private armyFrame(body: string): string {
    const w = this.sim.world;
    const auth = w.measures.funds;
    const affordable = UNLOCKS.filter((u) => {
      const c = unlockCost(w, u);
      return c !== null && tierOpen(w, tierOf(u)) && auth >= c;
    }).length;
    const taken = UNLOCKS.filter((u) => isUnlocked(w, u)).length;
    const tree = `${taken} of ${UNLOCKS.length} taken${affordable ? ` · <b class="accent">${affordable} affordable</b>` : ''}`;
    const squads = `${squadsReady(w)} ready · ${squadsInField(w)} in the field${queueOf(w, 'squad').length ? ` · <b class="warn">${queueOf(w, 'squad').length} queued</b>` : ''}${w.squads.lost ? ` · <b class="danger">${w.squads.lost} lost</b>` : ''}`;
    return `${this.toggle('army', 'tree', 'Unlocks', tree)}
      ${this.toggle('army', 'units', `Squads: ${maxSquads(w)}`, squads)}
      ${body}`;
  }

  /** With no district picked: every district, the worst off first, to pick one to give orders in. */
  private districtList(patrol = false): string {
    const w = this.sim.world;
    const rows = w.city.districts
      .map((d) => ({ d, r: reported(w, d), m: w.measures.byDistrict[d.id] }))
      .sort((a, b) => b.r.sick * 3 + b.r.unwell + b.r.turned * 5 - (a.r.sick * 3 + a.r.unwell + a.r.turned * 5) || a.d.name.localeCompare(b.d.name))
      .map(({ d, r, m }) => {
        const flags = [r.sick ? `<i class="count confirmed" data-tip="Confirmed sick">${ICON.infected}${r.sick}</i>` : '', r.unwell ? `<i class="count unwell" data-tip="Unwell, untested">${ICON.infected}${r.unwell}</i>` : ''].join('');
        const state = m.quarantine ? 'Quarantined' : m.curfew ? 'Curfew' : m.panicking ? 'Panic' : '';
        return `<li><button class="district-row ${patrol ? 'target' : ''}" data-district="${d.id}"><span>${esc(d.name)}${state ? ` <small class="muted">· ${state}</small>` : ''}</span><span class="flags">${flags}</span><span class="bar ${m.trust < MEASURES.unrestBelow ? 'danger' : ''}" data-tip="Authority ${percent(m.trust)}"><i style="width:${percent(m.trust)}"></i></span></button></li>`;
      })
      .join('');
    const head = patrol
      ? '<h3>Patrol</h3><p class="hint"><b class="accent">Pick a district for the squad to patrol</b>, here or on the map. Esc to cancel.</p>'
      : '<h3>Orders</h3><p class="hint">Select a district to enforce orders in.</p>';
    return `${head}<ul class="district-list">${rows}</ul>`;
  }

  /** The Army unlocks: bought with funds, as many as you like; anything in a tier opens the next. */
  private armyTree(): string {
    const w = this.sim.world;
    const auth = w.measures.funds;
    const tiers = ARMY.tiers
      .map((tier, k) => {
        const open = tierOpen(w, k);
        const nodes = (tier as UnlockId[])
          .map((u) => {
            const spec = ARMY.unlocks[u];
            const cost = unlockCost(w, u);
            const taken = isUnlocked(w, u);
            const repeat = u === 'extraSquad' && taken;
            const state = cost === null ? 'taken' : !open ? 'locked' : auth < cost ? 'short' : 'open';
            const foot = cost === null ? '✓ Taken' : !open ? `🔒 $${cost}` : `$${cost}${repeat ? ' · again' : ''}`;
            return `<button class="node ${state} ${taken ? 'owned' : ''}" data-unlock="${u}" ${state === 'open' ? '' : 'disabled'}><b>${spec.name}${repeat ? ` ✓` : ''}</b><span>${esc(spec.effect)}</span><em>${foot}</em></button>`;
          })
          .join('');
        const state = (tier as UnlockId[]).some((u) => isUnlocked(w, u)) ? 'done' : open ? 'now' : '';
        const note = open ? 'Take any or all' : `Opens when you take anything in tier ${['I', 'II', 'III'][k - 1]}`;
        return `<section class="tier ${state}"><header><em>${['I', 'II', 'III'][k]}</em><span>${note}</span></header><div class="tree-row">${nodes}</div></section>`;
      })
      .join('');
    return `${this.heading('army', 'tree', 'Unlocks')}<p class="hint">Bought with funds. Taking anything in a tier opens the next, and brings the army another squad.</p><div class="tree">${tiers}</div>`;
  }

  /** A line that opens something beside the menu: the tab's units, or its tree. */
  private toggle(tab: Tab, kind: Flyout, name: string, detail: string): string {
    const open = this.flyouts.get(tab) === kind;
    return `<button class="unit-toggle ${open ? 'open' : ''}" data-flyout="${tab}:${kind}" aria-expanded="${open}"><span><b>${name}</b><small>${detail}</small></span><em>${open ? '◂ Hide' : 'Show ▸'}</em></button>`;
  }

  /** Beside the menu, when asked for: what each of the tab's units is doing, or its tree. */
  private flyout(): string {
    const kind = this.flyouts.get(this.tab);
    if (!kind) return '';
    if (this.tab === 'cure') return kind === 'tree' ? this.cureTree() : this.scientistList();
    if (this.tab === 'army') return kind === 'tree' ? this.armyTree() : this.squadList();
    return '';
  }

  private heading(tab: Tab, kind: Flyout, title: string): string {
    return `<button class="list-head open" data-flyout="${tab}:${kind}" aria-label="Hide"><span>${title}</span><b>×</b></button>`;
  }

  /** Every scientist: those out, where they are going and how far through sampling; then those ready at each hospital. */
  private scientistList(): string {
    const w = this.sim.world;
    const out = w.scientists.list.filter((s) => !s.dead);
    const head = this.heading('cure', 'units', `Scientists · ${scientistsLeft(w)}`);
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
    const head = this.heading('army', 'units', `Squads · ${maxSquads(w)}`);
    const ready = squadsReady(w) ? `<div class="card squad-card idle-card" data-fly="${w.city.hq.x},${w.city.hq.y}"><div class="card-row"><span class="muted">${squadsReady(w)} ready at the command post</span></div></div>` : '';
    const none = squads.length === 0 ? '<p class="hint">None in the field. Pick an order, then a district.</p>' : '';
    return `${head}${none}${squads
      .map((s, k) => {
        return `<div class="card squad-card ${this.selection.squads.has(s.id) ? 'picked' : ''}" data-squad="${s.id}">
          <div class="card-head"><b>Squad ${k + 1} · ${MEASURES.teams[s.team].name.toLowerCase()}</b><span>${Math.ceil(s.hp)}/${max} hp</span></div>
          <div class="card-row"><span class="muted">${esc(this.doing(s))}</span></div>
          <div class="card-row behaviours">${squadButtons([s], this.placement)}</div></div>`;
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
    if (s.returning) return s.parked ? 'back to its vehicle, then to HQ' : 'going back to HQ';
    if (s.walk) return `heading ${w.places.describe(s.post.x, s.post.y)}, then patrolling`;
    if (s.siren) return `sounding a siren ${w.places.describe(s.x, s.y)}`;
    if (s.parked && s.hunt !== null) return 'walking back to its vehicle to patrol';
    if (s.patrol !== null) {
      const m = w.measures.byDistrict[s.patrol];
      return `${s.transit ? 'on the way to patrol' : 'patrolling'} ${w.city.districts[s.patrol].name} under its ${m.quarantine ? 'quarantine' : 'curfew'}`;
    }
    if (s.hunt !== null) return `${s.transit ? 'heading to' : 'patrolling'} ${w.city.districts[s.hunt].name}`;
    return s.transit ? 'on the move' : `holding ${w.places.describe(s.post.x, s.post.y)}`;
  }

  private virus(): string {
    const w = this.sim.world;
    const traits = w.virus.traits.length
      ? w.virus.traits.map((t) => `<li><b>${VIRUS.traits[t].name}</b><span>${esc(VIRUS.traits[t].effect)}</span></li>`).join('')
      : '<li class="faint">Not yet. It changes faster the more people carry it.</li>';
    return `<h3>Mutations · ${w.virus.traits.length}</h3>
      <div class="cure-bar"><span class="bar danger"><i style="width:${percent(mutationProgress(w))}"></i></span><span class="muted">next</span></div>
      <ul class="traits">${traits}</ul>`;
  }
}

