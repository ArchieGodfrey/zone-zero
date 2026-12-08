import { clockText, dayIndex } from '../../game/core/clock.ts';
import type { Sim } from '../../game/sim.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { knowsTurning, pendingMilestone, workingLabs } from '../../game/features/cure/queries.ts';
import type { BreakthroughId } from '../../game/features/cure/types.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import type { TeamId } from '../../game/features/measures/types.ts';
import { ARMY, SQUADS } from '../../game/features/squads/config.ts';
import { experience, isUnlocked, maxSquads, squadsInField, squadsReady, tierOpen, unlockCost } from '../../game/features/squads/queries.ts';
import { scientistsLeft, scientistsReady } from '../../game/features/scientists/queries.ts';
import type { Behaviour, Squad, UnlockId } from '../../game/features/squads/types.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { esc, percent, render } from '../dom.ts';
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
  /** Lists beside the menu folded down to their heading. */
  private readonly folded = new Set<string>();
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
    const b = (e.target as HTMLElement).closest<HTMLElement>('button, [data-fly], [data-squad], [data-line]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const d = b.dataset;
    const w = this.sim.world;
    if (d.tab) this.tab = d.tab as Tab;
    if (d.open) this.open(d.open as Tab);
    if (d.fold !== undefined) this.collapsed = !this.collapsed;
    if (d.foldList) {
      if (this.folded.has(d.foldList)) this.folded.delete(d.foldList);
      else this.folded.add(d.foldList);
    }
    if (d.pick) this.sim.apply({ kind: 'breakthrough', id: d.pick as BreakthroughId });
    if (d.unlock) this.sim.apply({ kind: 'unlock', id: d.unlock as UnlockId });
    if (d.behaviour) this.sim.apply({ kind: 'behaviour', squad: Number(d.of), mode: d.behaviour as Behaviour });
    if (d.arm) this.placement.arm(d.arm.startsWith('team:') ? { kind: 'team', team: d.arm.slice(5) as TeamId } : ({ kind: d.arm } as Order));
    if (d.fly) {
      const [x, y] = d.fly.split(',').map(Number);
      this.onFly(x, y);
    }
    // A scientist on their way: open the home they are going to, which shows the way they are taking.
    if (d.home) this.selection.selectHome(Number(d.home));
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
        return c !== null && experience(w) >= c;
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
      <p class="muted">Scientists: <b>${scientistsReady(w)}</b> free of ${scientistsLeft(w)}${w.scientists.lost ? `, <b class="danger">${w.scientists.lost} lost</b>` : ''}. Each is out from when they are sent until they are back with the samples.</p>
      <p class="muted">Turn estimates: ${knowsTurning(w) ? '<b class="good">known</b> (open a sick home to see)' : `${Math.floor(st.studied)} of ${CURE.knowTurningAfter} samples studied`}</p>
      <h3>Breakthroughs</h3>
      <ol class="track">${track}<li class="${st.research >= 1 ? 'done' : ''}"><em>100%</em><div><b>The cure</b><span>Rolls out to the worst-hit districts first</span></div></li></ol>
      <p class="hint">More labs study faster: click a hospital on the map to open one.</p>`;
  }

  private army(): string {
    const w = this.sim.world;
    const auth = w.measures.authority;
    const xp = experience(w);
    const full = squadsReady(w) === 0;
    const a = MEASURES.actions;
    const armed = (o: Order) => (this.placement.armed(o) ? 'pressed' : '');
    const teams = TEAMS.map((t) => {
      const spec = MEASURES.teams[t];
      const locked = t === 'heli' && !isUnlocked(w, 'heli');
      return `<button class="measure ${armed({ kind: 'team', team: t })}" data-arm="team:${t}" ${locked || full || auth < spec.cost ? 'disabled' : ''} data-tip="${esc(spec.blurb)}"><b>${spec.name}</b><span>${locked ? 'Locked' : esc(spec.blurb)}</span><em>${locked ? '🔒' : spec.cost}</em></button>`;
    }).join('');
    const orders = `<h3>Orders</h3>
      <p class="hint">Pick an order, then click a district on the map (a spot, for a siren).${full ? ' <b class="warn">All squads are in the field.</b>' : ''}</p>
      <h4>Station a squad</h4>
      <p class="hint">It hunts the dead anywhere in the district, and waits for them if there are none yet. You pay for how fast it gets there.</p>
      <div class="measures three">${teams}</div>
      <div class="measures one">
        <button class="measure wide ${armed({ kind: 'strike' })}" data-arm="strike" ${!isUnlocked(w, 'strike') || auth < a.strike.cost ? 'disabled' : ''}><b>${a.strike.name}${isUnlocked(w, 'strike') ? '' : ' 🔒'}</b><span>${esc(a.strike.blurb)}<small class="trust-cost">Trust −${percent(a.strike.trust)} at once if people die</small></span><em>${a.strike.cost}</em></button>
        <button class="measure wide ${armed({ kind: 'evacuate' })}" data-arm="evacuate" ${auth < a.evacuate.cost ? 'disabled' : ''}><b>${a.evacuate.name}</b><span>${esc(a.evacuate.blurb)}<small class="trust-cost">Trust −${percent(a.evacuate.trust)} at once</small></span><em>${a.evacuate.cost}</em></button>
        <button class="measure wide ${armed({ kind: 'siren' })}" data-arm="siren" ${auth < a.siren.cost ? 'disabled' : ''}><b>${a.siren.name}</b><span>${esc(a.siren.blurb)}</span><em>${a.siren.cost}</em></button>
        <button class="measure wide harsh ${armed({ kind: 'fortify' })}" data-arm="fortify"><b>${a.fortify.name}</b><span>${esc(a.fortify.blurb)}<small class="trust-cost">Trust falls hard for everyone shut inside, and a little everywhere</small></span><em>By length</em></button>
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
            const label = cost === null ? '✓ Taken' : !open ? '🔒' : `${cost} exp${repeat ? ' · again' : ''}`;
            return `<button class="measure pick ${taken ? 'on' : ''}" data-unlock="${u}" ${cost === null || !open || xp < cost ? 'disabled' : ''}><b>${spec.name}${taken ? ' ✓' : ''}</b><span>${esc(spec.effect)}</span><em>${label}</em></button>`;
          })
          .join('');
        const state = (tier as UnlockId[]).some((u) => isUnlocked(w, u)) ? 'done' : open ? 'now' : '';
        return `<li class="${state}"><em>${['I', 'II', 'III'][k]}</em><div>${open ? '' : '<span class="faint">Take anything in the tier above to open these</span>'}<div class="measures two">${nodes}</div></div></li>`;
      })
      .join('');
    return `<p class="muted"><b class="accent">${xp}</b> field experience: one for each of the dead put down.</p>
      <p class="muted">The army has <b>${maxSquads(w)}</b> squads: ${squadsInField(w)} in the field${squadsInField(w) ? ' (listed beside this menu)' : ''}, ${squadsReady(w)} ready${w.squads.lost ? `, <b class="danger">${w.squads.lost} lost for good</b>` : ''}. Quarantine and terminate teams are squads too. Each tier of unlocks reached brings another.</p>
      ${orders}
      <h3>Unlocks</h3><ol class="track">${tiers}</ol>`;
  }

  /** Beside the menu: everyone out in the city, squads and scientists, each list folding to its heading. */
  private flyout(): string {
    const w = this.sim.world;
    const squads = w.squads.list.some((s) => !s.dead) ? this.squadList() : '';
    const scientists = w.scientists.list.some((s) => !s.dead) ? this.scientistList() : '';
    return squads + scientists;
  }

  private heading(key: string, title: string): string {
    const open = !this.folded.has(key);
    return `<button class="list-head ${open ? 'open' : ''}" data-fold-list="${key}" aria-expanded="${open}"><span>${title}</span><b>${open ? '▾' : '▸'}</b></button>`;
  }

  /** Every scientist out: where they are going, how far through sampling, and what they bring back. */
  private scientistList(): string {
    const w = this.sim.world;
    const out = w.scientists.list.filter((s) => !s.dead);
    const head = this.heading('scientists', `Scientists out · ${out.length} of ${scientistsLeft(w)}`);
    if (this.folded.has('scientists')) return head;
    return `${head}${out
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
        return `<div class="card squad-card scientist-card ${this.selection.home === home.id ? 'picked' : ''}" data-fly="${s.x},${s.y}" data-home="${s.phase === 'back' ? '' : home.id}">
          <div class="card-head"><b>Scientist ${k + 1}</b></div>
          <div class="card-row"><span class="muted">${esc(doing)}${stops}</span></div></div>`;
      })
      .join('')}`;
  }

  /** Every squad in the field, what it is doing, and how it should behave. */
  private squadList(): string {
    const w = this.sim.world;
    const squads = w.squads.list.filter((s) => !s.dead);
    const max = SQUADS.hp * (isUnlocked(w, 'armour') ? ARMY.armourHp : 1);
    const head = this.heading('squads', `Squads out · ${squads.length} of ${maxSquads(w)}`);
    if (this.folded.has('squads')) return head;
    return `${head}${squads
      .map((s, k) => {
        const mode = s.returning ? 'return' : s.hunt !== null ? 'hunt' : 'hold';
        const b = (m: Behaviour, name: string, tip: string) => `<button class="mini ${mode === m ? 'active' : ''}" data-behaviour="${m}" data-of="${s.id}" data-tip="${tip}">${name}</button>`;
        return `<div class="card squad-card ${this.selection.squads.has(s.id) ? 'picked' : ''}" data-squad="${s.id}">
          <div class="card-head"><b>Squad ${k + 1} · ${MEASURES.teams[s.team].name.toLowerCase()}</b><span>${Math.ceil(s.hp)}/${max} hp</span></div>
          <div class="card-row"><span class="muted">${esc(this.doing(s))}</span></div>
          <div class="card-row behaviours">${b('hunt', 'Hunt', 'Hunt the dead anywhere in the district it is in')}${b('hold', 'Hold here', 'Stay where it is and fire at whatever comes in range')}${b('return', 'Stand down', 'Back to the command post, freeing a place in the field')}</div></div>`;
      })
      .join('')}`;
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
        const how = s.mode === 'screen' ? 'screening' : s.mode === 'closed' ? (s.ignored ? 'closure ignored' : 'closed') : 'open';
        return `<li data-line="${k}" class="link ${this.selection.line === k ? 'picked' : ''}"><b>${esc(l.name)}</b><span>${l.kind === 'train' ? 'Trains' : l.kind === 'tube' ? 'Underground' : 'Buses'} in ${esc(w.city.districts[l.district].name)} · ${how} · ${s.departures} departures</span></li>`;
      })
      .join('');
    const resumed = t.resumeAt === null ? 'Suspended while the illness is investigated.' : t.resumeAt > w.t ? 'Running again in a moment.' : `${t.arrived.toLocaleString()} people in and ${t.departed.toLocaleString()} out so far.`;
    return `<h3>Mutations · ${w.virus.traits.length}</h3>
      <div class="cure-bar"><span class="bar danger"><i style="width:${percent(mutationProgress(w))}"></i></span><span class="muted">next</span></div>
      <ul class="traits">${traits}</ul>
      <h3>In and out of the city</h3>
      <p class="muted">${resumed} Nobody coming in carries it; if anyone carrying it leaves, the city is lost. Pick a station to see who travels from where, and screen or close it.</p>
      <ul class="traits">${lines || '<li class="faint">No ways in</li>'}</ul>`;
  }
}

