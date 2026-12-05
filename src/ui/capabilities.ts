import { sectorClear } from '../sim/plans.ts';
import type { Sim } from '../sim/sim.ts';
import { depthOf, prerequisitesMet, UNLOCK_IDS, UNLOCKS, type UnlockGroup, type UnlockId } from '../sim/unlocks.ts';
import { SOURCE_ICON, svgIcon, UNLOCK_ICON } from './icons.ts';
import type { Stance } from '../sim/world.ts';
import { esc } from './dom.ts';
import { sourceText } from './unlocktext.ts';

const REFRESH_MS = 500;
/** Column headings: how far along a chain of prerequisites a capability sits. */
const STEPS = ['Basic', 'Advanced', 'Expert'];
const GROUP_ICON: Record<UnlockGroup, string> = {
  build: UNLOCK_ICON.fortifiedWall,
  units: UNLOCK_ICON.militia,
  command: UNLOCK_ICON.radio,
  planning: UNLOCK_ICON.contingency,
  passive: UNLOCK_ICON.watch,
};

const GROUPS: { id: UnlockGroup; title: string }[] = [
  { id: 'build', title: 'Build' },
  { id: 'units', title: 'Units' },
  { id: 'command', title: 'Command' },
  { id: 'planning', title: 'Planning' },
  { id: 'passive', title: 'Standing' },
];

/**
 * What the player can do and how to earn the rest: every unlock, earned or not, with progress
 * towards each way of earning it. Below that, the plans, sectors and corridors in force.
 */
export class CapabilitiesPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private html = '';
  private refreshedAt = 0;
  open = false;
  private view: 'tree' | 'plans' = 'tree';
  private focus: UnlockId | null = null;

  constructor(root: HTMLElement, sim: Sim, onFocus: (x: number, y: number) => void) {
    this.root = root;
    this.sim = sim;
    root.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      const button = t.closest<HTMLButtonElement>('button');
      if (button?.dataset.close !== undefined) return this.toggle(false);
      if (button?.dataset.view) {
        this.view = button.dataset.view as 'tree' | 'plans';
        this.refreshedAt = 0;
        return this.update();
      }
      const tile = t.closest<HTMLElement>('.tile');
      if (tile) {
        this.focus = tile.dataset.id as UnlockId;
        this.refreshedAt = 0;
        return this.update();
      }
      const id = Number(button?.dataset.id);
      if (button?.dataset.remove === 'plan') sim.removePlan(id);
      else if (button?.dataset.remove === 'sector') sim.removeSector(id);
      else if (button?.dataset.remove === 'corridor') sim.removeCorridor(id);
      else if (button?.dataset.stance) sim.setSectorStance(id, button.dataset.stance as Stance);
      else {
        const row = t.closest<HTMLElement>('[data-x]');
        if (row) onFocus(Number(row.dataset.x), Number(row.dataset.y));
        return;
      }
      this.refreshedAt = 0;
    });
  }

  /** The story drawer decides which tab shows; this asks it to open or fold this one. */
  onToggle: (open: boolean) => void = () => {};

  toggle(open = !this.open): void {
    this.onToggle(open);
  }

  /** Called by the drawer as its tab opens or closes. */
  setOpen(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    // Lines are measured from the laid-out tiles, so draw afresh once the panel is showing.
    this.html = '';
    this.refreshedAt = 0;
    this.update();
  }

  update(): void {
    if (!this.open) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const html = this.render();
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
      this.drawLinks();
    }
  }

  private render(): string {
    const w = this.sim.world;
    const held = UNLOCK_IDS.filter((id) => w.unlocks.has(id)).length;
    const tabs = `<nav class="tabs"><button data-view="tree" class="${this.view === 'tree' ? 'active' : ''}">Capabilities</button><button data-view="plans" class="${this.view === 'plans' ? 'active' : ''}">Plans in force (${w.plans.length + w.sectors.length + w.corridors.length})</button></nav>`;
    const body = this.view === 'plans' ? this.plans() : `${this.tree()}${this.detail()}`;
    return `<header><div><span class="kicker">Capabilities</span><h2>${held} of ${UNLOCK_IDS.length} earned</h2></div>
</header>${tabs}${body}`;
  }

  /** Roots on the left, what builds on them to the right; kinds of capability down. */
  private tree(): string {
    const head = `<div class="corner"></div>${STEPS.map((label) => `<div class="day">${label}</div>`).join('')}`;
    const rows = GROUPS.map((g) => {
      const cells = STEPS.map((_, depth) => `<div class="cell">${UNLOCK_IDS.filter((id) => UNLOCKS[id].group === g.id && depthOf(id) === depth).map((id) => this.tile(id)).join('')}</div>`).join('');
      return `<div class="group" data-tip="${esc(g.title)}">${svgIcon(GROUP_ICON[g.id])}<span>${g.title}</span></div>${cells}`;
    }).join('');
    return `<div class="tree"><svg class="links"></svg>${head}${rows}</div>
      <p class="legend"><span class="held">■ held</span><span class="pending">■ arriving</span><span class="open">■ earnable</span><span>■ later</span></p>`;
  }

  private state(id: UnlockId): 'held' | 'pending' | 'open' | 'later' {
    const w = this.sim.world;
    if (w.unlocks.has(id)) return 'held';
    if (w.pendingUnlocks.has(id)) return 'pending';
    return prerequisitesMet(w, id) ? 'open' : 'later';
  }

  private tile(id: UnlockId): string {
    const w = this.sim.world;
    const state = this.state(id);
    const progress = Math.max(0, ...UNLOCKS[id].sources.map((s) => sourceText(w, s, id).progress ?? 0));
    const ways = [...new Set(UNLOCKS[id].sources.map((s) => s.kind))]
      .slice(0, 3)
      .map((k) => svgIcon(SOURCE_ICON[k], 'src'))
      .join('');
    return `<button class="tile ${state}${this.focus === id ? ' focused' : ''}" data-id="${id}" style="--p:${state === 'held' ? 100 : Math.round(progress * 100)}" data-tip="${esc(UNLOCKS[id].name)}">
      ${svgIcon(UNLOCK_ICON[id])}<span class="ways">${ways}</span></button>`;
  }

  /** The focused tile: what it does, what it needs and how far along each way of earning it is. */
  private detail(): string {
    const id = this.focus;
    if (!id) return '<p class="hint">Tap a tile for what it does and how to earn it.</p>';
    const w = this.sim.world;
    const u = UNLOCKS[id];
    const state = this.state(id);
    const status = { held: 'Held', pending: 'Earned: arrives once its prerequisites are held', open: 'Can be earned now', later: 'Needs its prerequisites first' }[state];
    const needs = (u.requires ?? []).map((r) => `<li class="${w.unlocks.has(r) ? 'met' : ''}">${svgIcon(UNLOCK_ICON[r])} ${esc(UNLOCKS[r].name)}</li>`).join('');
    const ways = u.sources
      .map((src) => {
        const t = sourceText(w, src, id);
        return `<li>${svgIcon(SOURCE_ICON[src.kind], 'src')} ${esc(t.text)}${t.progress !== undefined ? `<span class="progress"><i style="width:${Math.round(t.progress * 100)}%"></i></span>` : ''}</li>`;
      })
      .join('');
    return `<section class="detail ${state}">
      <h3>${svgIcon(UNLOCK_ICON[id])} ${esc(u.name)} <small>${status}</small></h3>
      <p>${esc(u.effect)}</p>
      ${needs ? `<h4>Needs</h4><ul class="needs">${needs}</ul>` : ''}
      ${state === 'held' ? '' : `<h4>Earned by</h4><ul class="ways">${ways}</ul>`}
    </section>`;
  }

  /** Lines from each capability to the ones that build on it, drawn over the tree once laid out. */
  private drawLinks(): void {
    const tree = this.root.querySelector<HTMLElement>('.tree');
    const svg = tree?.querySelector('svg.links');
    if (!tree || !svg) return;
    const box = tree.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const at = (id: string) => {
      const r = tree.querySelector(`[data-id="${id}"]`)?.getBoundingClientRect();
      return r ? { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 } : null;
    };
    const w = this.sim.world;
    svg.innerHTML = UNLOCK_IDS.flatMap((id) =>
      (UNLOCKS[id].requires ?? []).map((req) => {
        const a = at(req);
        const b = at(id);
        if (!a || !b) return '';
        const mid = (a.x + b.x) / 2;
        return `<path class="${w.unlocks.has(req) ? 'met' : ''}" d="M${a.x},${a.y} C${mid},${a.y} ${mid},${b.y} ${b.x},${b.y}"/>`;
      }),
    ).join('');
  }

  private plans(): string {
    const w = this.sim.world;
    const rows: string[] = [];
    if (w.curfew) rows.push('<li><b>Night curfew</b> in force <span class="hint">(lift it from the Command tray)</span></li>');
    for (const p of w.plans) {
      const at = p.trigger.kind === 'threat' ? ` data-x="${p.trigger.x}" data-y="${p.trigger.y}"` : '';
      rows.push(`<li${at}><b>⚑</b> ${esc(p.label)} <button class="link" data-remove="plan" data-id="${p.id}" aria-label="Cancel">✕</button></li>`);
    }
    for (const s of w.sectors) {
      const c = sectorClear(w, s);
      const status = c.clear ? '<em class="good">clear</em>' : `<em class="warn">${c.seen} zombies seen${c.outbreaks ? `, ${c.outbreaks} outbreak${c.outbreaks > 1 ? 's' : ''}` : ''}</em>`;
      const stances = (['hunt', 'hold'] as Stance[])
        .map((st) => `<button class="${s.stance === st ? 'current' : ''}" data-stance="${st}" data-id="${s.id}">${st === 'hunt' ? 'Hunt' : 'Hold'}</button>`)
        .join('');
      rows.push(`<li data-x="${s.x}" data-y="${s.y}"><b>▦ ${esc(s.name)}</b> ${status} <span class="stances">${stances}</span>
        <button class="link" data-remove="sector" data-id="${s.id}" aria-label="Remove">✕</button></li>`);
    }
    for (const c of w.corridors) {
      const [x, y] = c.points[0];
      rows.push(`<li data-x="${x}" data-y="${y}"><b>⇢</b> Corridor from ${esc(w.places.describe(x, y))} <button class="link" data-remove="corridor" data-id="${c.id}" aria-label="Remove">✕</button></li>`);
    }
    return `<section><h3>Plans in force</h3>${rows.length ? `<ul class="plans">${rows.join('')}</ul>` : '<p class="hint">None yet. Contingency plans, fallback lines, sectors and corridors appear here.</p>'}</section>`;
  }
}
