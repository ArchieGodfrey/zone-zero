import type { Sim } from '../../game/sim.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { everyone } from '../../game/features/campaign/queries.ts';
import { scientistsLeft } from '../../game/features/scientists/queries.ts';
import { el, esc, percent } from '../dom.ts';
import { recordScore } from '../records.ts';

/** The briefing pinned over the city before the run, and the report when it ends. */
export class Overlays {
  private readonly sim: Sim;
  private ended = false;
  onRetry: () => void = () => {};
  onMenu: () => void = () => {};
  onBegin: () => void = () => {};

  constructor(sim: Sim, title: string, dailyKey: string | undefined) {
    this.sim = sim;
    const w = sim.world;
    const n = w.infection.reported.length;
    const stations = w.transport.lines.length;
    el('brief-pop').innerHTML = `<span class="kicker">${esc(title)} · An outbreak</span>
      <p><b>${n} households</b> across the city have called in sick with something nobody recognises. Only one of them has it, and there will be others nobody knows about yet.</p>
      <p>Send scientists to take samples (the <b>?</b> over each home): the hospital tests them. You have only ${scientistsLeft(this.sim.world)}, each out until they are back, so plan their rounds. Once a case is confirmed, send a team to take it into quarantine before it turns. Get a cure out before it takes ${percent(CAMPAIGN.loseShare)} of the city.</p>
      <p>People leave the city by ${stations === 1 ? 'one station' : `${stations} stations`}, flashing on the map. <b>If anyone carrying the virus gets out, the city is lost:</b> click each and screen its passengers before the first departure.</p>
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

  /** Screen position of a point on the ground, for pinning the briefing over the city. */
  anchor: (x: number, y: number) => { x: number; y: number } = (x, y) => ({ x, y });

  update(): void {
    const w = this.sim.world;
    if (w.status === 'briefing') {
      const p = this.anchor(w.map.size / 2, w.map.size / 2);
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
