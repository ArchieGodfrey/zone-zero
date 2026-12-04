import { DIRECTIVE_LABEL } from '../sim/directives.ts';
import { OBJECTIVES, objectiveStatus } from '../sim/objectives.ts';
import type { Sim } from '../sim/sim.ts';
import { DIRECTIVES, type Directive } from '../sim/types.ts';
import { dayClock, el, esc } from './dom.ts';

const REFRESH_MS = 200;

const DIRECTIVE_TIP: Record<Directive, string> = {
  stay: 'Stay at home: calm and cheap. Homes are quiet, so zombies only notice them up close, but they are weak if attacked.',
  shelter: 'Go to shelter: people walk to the nearest open shelter. Shelters can be defended but need rations. Raises panic a little.',
  evacuate: 'Evacuate: people leave through the cordon (or your checkpoints). Safe for them, but raises panic, and carriers who slip out count as breaches.',
};
const LOG_LINES = 14;
const LOG_COLLAPSED_KEY = 'zone-zero:log-collapsed';

/** The left panel (zone-wide directive, today's Minister's request) and the log box below it. */
export class Hud {
  private readonly sim: Sim;
  private refreshedAt = 0;
  private logSeq = -1;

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
    el('title').textContent = title;
    el('attribution').textContent = attribution;
    el('zone-directive').innerHTML = DIRECTIVES.map((d) => `<button data-directive="${d}" data-tip="${DIRECTIVE_TIP[d]}">${DIRECTIVE_LABEL[d]}</button>`).join('');
    el('zone-directive').addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (button?.dataset.directive) sim.setZoneDirective(button.dataset.directive as Directive);
    });
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;

    for (const b of el('zone-directive').querySelectorAll<HTMLButtonElement>('button')) {
      b.classList.toggle('active', b.dataset.directive === w.zoneDirective);
    }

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
