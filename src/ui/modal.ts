import { CAMPAIGN } from '../sim/config.ts';
import { saved, score } from '../sim/director.ts';
import { PERKS } from '../sim/perks.ts';
import type { Sim } from '../sim/sim.ts';
import { RESOURCES } from '../sim/types.ts';
import { MUTATIONS } from '../sim/virus.ts';
import { esc, resourceIcon } from './dom.ts';

const WIN_TITLE = { relief: 'The city held', eradicate: 'Infection eradicated', cure: 'The cure worked' } as const;

export interface RunRecord {
  best?: number;
  isNewBest: boolean;
}

export interface ModalCallbacks {
  onRunEnded: (score: number) => RunRecord;
  onRetry: () => void;
  onMenu: () => void;
}

/** The end-of-run report: where the detailed numbers live. */
export class Modal {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly callbacks: ModalCallbacks;
  private shown = false;
  /** The day a won run went endless, for the report when it finally ends. */
  private endlessFrom = -1;

  constructor(root: HTMLElement, sim: Sim, callbacks: ModalCallbacks) {
    this.root = root;
    this.sim = sim;
    this.callbacks = callbacks;
    root.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (button?.dataset.action === 'retry') callbacks.onRetry();
      else if (button?.dataset.action === 'menu') callbacks.onMenu();
      else if (button?.dataset.action === 'endless' && sim.goEndless()) {
        this.shown = false;
        this.endlessFrom = sim.world.stage;
        root.hidden = true;
      }
    });
  }

  update(): void {
    const w = this.sim.world;
    const over = w.status === 'won' || w.status === 'lost';
    if (!over || this.shown) {
      this.root.hidden = !this.shown;
      return;
    }
    this.shown = true;
    this.root.hidden = false;
    const final = score(w);
    const record = this.callbacks.onRunEnded(final);
    const won = w.status === 'won';
    const title = won ? WIN_TITLE[w.winRoute ?? 'relief'] : w.endless ? 'The city finally fell' : 'Containment failed';
    const summary = won
      ? w.winRoute === 'eradicate'
        ? `Eradicated on day ${w.stage + 1}.`
        : w.winRoute === 'cure'
          ? `The cure was released on day ${w.stage + 1}.`
          : `You held until the relief column arrived on day ${CAMPAIGN.reliefDay}.`
      : w.endless
        ? `After winning, you held on for ${w.stage - this.endlessFrom} more day${w.stage - this.endlessFrom === 1 ? '' : 's'}, until day ${w.stage + 1}.`
        : `The response failed on day ${w.stage + 1}.`;
    const s = w.stats;
    const gathered = RESOURCES.map((r) => `${resourceIcon(r)}${Math.round(s.gathered[r])}`).join(' ');
    this.root.innerHTML = `
      <div class="card">
        <span class="kicker">${won ? 'Incident closed' : 'Public inquiry'}</span>
        <h2 class="${won ? 'good' : 'danger'}">${title}</h2>
        <p>${summary}
          ${w.mutations.length ? `The virus mutated: ${w.mutations.map((m) => MUTATIONS[m].name).join(', ')}.` : ''}
          ${w.perks.length ? `Commendations: ${w.perks.map((p) => esc(PERKS[p].name)).join(', ')}.` : ''}</p>
        <dl class="report">
          <dt>People saved</dt><dd><b>${saved(w).toLocaleString()}</b> of ${w.startPopulation.toLocaleString()}</dd>
          <dt>Evacuated · quarantined at checkpoints</dt><dd>${s.evacuated} · ${s.quarantined}</dd>
          <dt>Infected · cured · turned</dt><dd>${s.bitten} · ${s.cured} · ${s.turned}</dd>
          <dt>Zombies sighted · destroyed</dt><dd>${s.sighted} · ${s.kills}</dd>
          <dt>Homes broken into · shelters lost · squads lost</dt><dd>${s.homesBreached} · ${s.sheltersOverrun} · ${s.squadsLost}</dd>
          <dt>Breaches of the cordon</dt><dd>${s.breaches}</dd>
          <dt>Finds collected · survivors found</dt><dd>${s.findsCollected} · ${s.survivorsFound}</dd>
          <dt>Civilians killed by air strikes</dt><dd>${s.strikeCasualties}</dd>
          <dt>Peak panic · standing</dt><dd>${Math.round(s.peakPanic)} · ${Math.round(w.standing)}</dd>
          <dt>Minister's requests met</dt><dd>${w.objectivesMet}</dd>
          <dt>Supplies gathered</dt><dd class="gathered">${gathered}</dd>
        </dl>
        <p class="score">Score <b>${final.toLocaleString()}</b>${record.isNewBest ? ' · new best!' : record.best !== undefined ? ` · best ${record.best.toLocaleString()}` : ''}</p>
        <p class="hint">Every run is deterministic: the same scenario and the same orders at the same moments play out identically. Try a different approach to the same night.</p>
        <div class="actions">
          ${won ? '<button class="primary" data-action="endless" data-tip="Carry on in the same city with no win conditions left: see how long you can hold.">Keep going (endless)</button>' : ''}
          <button class="${won ? '' : 'primary'}" data-action="retry">Retry the scenario</button>
          <button data-action="menu">Main menu</button>
        </div>
      </div>`;
  }
}
