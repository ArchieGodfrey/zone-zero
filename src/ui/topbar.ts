import { heldWards } from '../sim/wards.ts';
import { isHealthy } from '../sim/civilians.ts';
import { clockText, minuteOfDay, phaseAt } from '../sim/clock.ts';
import { atHome, exploredShare, safeInZone, sheltered } from '../sim/director.ts';
import { panicBand } from '../sim/panic.ts';
import { shortages } from '../sim/supplies.ts';
import type { Cost, Resource } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { el } from './dom.ts';

const REFRESH_MS = 150;

const BAND_LABEL = { calm: 'Calm', uneasy: 'Uneasy', panicked: 'Panicked', riot: 'Riot' } as const;
const SHORTAGE_LIST = 6;
const RESOURCE_WORD: Record<Resource, string> = { supplies: 'supplies', ammo: 'ammo', medicine: 'medicine' };

const PHASE_ICON = { day: '☀', dusk: '◐', night: '☾', dawn: '◑' } as const;

/** The always-visible headline numbers: stock and its trend, people, zombies, panic, wards. */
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

    let street = 0;
    for (const c of w.civilians) if (isHealthy(c)) street++;
    el('t-safe').textContent = safeInZone(w).toLocaleString();
    el('t-home').textContent = atHome(w).toLocaleString();
    el('t-street').textContent = street.toLocaleString();
    el('t-sheltered').textContent = sheltered(w).toLocaleString();
    el('t-evacuated').textContent = w.stats.evacuated.toLocaleString();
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

    const breaches = el('t-breaches');
    const held = heldWards(w).length;
    breaches.textContent = `${held}/${w.wards.length}`;
    breaches.parentElement?.classList.toggle('danger', held <= 1);

    el('t-explored').textContent = `${Math.round(exploredShare(w) * 100)}%`;

    el('t-authority').textContent = Math.floor(w.authority).toLocaleString();

    const phase = phaseAt(minuteOfDay(w));
    el('t-day').textContent = `Day ${w.stage + 1}`;
    const planning = w.status === 'running' && w.phase === 'day';
    const lives = `♥ ${w.hqLives}`;
    el('t-clock').textContent = w.status === 'preparing' ? 'Briefing' : planning ? lives : `${PHASE_ICON[phase]} ${clockText(w)} · ${lives}`;
    el('topbar').dataset.phase = planning ? 'day' : phase;
    el('survive').hidden = !planning;
    (el('topbar').querySelector('.speed') as HTMLElement).hidden = planning;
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
