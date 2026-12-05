import { clockText, dayIndex } from '../../game/core/clock.ts';
import type { Sim } from '../../game/sim.ts';
import type { Shelter } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { fundingCost, isLab, knowsTurning, labStatus, pendingMilestone, workingLabs } from '../../game/features/cure/queries.ts';
import type { BreakthroughId } from '../../game/features/cure/types.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { fortifyCost } from '../../game/features/measures/queries.ts';
import type { TeamId } from '../../game/features/measures/types.ts';
import { ARMY } from '../../game/features/squads/config.ts';
import { experience, isUnlocked, maxSquads, squadsInField, unlockCost } from '../../game/features/squads/queries.ts';
import type { Squad, UnlockId } from '../../game/features/squads/types.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { esc, percent, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;
export type Tab = 'cure' | 'army' | 'virus';
const TABS: { id: Tab; name: string; key: string }[] = [
  { id: 'cure', name: 'Cure', key: '1' },
  { id: 'army', name: 'Army', key: '2' },
  { id: 'virus', name: 'Virus', key: '3' },
];
const TEAMS: TeamId[] = ['foot', 'car', 'heli'];
const UNLOCKS: UnlockId[] = ['heli', 'armour', 'strike', 'extraSquad'];
/** A mutation is news for this long. */
const FRESH_MUTATION_S = 60;

/**
 * The command menu on the left: the city's name and the time, then one tab for each effort that
 * runs across the whole city. Cure: labs, research and the breakthroughs it brings. Army: squads in
 * the field, orders for the selected district, and what field experience unlocks. Virus: what it
 * has become, and what comes in from outside. A dot on a tab means something there wants you.
 */
export class CommandPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private readonly title: string;
  private tab: Tab = 'cure';
  private collapsed = false;
  /** A hospital to bring into view in the Cure tab. */
  private focusHospital: number | null = null;
  private refreshedAt = 0;
  private mutationsSeen = 0;
  private mutatedAt = -Infinity;
  onFly: (x: number, y: number) => void = () => {};
  onSquad: (id: number) => void = () => {};

  constructor(root: HTMLElement, sim: Sim, selection: Selection, title: string) {
    this.root = root;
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

  /** Brings a tab forward, opening the menu if it was folded away; a hospital to show in the Cure tab. */
  open(tab: Tab, hospital: number | null = null): void {
    this.tab = tab;
    this.collapsed = false;
    this.focusHospital = hospital;
    this.refreshedAt = 0;
  }

  private onClick(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button, [data-fly], [data-squad]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const d = b.dataset;
    const w = this.sim.world;
    const district = this.selection.district;
    if (d.tab) this.tab = d.tab as Tab;
    if (d.fold !== undefined) this.collapsed = !this.collapsed;
    if (d.pick) this.sim.apply({ kind: 'breakthrough', id: d.pick as BreakthroughId });
    if (d.fund !== undefined) this.sim.apply({ kind: 'fund' });
    if (d.lab) this.sim.apply({ kind: 'open-lab', shelter: Number(d.lab) });
    if (d.board) this.sim.apply({ kind: 'board-up', shelter: Number(d.board) });
    if (d.unlock) this.sim.apply({ kind: 'unlock', id: d.unlock as UnlockId });
    if (d.team && district !== null) this.sim.apply({ kind: 'team', district, team: d.team as TeamId });
    if ((d.order === 'evacuate' || d.order === 'fortify' || d.order === 'strike') && district !== null) this.sim.apply({ kind: d.order, district });
    if (d.fly) {
      const [x, y] = d.fly.split(',').map(Number);
      this.onFly(x, y);
    }
    if (d.squad) {
      const s = w.squads.list.find((q) => q.id === Number(d.squad));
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
        return c !== null && experience(w) >= c;
      }),
      virus: w.t - this.mutatedAt < FRESH_MUTATION_S && this.mutationsSeen > 0,
    };
    const tabs = TABS.map(
      (t) => `<button data-tab="${t.id}" class="${this.tab === t.id ? 'active' : ''}" data-tip="Key ${t.key}">${t.name}${wants[t.id] ? '<i class="dot"></i>' : ''}</button>`,
    ).join('');
    const body = this.collapsed ? '' : this.tab === 'cure' ? this.cure() : this.tab === 'army' ? this.army() : this.virus();
    render(
      this.root,
      `<header><div><h2>${esc(this.title)}</h2><span class="muted">Day ${dayIndex(w) + 1} · ${clockText(w)}</span></div>
        <button class="close" data-fold aria-label="${this.collapsed ? 'Open' : 'Fold away'}">${this.collapsed ? '▸' : '▾'}</button></header>
      <nav class="tabs big">${tabs}</nav>${body}`,
    );
    if (this.focusHospital !== null && this.tab === 'cure') {
      this.root.querySelector(`[data-hospital="${this.focusHospital}"]`)?.scrollIntoView({ block: 'nearest' });
      this.focusHospital = null;
    }
  }

  private cure(): string {
    const w = this.sim.world;
    const st = w.cure;
    const auth = w.measures.authority;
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
    const hospitals = w.city.shelters.filter((s) => s.kind === 'hospital');
    const labs = hospitals.map((s) => this.lab(s)).join('');
    return `<div class="cure-bar"><span class="bar"><i style="width:${percent(st.research)}"></i>${ticks}</span><b>${percent(st.research)}</b></div>
      <p class="muted">${Math.floor(st.samples)} samples waiting · ${workingLabs(w).length} of ${st.labs.length} labs working. Samples come from scientists sent to sick homes, cases testing isolates, and the dead put down.</p>
      <p class="muted">Turn estimates: ${knowsTurning(w) ? '<b class="good">known</b> (open a sick home to see)' : `${Math.floor(st.studied)} of ${CURE.knowTurningAfter} samples studied`}</p>
      <h3>Breakthroughs</h3>
      <ol class="track">${track}<li class="${st.research >= 1 ? 'done' : ''}"><em>100%</em><div><b>The cure</b><span>Rolls out to the worst-hit districts first</span></div></li></ol>
      ${st.research < 1 ? `<button class="measure wide" data-fund ${auth < fundingCost(w) || st.labs.length === 0 ? 'disabled' : ''}><b>Fund research</b><span>${st.labs.length ? `A jump of ${percent(CURE.fund.gain)}; each round costs more` : 'Open a lab first'}</span><em>${fundingCost(w)}</em></button>` : ''}
      <h3>Hospitals</h3>${labs || '<p class="muted">No hospitals on this map: samples cannot be studied.</p>'}`;
  }

  private lab(s: Shelter): string {
    const w = this.sim.world;
    const auth = w.measures.authority;
    const lab = isLab(w, s);
    const stalled = lab ? labStatus(w, s) : null;
    const status = s.overrun ? '<span class="danger">Overrun</span>' : lab ? (stalled ? `<span class="danger">Stalled: ${esc(stalled)}</span>` : '<span class="good">Lab working</span>') : '<span class="faint">No lab</span>';
    const door = s.doors[0];
    const at = `${w.grid.centreX(door)},${w.grid.centreY(door)}`;
    const actions = s.overrun
      ? ''
      : `${lab ? '' : `<button class="mini" data-lab="${s.id}" ${auth < CURE.openLab.cost ? 'disabled' : ''}>Open a lab · ${CURE.openLab.cost}</button>`}
        <button class="mini" data-board="${s.id}" ${auth < MEASURES.hospitalBoardUp ? 'disabled' : ''} data-tip="Its doors hold out twice as long">Board up · ${MEASURES.hospitalBoardUp}</button>`;
    return `<div class="card ${this.selection.hospital === s.id ? 'picked' : ''}" data-hospital="${s.id}">
      <div class="card-head"><b data-fly="${at}" class="link">${esc(s.name)}</b><span>${esc(w.city.districts[s.district].name)}</span></div>
      <div class="card-row">${status}<span class="muted">doors ${Math.ceil(s.hp)}/${s.maxHp}</span></div>
      <div class="card-row">${actions}</div></div>`;
  }

  private army(): string {
    const w = this.sim.world;
    const auth = w.measures.authority;
    const xp = experience(w);
    const squads = w.squads.list.filter((s) => !s.dead);
    const list = squads.length
      ? squads.map((s) => `<li data-squad="${s.id}" class="link">${MEASURES.teams[s.team].name} · ${esc(this.doing(s))}<span class="muted"> · ${Math.ceil(s.hp)} hp</span></li>`).join('')
      : '<li class="faint">None in the field</li>';
    const id = this.selection.district;
    const full = squadsInField(w) >= maxSquads(w);
    let orders: string;
    if (id === null) orders = '<p class="muted">Select a district (or click one of the dead) to give orders there.</p>';
    else {
      const d = w.city.districts[id];
      const a = MEASURES.actions;
      const f = fortifyCost(w, d);
      const teams = TEAMS.map((t) => {
        const spec = MEASURES.teams[t];
        const locked = t === 'heli' && !isUnlocked(w, 'heli');
        return `<button class="measure" data-team="${t}" ${locked || full || auth < spec.cost ? 'disabled' : ''} data-tip="${esc(spec.blurb)}"><b>${spec.name}</b><span>${locked ? 'Locked' : esc(spec.blurb)}</span><em>${locked ? '🔒' : spec.cost}</em></button>`;
      }).join('');
      orders = `<h3>Orders for ${esc(d.name)}</h3>
        <p class="hint">Station a squad there: it hunts the dead anywhere in the district, and waits for them if there are none yet. You pay for how fast it gets there.${full ? ' <b class="warn">All squads are in the field.</b>' : ''}</p>
        <div class="measures three">${teams}</div>
        <div class="measures one">
          <button class="measure wide" data-order="strike" ${!isUnlocked(w, 'strike') || auth < a.strike.cost ? 'disabled' : ''}><b>${a.strike.name}${isUnlocked(w, 'strike') ? '' : ' 🔒'}</b><span>${esc(a.strike.blurb)}<small class="trust-cost">Trust −${percent(a.strike.trust)} at once if people die</small></span><em>${a.strike.cost}</em></button>
          <button class="measure wide" data-order="evacuate" ${auth < a.evacuate.cost ? 'disabled' : ''}><b>${a.evacuate.name}</b><span>${esc(a.evacuate.blurb)}<small class="trust-cost">Trust −${percent(a.evacuate.trust)} at once</small></span><em>${a.evacuate.cost}</em></button>
          <button class="measure wide" data-order="fortify" ${f.homes === 0 || auth < f.cost ? 'disabled' : ''}><b>${a.fortify.name}</b><span>${esc(a.fortify.blurb)} (${f.homes} homes)</span><em>${f.cost}</em></button>
        </div>`;
    }
    const unlocks = UNLOCKS.map((u) => {
      const spec = ARMY.unlocks[u];
      const cost = unlockCost(w, u);
      const done = cost === null;
      return `<li class="${done ? 'done' : ''}"><div><b>${spec.name}${done ? ' ✓' : ''}</b><span>${esc(spec.effect)}</span></div>
        ${done ? '' : `<button class="mini" data-unlock="${u}" ${xp < (cost as number) ? 'disabled' : ''}>${cost} exp</button>`}</li>`;
    }).join('');
    return `<p class="muted"><b class="accent">${xp}</b> field experience: one for each of the dead put down.</p>
      <h3>In the field · ${squadsInField(w)} of ${maxSquads(w)}</h3><ul class="squad-list">${list}</ul>
      ${orders}
      <h3>Unlocks</h3><ul class="unlocks">${unlocks}</ul>`;
  }

  private doing(s: Squad): string {
    const w = this.sim.world;
    if (s.clear !== null) return 'on the way to clear a home';
    if (s.hunt !== null) return `${s.transit ? 'heading to' : 'stationed in'} ${w.city.districts[s.hunt].name}`;
    return s.transit ? 'on the move' : `holding ${w.places.describe(s.post.x, s.post.y)}`;
  }

  private virus(): string {
    const w = this.sim.world;
    const traits = w.virus.traits.length
      ? w.virus.traits.map((t) => `<li><b>${VIRUS.traits[t].name}</b><span>${esc(VIRUS.traits[t].effect)}</span></li>`).join('')
      : '<li class="faint">Not yet. It changes faster the more people carry it.</li>';
    const t = w.transport;
    const lines = t.lines
      .map((l) => `<li data-fly="${l.stop.x},${l.stop.y}" class="link"><b>${esc(l.kind === 'bus' ? capital(l.name) : `${l.name} station`)}</b><span>${l.kind === 'train' ? 'Trains' : l.kind === 'tube' ? 'Underground' : 'Buses'} into ${esc(w.city.districts[l.district].name)}</span></li>`)
      .join('');
    return `<h3>Mutations · ${w.virus.traits.length}</h3>
      <div class="cure-bar"><span class="bar danger"><i style="width:${percent(mutationProgress(w))}"></i></span><span class="muted">next</span></div>
      <ul class="traits">${traits}</ul>
      <h3>From outside</h3>
      <p class="muted">${t.arrivals} trains and buses so far, ${t.arrived.toLocaleString()} people. Some carry it without knowing, more as time goes on: test the districts they come into.</p>
      <ul class="traits">${lines || '<li class="faint">No ways in</li>'}</ul>`;
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
