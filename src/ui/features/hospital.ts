import type { Sim } from '../../game/sim.ts';
import { isLab, labCost, labStatus } from '../../game/features/cure/queries.ts';
import { heldAt, outbreakRisk } from '../../game/features/wards/queries.ts';
import { esc, pinAbove, render, scrolling } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

/**
 * A hospital's card, pinned over it: without a lab, the offer to open one and what it costs; with
 * one, how it is doing. Either way, a way through to the cure's progress.
 */
export class HospitalCard {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private refreshedAt = 0;
  onCure: () => void = () => {};

  constructor(root: HTMLElement, sim: Sim, selection: Selection) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const id = selection.hospital;
      if (!b || b.disabled || id === null) return;
      if (b.dataset.open !== undefined) sim.apply({ kind: 'open-lab', shelter: id });
      if (b.dataset.close !== undefined) selection.hospital = null;
      if (b.dataset.cure !== undefined) this.onCure();
      this.refreshedAt = 0;
    });
  }

  update(toScreen: (x: number, y: number) => { x: number; y: number }): void {
    const id = this.selection.hospital;
    this.root.hidden = id === null;
    if (id === null) return;
    const w = this.sim.world;
    const s = w.city.shelters[id];
    const now = performance.now();
    if (now - this.refreshedAt >= REFRESH_MS) {
      this.refreshedAt = now;
      const cost = labCost(w);
      let body: string;
      if (s.overrun) body = '<p class="danger"><b>Destroyed.</b> The dead overran it: no lab can work here again.</p>';
      else if (isLab(w, s)) {
        const stalled = labStatus(w, s);
        body = `<p class="${stalled ? 'danger' : 'good'}"><b>${stalled ? 'Lab stalled' : 'Lab working'}.</b> ${esc(stalled ?? 'Studying samples.')}</p>`;
      } else
        body = `<p>Open a lab here? Labs turn samples into a cure${w.cure.labs.length ? ', and more of them study faster' : ''}.</p>
          <div class="actions"><button class="primary" data-open ${w.measures.funds < cost ? 'disabled' : ''}>Open a lab · $${cost}</button><button data-close>Not now</button></div>${w.measures.funds < cost ? `<p class="danger"><b>Need $${Math.ceil(cost - w.measures.funds)} more.</b></p>` : ''}`;
      const held = heldAt(w, s);
      const tests = w.scientists.testing.filter((d) => d.lab === s.id).length;
      const staff = w.scientists.ready[s.id] ?? 0;
      const away = w.scientists.list.filter((x) => !x.dead && x.lab === s.id).length;
      const ward =
        (staff + away ? `<p class="muted">Scientists here: ${staff} free${away ? `, ${away} out` : ''}.</p>` : '') +
        (tests ? `<p class="muted">Testing samples from ${tests} ${tests === 1 ? 'home' : 'homes'}.</p>` : '') +
        (held ? `<p class="${outbreakRisk(w, s) > 0.2 ? 'danger' : 'warn'}"><b>${held} in quarantine.</b> Chance of an outbreak here in the next minute: ${Math.round(outbreakRisk(w, s) * 100)}%, and rising with every patient.</p>` : '');
      body = `${ward}${body}<button class="link-button" data-cure>View cure progress · ${Math.round(w.cure.research * 100)}% ▸</button>`;
      render(
        this.root,
        scrolling(`<header><h2>${esc(s.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
        <p class="muted">${esc(w.city.districts[s.district].name)}${w.cure.labs.length ? ` · ${w.cure.labs.length} lab${w.cure.labs.length === 1 ? '' : 's'} open` : ''}</p>${body}`),
      );
    }
    const door = s.doors[0];
    const p = toScreen(w.grid.centreX(door), w.grid.centreY(door));
    pinAbove(this.root, p.x, p.y);
  }
}
