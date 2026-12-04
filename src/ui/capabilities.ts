import { sectorClear } from '../sim/plans.ts';
import type { Sim } from '../sim/sim.ts';
import { openTier, UNLOCK_IDS, UNLOCKS, type UnlockGroup } from '../sim/unlocks.ts';
import type { Stance } from '../sim/world.ts';
import { esc } from './dom.ts';
import { sourceText } from './unlocktext.ts';

const REFRESH_MS = 500;
const GROUPS: { id: UnlockGroup; title: string }[] = [
  { id: 'build', title: 'Build' },
  { id: 'units', title: 'Units' },
  { id: 'command', title: 'Command' },
  { id: 'planning', title: 'Planning' },
  { id: 'passive', title: 'Standing capabilities' },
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

  constructor(root: HTMLElement, sim: Sim, onFocus: (x: number, y: number) => void) {
    this.root = root;
    this.sim = sim;
    root.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      const button = t.closest<HTMLButtonElement>('button');
      if (button?.dataset.close !== undefined) return this.toggle(false);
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

  toggle(open = !this.open): void {
    this.open = open;
    this.refreshedAt = 0;
    this.update();
  }

  update(): void {
    this.root.hidden = !this.open;
    if (!this.open) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const html = this.render();
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
    }
  }

  private render(): string {
    const w = this.sim.world;
    const held = UNLOCK_IDS.filter((id) => w.unlocks.has(id)).length;
    return `<header><div><span class="kicker">Capabilities</span><h2>${held} of ${UNLOCK_IDS.length} earned</h2></div>
        <button class="link" data-close data-tip="Close (K)">✕</button></header>
      <p class="hint">Secure buildings, earn standing, research, find equipment, meet the Minister's requests and pick doctrines at dawn to open up more.</p>
      ${this.plans()}
      ${GROUPS.map((g) => `<section><h3>${g.title}</h3><ul class="unlocks">${this.group(g.id)}</ul></section>`).join('')}`;
  }

  private group(group: UnlockGroup): string {
    const w = this.sim.world;
    const rank = (id: (typeof UNLOCK_IDS)[number]) => (w.unlocks.has(id) ? 2 : w.pendingUnlocks.has(id) ? 1 : 0);
    return UNLOCK_IDS.filter((id) => UNLOCKS[id].group === group)
      .sort((a, b) => rank(b) - rank(a) || UNLOCKS[a].tier - UNLOCKS[b].tier)
      .map((id) => {
        const u = UNLOCKS[id];
        if (w.unlocks.has(id)) return `<li class="held"><b>✓ ${esc(u.name)}</b><span>${esc(u.effect)}</span></li>`;
        if (w.pendingUnlocks.has(id)) return `<li class="pending"><b>◷ ${esc(u.name)}</b><span>${esc(u.effect)}</span><ul class="ways"><li>Earned: arrives at dawn on day ${u.tier}</li></ul></li>`;
        const later = u.tier > openTier(w) ? ` <small>from day ${u.tier}</small>` : '';
        const ways = u.sources
          .map((s) => {
            const t = sourceText(w, s);
            return `<li>${esc(t.text)}${t.progress !== undefined ? `<span class="progress"><i style="width:${Math.round(t.progress * 100)}%"></i></span>` : ''}</li>`;
          })
          .join('');
        return `<li class="locked"><b>🔒 ${esc(u.name)}${later}</b><span>${esc(u.effect)}</span><ul class="ways">${ways}</ul></li>`;
      })
      .join('');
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
