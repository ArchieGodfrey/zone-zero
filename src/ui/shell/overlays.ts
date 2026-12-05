import type { Sim } from '../../game/sim.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { everyone } from '../../game/features/campaign/queries.ts';
import { el, esc, percent } from '../dom.ts';
import { recordScore } from '../records.ts';

/** The briefing before the run, and the report when it ends. */
export class Overlays {
  private readonly sim: Sim;
  private ended = false;
  onRetry: () => void = () => {};
  onMenu: () => void = () => {};
  onBegin: () => void = () => {};

  constructor(sim: Sim, title: string, dailyKey: string | undefined) {
    this.sim = sim;
    const briefing = el('briefing');
    briefing.innerHTML = `<div class="card"><span class="kicker">${esc(title)}</span><h2>An outbreak</h2>
      <p>Someone has turned violent in <b>${esc(sim.world.city.districts[sim.world.infection.origin.district]?.name ?? 'the city')}</b>. There will be others nobody knows about yet, and the virus will change as it spreads.</p>
      <p>Click a district to see what is known about it and act there: <b>test</b> to find the infection, <b>curfew</b> and
      <b>quarantine</b> to slow it, <b>evacuate</b> people out of danger, and send <b>response teams</b> after the turned.
      Harsh measures cost people's trust, and measures only work as well as people trust you.</p>
      <p>Hospitals in districts under control research a <b>cure</b>. Get it out before the infection takes ${percent(CAMPAIGN.loseShare)} of the city.</p>
      <button class="primary" data-begin>Begin <kbd>Space</kbd></button></div>`;
    briefing.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-begin]')) this.begin();
    });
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
    el('briefing').hidden = true;
    this.onBegin();
  }

  update(): void {
    const w = this.sim.world;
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
