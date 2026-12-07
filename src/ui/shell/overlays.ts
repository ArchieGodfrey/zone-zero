import type { Sim } from '../../game/sim.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { everyone } from '../../game/features/campaign/queries.ts';
import { el, esc, percent } from '../dom.ts';
import { recordScore } from '../records.ts';

/** The briefing pinned over the first cases before the run, and the report when it ends. */
export class Overlays {
  private readonly sim: Sim;
  private ended = false;
  onRetry: () => void = () => {};
  onMenu: () => void = () => {};
  onBegin: () => void = () => {};

  constructor(sim: Sim, title: string, dailyKey: string | undefined) {
    this.sim = sim;
    const w = sim.world;
    const origin = w.infection.origin;
    const where = w.city.districts[origin.district]?.name ?? 'the city';
    el('brief-pop').innerHTML = `<span class="kicker">${esc(title)} · An outbreak</span>
      <p>People have fallen sick <b>${esc(w.places.describe(origin.x, origin.y))}</b>, in ${esc(where)}, with something nobody recognises. There will be others nobody knows about yet.</p>
      <p>Look around first: the districts, the stations, the hospitals. Get a cure out before it takes ${percent(CAMPAIGN.loseShare)} of the city.</p>
      <p class="muted">Press <b>Begin</b> at the bottom when you are ready.</p>`;
    el('begin').addEventListener('click', () => this.begin());
    el('end').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (b?.dataset.retry !== undefined) this.onRetry();
      if (b?.dataset.menu !== undefined) this.onMenu();
    });
    el('menu-toggle').addEventListener('click', () => (el('game-menu').hidden = !el('game-menu').hidden));
    el('game-menu').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (b?.dataset.retry !== undefined) this.onRetry();
      if (b?.dataset.menu !== undefined) this.onMenu();
      if (b?.dataset.close !== undefined) el('game-menu').hidden = true;
    });
    this.dailyKey = dailyKey;
  }

  private readonly dailyKey: string | undefined;

  begin(): void {
    if (this.sim.world.status !== 'briefing') return;
    this.sim.apply({ kind: 'begin' });
    el('brief-pop').hidden = true;
    el('begin').hidden = true;
    el('speed').hidden = false;
    this.onBegin();
  }

  /** Screen position of a point on the ground, for pinning the briefing over the first cases. */
  anchor: (x: number, y: number) => { x: number; y: number } = (x, y) => ({ x, y });

  update(): void {
    const w = this.sim.world;
    if (w.status === 'briefing') {
      const o = w.infection.origin;
      const p = this.anchor(o.x, o.y);
      const pop = el('brief-pop');
      pop.style.left = `${p.x}px`;
      pop.style.top = `${p.y}px`;
    }
    if (this.ended || (w.status !== 'won' && w.status !== 'lost')) return;
    this.ended = true;
    const record = recordScore(this.dailyKey, w.campaign.saved);
    const end = el('end');
    end.innerHTML = `<div class="card ${w.status}"><span class="kicker">${w.status === 'won' ? 'Contained' : 'Lost'}</span>
      <h2>${esc(w.campaign.outcome ?? '')}</h2>
      <p><b>${w.campaign.saved.toLocaleString()}</b> of ${everyone(w).toLocaleString()} people saved.${record.isNewBest ? ' A new best for today.' : ''}</p>
      <div class="actions"><button class="primary" data-retry>Try again</button><button data-menu>Menu</button></div></div>`;
    end.hidden = false;
  }
}
