import type { Sim } from '../../game/sim.ts';
import { lostShare } from '../../game/features/campaign/queries.ts';
import { CAMPAIGN } from '../../game/features/campaign/config.ts';
import { virusIdentified, workingLabs } from '../../game/features/cure/queries.ts';
import { VIRUS } from '../../game/features/virus/config.ts';
import { mutationProgress } from '../../game/features/virus/queries.ts';
import { cityIncome } from '../../game/features/measures/queries.ts';
import { el, esc, percent, render, wallet } from '../dom.ts';

/** How long a new mutation stays called out. */
const CALLOUT_MS = 9000;
/** The lab prompt, put away with no lab opened, comes back after this long. */
const LAB_PROMPT_AGAIN_MS = 20000;
const REFRESH_MS = 250;
export const SPEEDS = [0, 1, 2, 4] as const;

/**
 * The controls along the top: game speed in the middle, and on the right how the run stands
 * against what ends it (the city lost), what you have to spend, the virus, and the cure.
 * The day and time are on the command menu.
 */
export class TopBar {
  private readonly sim: Sim;
  private refreshedAt = 0;
  speed: number = 1;
  onSpeed: (speed: number) => void = () => {};
  /** Clicking the lab prompt takes you to a hospital to open one. */
  onOpenLab: () => void = () => {};
  /** Clicking the cure readout opens the Cure tab. */
  onCure: () => void = () => {};
  /** Clicking a mutation's callout opens the Virus tab. */
  onVirus: () => void = () => {};
  private mutationsSeen = 0;
  private samplesSeen = false;
  private lostSeen = false;
  private readonly lost: Callout;
  private readonly mutation: Callout;
  private readonly samples: Callout;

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
    this.mutation = new Callout('virus', () => this.onVirus());
    this.samples = new Callout(
      'cure',
      () => {
        if (this.sim.world.cure.labs.length > 0) return this.onCure();
        this.labPromptAt = performance.now() + LAB_PROMPT_AGAIN_MS;
        this.onOpenLab();
      },
      'good',
    );
    this.lost = new Callout('lost', () => {});
    // A run picked up after the first samples has nothing to call out.
    this.mutationsSeen = sim.world.virus.traits.length;
  }

  /** A new mutation is called out just under the mutations readout, for a while. */
  private showMutation(): void {
    const traits = this.sim.world.virus.traits;
    if (traits.length === this.mutationsSeen) return;
    this.mutationsSeen = traits.length;
    const spec = VIRUS.traits[traits[traits.length - 1]];
    this.mutation.show(`<span class="kicker">The virus has mutated</span><b>${esc(spec.name)}</b><span>${esc(spec.effect)}</span>`);
  }

  /** The first of the city lost for good, called out under the lost readout as it first appears. */
  private showFirstLost(lost: number): void {
    if (this.lostSeen || lost < 0.005) return;
    this.lostSeen = true;
    this.lost.show(`<span class="kicker">The first have turned</span><b>${percent(lost)} of the city lost</b><span>Everyone who turns or dies counts. At ${percent(CAMPAIGN.loseShare)}, the city falls.</span>`);
  }

  /** The first samples, called out under the cure readout as it first appears. */
  private showFirstSamples(): void {
    const w = this.sim.world;
    if (!virusIdentified(w)) return;
    // Until a lab is open the samples go nowhere: the note stays, and comes back a while after it is put away.
    if (w.cure.labs.length > 0) {
      if (this.samplesSeen) this.samples.hide();
      this.samplesSeen = false;
      return;
    }
    if (this.samples.shown || performance.now() < this.labPromptAt) return;
    this.samplesSeen = true;
    this.samples.show('<span class="kicker">The first samples are in</span><b>Open a lab</b><span>The virus is identified: districts can be tested. Samples wait until a hospital has a lab. Click here, or a red cross on the map.</span>', Infinity);
  }

  /** When the lab prompt, put away, comes back. */
  private labPromptAt = 0;

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    for (const b of document.querySelectorAll<HTMLElement>('[data-speed]')) b.classList.toggle('active', Number(b.dataset.speed) === this.speed);
    const lost = lostShare(w);
    wallet.funds = w.measures.funds;
    const stats = [
      lost >= 0.005
        ? `<div class="stat lost ${lost > CAMPAIGN.loseShare * 0.7 ? 'danger' : ''}" data-tip="People turned or dead. At ${percent(CAMPAIGN.loseShare)} the city falls."><b>${percent(lost)}</b><span>lost</span></div>`
        : '',
      `<div class="stat" data-tip="Spent on measures, units and unlocks. Every district earns by its people times your authority there; measures and closed stations cut what it earns. Departures bring in a little too."><b class="funds">$${Math.floor(w.measures.funds)}</b><span>funds · +$${Math.round(cityIncome(w) * 60)}/min</span></div>`,
      `<div class="stat virus ${w.virus.traits.length ? 'danger' : ''}" data-tip="${virusTip(w)}"><b>${w.virus.traits.length}</b><span>mutations</span><span class="bar"><i style="width:${percent(mutationProgress(w))}"></i></span></div>`,
      virusIdentified(w) ? `<div class="stat cure" data-tip="${cureTip(w)}"><b>${percent(w.cure.research)}</b><span>cure · ${Math.floor(w.cure.samples)} samples</span></div>` : '',
    ];
    render(el('stats'), stats.join(''));
    this.showMutation();
    this.showFirstSamples();
    this.showFirstLost(lost);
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

/** A note pointing up at one of the readouts, for a while; clicking it opens that readout's tab. */
class Callout {
  private readonly root: HTMLButtonElement;
  private readonly stat: string;
  private until = 0;

  constructor(stat: string, onOpen: () => void, tone = '') {
    this.stat = stat;
    this.root = document.createElement('button');
    this.root.className = `game-ui mutation-callout ${tone}`;
    this.root.hidden = true;
    this.root.addEventListener('click', () => {
      this.root.hidden = true;
      onOpen();
    });
    document.body.append(this.root);
    const place = () => {
      requestAnimationFrame(place);
      this.place();
    };
    requestAnimationFrame(place);
  }

  show(html: string, ms = CALLOUT_MS): void {
    this.root.innerHTML = html;
    this.root.hidden = false;
    this.until = performance.now() + ms;
  }

  hide(): void {
    this.root.hidden = true;
  }

  get shown(): boolean {
    return !this.root.hidden;
  }

  private place(): void {
    if (this.root.hidden) return;
    if (performance.now() > this.until) {
      this.root.hidden = true;
      return;
    }
    const stat = el('stats').querySelector<HTMLElement>(`.stat.${this.stat}`);
    if (!stat) return;
    const r = stat.getBoundingClientRect();
    const width = this.root.offsetWidth;
    const left = Math.max(10, Math.min(window.innerWidth - width - 10, r.left + r.width / 2 - width / 2));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${r.bottom + 10}px`;
    this.root.style.setProperty('--arrow-x', `${r.left + r.width / 2 - left}px`);
  }
}
