import { rank } from '../sim/army.ts';
import { OBJECTIVES, objectiveStatus } from '../sim/objectives.ts';
import type { Sim } from '../sim/sim.ts';
import { dayClock, el, esc } from './dom.ts';
import { missionHtml } from './mission.ts';

const REFRESH_MS = 200;

const LOG_LINES = 14;
const LOG_COLLAPSED_KEY = 'zone-zero:log-collapsed';

/** The story panel (today's Minister's request, the Army) and the log box. */
export class Hud {
  private readonly sim: Sim;
  private refreshedAt = 0;
  private logSeq = -1;
  private missionHtml = '';

  constructor(sim: Sim, title: string, attribution: string, onFocus: (x: number, y: number) => void) {
    this.sim = sim;
    el('log').addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('li[data-x]');
      if (item) onFocus(Number(item.dataset.x), Number(item.dataset.y));
    });
    const logbox = el('logbox');
    logbox.classList.toggle('collapsed', localStorage.getItem(LOG_COLLAPSED_KEY) === '1');
    el('log-toggle').addEventListener('click', () => {
      const collapsed = logbox.classList.toggle('collapsed');
      localStorage.setItem(LOG_COLLAPSED_KEY, collapsed ? '1' : '0');
    });
    el('mission-body').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-mission="cure"]')) sim.releaseCure();
    });
    el('title').textContent = title;
    el('attribution').textContent = attribution;
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;

    const mission = missionHtml(this.sim);
    if (mission !== this.missionHtml) {
      this.missionHtml = mission;
      el('mission-body').innerHTML = mission;
    }

    const others = w.rivals.length + 1;
    el('liaison-summary').innerHTML = `Standing <b>${Math.floor(w.standing).toLocaleString()}</b> · priority <b>#${rank(w)}</b> of ${others}`;

    // While the briefing is up it shows the request itself.
    (el('objective').parentElement as HTMLElement).hidden = w.status === 'preparing';
    const objective = w.objective ? OBJECTIVES[w.objective] : null;
    const status = objectiveStatus(w);
    el('objective').innerHTML = objective
      ? `<b>${esc(objective.title)}</b> <em class="${status}">${status === 'failed' ? 'failed' : 'on track'}</em><br><span>${esc(objective.describe(w))}</span>`
      : '';

    if (w.events.latestSeq !== this.logSeq) {
      this.logSeq = w.events.latestSeq;
      el('log').innerHTML = w.events.entries
        .filter((e) => e.severity !== 'news')
        .slice(-LOG_LINES)
        .reverse()
        .map((e) => `<li class="${e.severity}"${e.x !== undefined ? ` data-x="${e.x}" data-y="${e.y}"` : ''}><time>${dayClock(e.t)}</time>${esc(e.text)}${e.count > 1 ? ` <b>×${e.count}</b>` : ''}</li>`)
        .join('');
    }
  }
}
