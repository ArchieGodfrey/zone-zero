import type { Sim } from '../../game/sim.ts';
import { lostShare } from '../../game/features/campaign/queries.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { workingLabs } from '../../game/features/cure/queries.ts';
import { averageTrust } from '../../game/features/measures/queries.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { TESTING } from '../../game/features/testing/config.ts';
import { el, percent, render } from '../dom.ts';

const REFRESH_MS = 250;
export const SPEEDS = [0, 1, 2, 4] as const;

/**
 * The controls along the top: game speed in the middle, and on the right how the run stands
 * against what ends it (the city lost, trust), what you have to spend (authority), and the cure.
 * The day and time are on the command menu.
 */
export class TopBar {
  private readonly sim: Sim;
  private refreshedAt = 0;
  speed: number = 1;
  onSpeed: (speed: number) => void = () => {};
  /** Clicking the cure readout opens the Cure tab. */
  onCure: () => void = () => {};

  constructor(sim: Sim) {
    this.sim = sim;
    el('speed').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-speed]');
      if (b) this.onSpeed(Number(b.dataset.speed));
    });
    el('stats').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.stat.cure')) this.onCure();
    });
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    for (const b of document.querySelectorAll<HTMLElement>('[data-speed]')) b.classList.toggle('active', Number(b.dataset.speed) === this.speed);
    const lost = lostShare(w);
    const trust = averageTrust(w);
    render(
      el('stats'),
      `<div class="stat ${lost > CAMPAIGN.loseShare * 0.7 ? 'danger' : ''}" data-tip="People infected, turned or dead. At ${percent(CAMPAIGN.loseShare)} the city falls.">
        <b>${percent(lost)}</b><span>lost</span></div>
      <div class="stat ${trust < 0.3 ? 'danger' : ''}" data-tip="Average trust across the districts. Measures work only as well as people trust you; below ${percent(CAMPAIGN.collapseTrust)}, order collapses.">
        <b>${percent(trust)}</b><span>trust</span></div>
      <div class="stat" data-tip="Spent on measures and research; earned faster when people trust you, and by every train and bus that runs."><b>${Math.floor(w.measures.authority)}</b><span>authority</span></div>
      <div class="stat ${w.testing.kits < 5 ? 'danger' : ''}" data-tip="Test kits, shared by test centres, the booths on the roads and screening at stations. More come in all the time, up to ${TESTING.kits.max}."><b>${Math.floor(w.testing.kits)}</b><span>test kits</span></div>
      <div class="stat virus ${w.virus.traits.length ? 'danger' : ''}" data-tip="${virusTip(w)}">
        <b>${w.virus.traits.length}</b><span>mutations</span><span class="bar"><i style="width:${percent(mutationProgress(w))}"></i></span></div>
      <div class="stat cure" data-tip="${cureTip(w)}">
        <b>${percent(w.cure.research)}</b><span>cure · ${Math.floor(w.cure.samples)} samples</span></div>`,
    );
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
