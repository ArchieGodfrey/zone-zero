import type { Sim } from '../../game/sim.ts';
import { lostShare } from '../../game/features/campaign/queries.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { workingLabs } from '../../game/features/cure/queries.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { cityIncome, testTeams, testTeamsFree } from '../../game/features/measures/queries.ts';
import { maxSquads, squadsReady } from '../../game/features/squads/queries.ts';
import { el, esc, percent, render } from '../dom.ts';

/** How long a new mutation stays called out. */
const CALLOUT_MS = 9000;
const REFRESH_MS = 250;
export const SPEEDS = [0, 1, 2, 4] as const;

/**
 * The controls along the top: game speed in the middle, and on the right how the run stands
 * against what ends it (the city lost), what you have to spend (funds, squads, test teams), and the cure.
 * The day and time are on the command menu.
 */
export class TopBar {
  private readonly sim: Sim;
  private refreshedAt = 0;
  speed: number = 1;
  onSpeed: (speed: number) => void = () => {};
  /** Clicking the cure readout opens the Cure tab. */
  onCure: () => void = () => {};
  /** Clicking a mutation's callout opens the Virus tab. */
  onVirus: () => void = () => {};
  private mutationsSeen = 0;
  private calloutUntil = 0;
  private readonly callout: HTMLElement;

  constructor(sim: Sim) {
    this.sim = sim;
    el('speed').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-speed]');
      if (b) this.onSpeed(Number(b.dataset.speed));
    });
    el('stats').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.stat.cure')) this.onCure();
      if ((e.target as HTMLElement).closest('.stat.virus')) this.onVirus();
    });
    this.callout = document.createElement('button');
    this.callout.className = 'game-ui mutation-callout';
    this.callout.hidden = true;
    this.callout.addEventListener('click', () => {
      this.callout.hidden = true;
      this.onVirus();
    });
    document.body.append(this.callout);
  }

  /** A new mutation is called out just under the mutations readout, for a while. */
  private showMutation(): void {
    const w = this.sim.world;
    const traits = w.virus.traits;
    if (traits.length === this.mutationsSeen) {
      if (!this.callout.hidden && performance.now() > this.calloutUntil) this.callout.hidden = true;
    } else {
      this.mutationsSeen = traits.length;
      const spec = VIRUS.traits[traits[traits.length - 1]];
      this.callout.innerHTML = `<span class="kicker">The virus has mutated</span><b>${esc(spec.name)}</b><span>${esc(spec.effect)}</span>`;
      this.callout.hidden = false;
      this.calloutUntil = performance.now() + CALLOUT_MS;
    }
    if (this.callout.hidden) return;
    const stat = el('stats').querySelector<HTMLElement>('.stat.virus');
    if (!stat) return;
    const r = stat.getBoundingClientRect();
    const width = this.callout.offsetWidth;
    this.callout.style.left = `${Math.max(10, Math.min(window.innerWidth - width - 10, r.left + r.width / 2 - width / 2))}px`;
    this.callout.style.top = `${r.bottom + 10}px`;
    this.callout.style.setProperty('--arrow-x', `${r.left + r.width / 2 - Math.max(10, Math.min(window.innerWidth - width - 10, r.left + r.width / 2 - width / 2))}px`);
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    for (const b of document.querySelectorAll<HTMLElement>('[data-speed]')) b.classList.toggle('active', Number(b.dataset.speed) === this.speed);
    const lost = lostShare(w);
    this.showMutation();
    render(
      el('stats'),
      `<div class="stat ${lost > CAMPAIGN.loseShare * 0.7 ? 'danger' : ''}" data-tip="People infected, turned or dead. At ${percent(CAMPAIGN.loseShare)} the city falls.">
        <b>${percent(lost)}</b><span>lost</span></div>
      <div class="stat ${testTeamsFree(w) === 0 ? 'warn' : ''}" data-tip="Test teams free. Testing a district takes one for as long as it runs; screening a departure takes one until it leaves."><b>${testTeamsFree(w)}/${testTeams(w)}</b><span>test teams</span></div>
      <div class="stat ${squadsReady(w) === 0 ? 'warn' : ''}" data-tip="Squads ready of the army's. Curfews and quarantines take squads to patrol, as do teams sent to homes and districts."><b>${squadsReady(w)}/${maxSquads(w)}</b><span>squads</span></div>
      <div class="stat" data-tip="Spent on measures and unlocks. Every district earns by its people times your authority there; measures and closed stations cut what it earns. Departures bring in a little too."><b>${Math.floor(w.measures.funds)}</b><span>funds · +${Math.round(cityIncome(w) * 60)}/min</span></div>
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
