import { isHealthy } from '../sim/civilians.ts';
import { rank } from '../sim/army.ts';
import { clockText, minuteOfDay, phaseAt } from '../sim/clock.ts';
import { CAMPAIGN } from '../sim/config.ts';
import { atHome, safeInZone, sheltered } from '../sim/director.ts';
import { panicBand } from '../sim/panic.ts';
import { RESOURCES, type Cost, type Resource } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { el, resourceIcon } from './dom.ts';

const REFRESH_MS = 150;
const SAMPLE_MS = 1000;
const RATE_WINDOW = 20;
const RUNOUT_WARNING_MIN = 1;

const BAND_LABEL = { calm: 'Calm', uneasy: 'Uneasy', panicked: 'Panicked', riot: 'Riot' } as const;
const RESOURCE_TIP: Record<Resource, string> = {
  materials: 'Materials: for barricades, checkpoints, squads and shelter upgrades.&#10;Made by staffed hardware stores and fire stations; also from supply runs, caches and the dawn bonus.',
  rations: 'Rations: everyone in a shelter eats, and so do squads.&#10;Made by staffed supermarkets and schools. At zero, people leave shelters and panic rises.',
  ammo: 'Ammo: squads reload from it and shelter guards fire it.&#10;Made by staffed police stations. At zero, squads stop reloading.',
  medicine: 'Medicine: one dose cures one infected person arriving at a treatment ward.&#10;Made by staffed hospitals and pharmacies.',
  fuel: 'Fuel: cars and buses burn it while driving, and vehicles cost some to commission.&#10;Petrol stations pump it even unstaffed; also from caches and the dawn bonus.',
};

const PHASE_ICON = { day: '☀', dusk: '◐', night: '☾', dawn: '◑' } as const;

/** The always-visible headline numbers: stock and its trend, people, zombies, panic, breaches. */
export class TopBar {
  private plannedKey = 'null';
  private refreshedAt = 0;
  private sampledAt = 0;
  private readonly samples: { t: number; stock: Record<Resource, number> }[] = [];

  constructor() {
    el('resources').innerHTML = RESOURCES.map(
      (r) => `<div class="chip" id="r-${r}" data-tip="${RESOURCE_TIP[r]}">${resourceIcon(r)}<b></b><small></small></div>`,
    ).join('');
  }

  /** `planned`: what drafted and hovered placements would spend, shown under each resource. */
  update(w: World, planned: Cost | null = null): void {
    const now = performance.now();
    if (now - this.sampledAt > SAMPLE_MS && w.status === 'running') {
      this.sampledAt = now;
      this.samples.push({ t: w.t, stock: { ...w.stock } });
      if (this.samples.length > RATE_WINDOW) this.samples.shift();
    }
    const plannedKey = JSON.stringify(planned);
    if (now - this.refreshedAt < REFRESH_MS && plannedKey === this.plannedKey) return;
    this.refreshedAt = now;
    this.plannedKey = plannedKey;

    const oldest = this.samples[0];
    for (const r of RESOURCES) {
      const chip = el(`r-${r}`);
      const value = w.stock[r];
      (chip.querySelector('b') as HTMLElement).textContent = Math.floor(value).toLocaleString();
      const span = oldest ? w.t - oldest.t : 0;
      const perMin = span > 5 ? ((value - oldest.stock[r]) / span) * 60 : 0;
      const spend = planned?.[r] ?? 0;
      const small = chip.querySelector('small') as HTMLElement;
      small.textContent = spend > 0 ? `−${Math.ceil(spend)} planned` : span > 5 ? `${perMin >= 0 ? '+' : ''}${Math.round(perMin)}/min` : '';
      chip.classList.toggle('planned', spend > 0);
      chip.classList.toggle('short', spend > value);
      chip.classList.toggle('falling', perMin < -0.5);
      chip.classList.toggle('warning', perMin < 0 && value / -perMin < RUNOUT_WARNING_MIN);
      chip.classList.toggle('empty', value < 1 && (r !== 'medicine' || w.stage > 0));
    }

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
    breaches.textContent = `${w.day.breaches}/${CAMPAIGN.breachesAllowed}`;
    breaches.parentElement?.classList.toggle('danger', w.day.breaches >= CAMPAIGN.breachesAllowed / 2);

    el('t-standing').textContent = Math.floor(w.standing).toLocaleString();
    el('t-rank').textContent = `#${rank(w)}`;

    const phase = phaseAt(minuteOfDay(w));
    el('t-day').textContent = `Day ${w.stage + 1}`;
    el('t-clock').textContent = w.status === 'preparing' ? 'Briefing' : `${PHASE_ICON[phase]} ${clockText(w)}`;
    el('topbar').dataset.phase = phase;
  }
}
