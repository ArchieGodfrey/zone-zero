import type { Sim } from '../../game/sim.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { fundingCost, isLab, labStatus } from '../../game/features/cure/queries.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { esc, percent, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

/** A hospital: where the cure is made. Its own panel, apart from its district. */
export class HospitalPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim, selection: Selection) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const id = selection.hospital;
      if (!b || b.disabled || id === null) return;
      if (b.dataset.lab !== undefined) sim.apply({ kind: 'open-lab', shelter: id });
      if (b.dataset.fund !== undefined) sim.apply({ kind: 'fund' });
      if (b.dataset.board !== undefined) sim.apply({ kind: 'board-up', shelter: id });
      if (b.dataset.close !== undefined) selection.clear();
      this.refreshedAt = 0;
    });
  }

  update(): void {
    const id = this.selection.hospital;
    this.root.hidden = id === null;
    if (id === null) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    const s = w.city.shelters[id];
    const auth = w.measures.authority;
    const lab = isLab(w, s);
    const status = lab ? labStatus(w, s) : null;
    const body = s.overrun
      ? '<p class="danger"><b>Overrun.</b> Nothing more can be done here.</p>'
      : lab
        ? `<p class="${status ? 'danger' : 'good'}"><b>Lab ${status ? 'stalled' : 'working'}.</b> ${esc(status ?? 'Studying samples.')}</p>
          <button class="measure wide" data-fund ${auth < fundingCost(w) || w.cure.research >= 1 ? 'disabled' : ''}><b>Fund research</b><span>Spend authority for a jump in research. Each round costs more.</span><em>${fundingCost(w)}</em></button>`
        : `<p>No lab here yet. A lab turns <b>samples</b> into the cure: cases your testing isolates and the dead your squads put down.</p>
          <button class="measure wide primary-measure" data-lab ${auth < CURE.openLab.cost ? 'disabled' : ''}><b>Open a lab</b><span>Works while this district is under control</span><em>${CURE.openLab.cost}</em></button>`;
    render(
      this.root,
      `<header><h2>${esc(s.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <dl>
        <dt>Cure</dt><dd><span class="bar"><i style="width:${percent(w.cure.research)}"></i></span> ${percent(w.cure.research)}</dd>
        <dt>Samples waiting</dt><dd>${Math.floor(w.cure.samples)}</dd>
        <dt>Labs open</dt><dd>${w.cure.labs.length}</dd>
        <dt>Doors</dt><dd>${s.overrun ? 'Broken' : `${Math.ceil(s.hp)} / ${s.maxHp}`}</dd>
      </dl>
      <div class="measures one">${body}
        ${s.overrun ? '' : `<button class="measure wide" data-board ${auth < MEASURES.hospitalBoardUp ? 'disabled' : ''}><b>Board up</b><span>The doors hold out twice as long</span><em>${MEASURES.hospitalBoardUp}</em></button>`}
      </div>`,
    );
  }
}
