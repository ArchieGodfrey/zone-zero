import { isHealthy } from '../sim/civilians.ts';
import { clockText, minuteOfDay, phaseAt } from '../sim/clock.ts';
import { exploredShare, settlements, yourPeople } from '../sim/director.ts';
import { panicBand } from '../sim/panic.ts';
import { shortages } from '../sim/supplies.ts';
import type { Cost, Resource } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { el } from './dom.ts';

const REFRESH_MS = 150;

const BAND_LABEL = { calm: 'Calm', uneasy: 'Uneasy', panicked: 'Panicked', riot: 'Riot' } as const;
const SHORTAGE_LIST = 6;
const RESOURCE_WORD: Record<Resource, string> = { materials: 'materials', rations: 'food', ammo: 'ammo', medicine: 'medicine', fuel: 'fuel' };

const PHASE_ICON = { day: '☀', dusk: '◐', night: '☾', dawn: '◑' } as const;

/** The always-visible headline numbers: stock and its trend, people, zombies, panic, breaches. */
export class TopBar {
  private refreshedAt = 0;
  /** Opens the Supplies layer from the shortage chip. */
  onSupplies: () => void = () => {};

  constructor() {
    el('resources').innerHTML = `<button class="chip supplies" id="supplies-toggle"><span class="icon-box">▦</span><b>0</b><small>short</small></button>`;
    el('supplies-toggle').addEventListener('click', () => this.onSupplies());
  }

  /** `planned` is kept for the plan bar's total; the bar itself now shows only shortages. */
  update(w: World, _planned: Cost | null = null): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    this.shortages(w);

    let found = 0;
    for (const c of w.civilians) if (isHealthy(c) && w.visible[w.grid.cellAt(c.x, c.y)] === 1) found++;
    for (const h of w.homes) if (h.active && !h.breached && w.explored[h.cell]) found += h.residents;
    const held = settlements(w);
    const inside = held.reduce((n, s) => n + s.occupants, 0);
    el('t-safe').textContent = yourPeople(w).toLocaleString();
    el('t-home').textContent = (yourPeople(w) - inside).toLocaleString();
    el('t-street').textContent = found.toLocaleString();
    el('t-sheltered').textContent = inside.toLocaleString();
    el('t-evacuated').textContent = w.stats.joined.toLocaleString();
    let sighted = 0;
    let hidden = 0;
    for (const z of w.zombies) {
      if (z.dead) continue;
      if (z.visible) sighted++;
      else hidden++;
    }
    el('t-zombies').textContent = sighted.toLocaleString();
    // How many are out of sight stays secret; that there are some does not.
    const toggle = el('sighted-toggle');
    toggle.classList.toggle('more-hidden', hidden > 0);
    (toggle.querySelector('span') as HTMLElement).textContent = hidden > 0 ? 'sighted · more out there' : 'sighted · none hidden';

    const band = panicBand(w.panic);
    const meter = el('t-panic');
    meter.style.setProperty('--level', `${w.panic.toFixed(1)}%`);
    meter.dataset.band = band;
    el('t-panic-band').textContent = BAND_LABEL[band];

    const count = el('t-breaches');
    count.textContent = String(held.length);
    count.parentElement?.classList.toggle('danger', held.length <= 1);
    el('t-explored').textContent = `${Math.round(exploredShare(w) * 100)}%`;


    const phase = phaseAt(minuteOfDay(w));
    el('t-day').textContent = `Day ${w.stage + 1}`;
    el('t-clock').textContent = w.status === 'preparing' ? 'Briefing' : `${PHASE_ICON[phase]} ${clockText(w)}`;
    el('topbar').dataset.phase = phase;
  }

  /** Buildings running short, as one chip: how many, and which on hover. */
  private shortages(w: World): void {
    const short = shortages(w);
    const chip = el('supplies-toggle');
    (chip.querySelector('b') as HTMLElement).textContent = String(short.length);
    (chip.querySelector('small') as HTMLElement).textContent = short.length ? 'running short' : 'supplied';
    chip.classList.toggle('warning', short.some((s) => s.share < 0.05));
    chip.classList.toggle('ok', short.length === 0);
    chip.dataset.tip = short.length
      ? `Running short (Supplies layer: L):\n${short
          .slice(0, SHORTAGE_LIST)
          .map((s) => `${s.node.name}: ${RESOURCE_WORD[s.resource]}`)
          .join('\n')}${short.length > SHORTAGE_LIST ? `\n…and ${short.length - SHORTAGE_LIST} more` : ''}`
      : 'Every building has what it needs. Click for the Supplies layer (L).';
  }
}
