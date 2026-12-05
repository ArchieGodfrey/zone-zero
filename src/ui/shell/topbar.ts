import { clockText, dayIndex } from '../../game/core/clock.ts';
import type { Sim } from '../../game/sim.ts';
import { lostShare } from '../../game/features/campaign/queries.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { fundingCost } from '../../game/features/cure/queries.ts';
import { workingLabs } from '../../game/features/cure/queries.ts';
import { averageTrust } from '../../game/features/measures/queries.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { el, percent, render } from '../dom.ts';

const REFRESH_MS = 250;
export const SPEEDS = [0, 1, 2, 4] as const;

/**
 * The top bar: the clock and game speed, then how the run stands against what ends it (the city
 * lost, trust), what you have to spend (authority), and the cure.
 */
export class TopBar {
  private readonly sim: Sim;
  private refreshedAt = 0;
  speed: number = 1;
  onSpeed: (speed: number) => void = () => {};
  /** Clicking the cure readout jumps to a hospital. */
  onCure: () => void = () => {};

  constructor(sim: Sim) {
    this.sim = sim;
    el('speed').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-speed]');
      if (b) this.onSpeed(Number(b.dataset.speed));
    });
    el('fund').addEventListener('click', () => sim.apply({ kind: 'fund' }));
    el('stats').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.stat.cure')) this.onCure();
    });
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    el('clock').textContent = `Day ${dayIndex(w) + 1} · ${clockText(w)}`;
    for (const b of document.querySelectorAll<HTMLElement>('[data-speed]')) b.classList.toggle('active', Number(b.dataset.speed) === this.speed);
    const lost = lostShare(w);
    const trust = averageTrust(w);
    render(
      el('stats'),
      `<div class="stat ${lost > CAMPAIGN.loseShare * 0.7 ? 'danger' : ''}" data-tip="People infected, turned or dead. At ${percent(CAMPAIGN.loseShare)} the city falls.">
        <b>${percent(lost)}</b><span>lost</span></div>
      <div class="stat ${trust < 0.3 ? 'danger' : ''}" data-tip="Average trust across the districts. Measures work only as well as people trust you; below ${percent(CAMPAIGN.collapseTrust)}, order collapses.">
        <b>${percent(trust)}</b><span>trust</span></div>
      <div class="stat" data-tip="Spent on measures and research; earned faster when people trust you."><b>${Math.floor(w.measures.authority)}</b><span>authority</span></div>
      <div class="stat virus ${w.virus.traits.length ? 'danger' : ''}" data-tip="${virusTip(w)}">
        <b>${w.virus.traits.length}</b><span>mutations</span><span class="bar"><i style="width:${percent(mutationProgress(w))}"></i></span></div>
      <div class="stat cure" data-tip="${cureTip(w)}">
        <b>${percent(w.cure.research)}</b><span>cure · ${Math.floor(w.cure.samples)} samples</span></div>`,
    );
    const fund = el<HTMLButtonElement>('fund');
    fund.hidden = w.cure.research >= 1;
    fund.textContent = `Fund research · ${fundingCost(w)}`;
    fund.disabled = w.measures.authority < fundingCost(w) || w.cure.labs.length === 0;
  }
}

function cureTip(w: Sim['world']): string {
  if (w.cure.labs.length === 0) return 'No labs yet: click here to go to a hospital and open one. Labs turn samples into a cure.';
  const working = workingLabs(w).length;
  return `${working} of ${w.cure.labs.length} lab${w.cure.labs.length === 1 ? '' : 's'} working. Samples come from cases your testing isolates and the dead your squads put down; a lab stops while its district is out of control.`;
}

function virusTip(w: Sim['world']): string {
  const traits = w.virus.traits.map((t) => `${VIRUS.traits[t].name}: ${VIRUS.traits[t].effect}.`).join(' ');
  return `${traits || 'No mutations yet.'} The more people carry it, the sooner it changes again (${percent(mutationProgress(w))} of the way).`;
}
