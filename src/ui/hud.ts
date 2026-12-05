import { reliefDay } from '../sim/councils.ts';
import { OBJECTIVES, objectiveStatus } from '../sim/objectives.ts';
import type { Sim } from '../sim/sim.ts';
import { dayClock, el, esc } from './dom.ts';
import { missionHtml, missionMiniHtml } from './mission.ts';

const REFRESH_MS = 200;

const LOG_LINES = 14;

/** The story panel (today's brief, the Army) and the log box. */
export class Hud {
  private readonly sim: Sim;
  private refreshedAt = 0;
  private logSeq = -1;
  private missionHtml = '';
  private miniHtml = '';

  constructor(sim: Sim, title: string, attribution: string, onFocus: (x: number, y: number) => void) {
    this.sim = sim;
    el('log').addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('li[data-x]');
      if (item) onFocus(Number(item.dataset.x), Number(item.dataset.y));
    });
    el('mission-body').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-mission="cure"]')) sim.releaseCure();
      const at = t.closest<HTMLElement>('[data-x]');
      if (at) onFocus(Number(at.dataset.x), Number(at.dataset.y));
    });
    el('title').textContent = title;
    el('attribution').textContent = attribution;
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;

    const mini = missionMiniHtml(this.sim);
    if (mini !== this.miniHtml) {
      this.miniHtml = mini;
      el('mission-mini').innerHTML = mini;
    }
    const mission = missionHtml(this.sim);
    if (mission !== this.missionHtml) {
      this.missionHtml = mission;
      el('mission-body').innerHTML = mission;
    }

    const favour = w.councils.reduce((n, c) => n + c.favour, 0);
    el('liaison-summary').innerHTML = `Authority <b>${Math.floor(w.authority).toLocaleString()}</b> · council favour <b>${favour}</b> · relief on day <b>${reliefDay(w)}</b>`;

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
