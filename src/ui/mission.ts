import { elapsedMinutes } from '../sim/clock.ts';
import { CAMPAIGN, CURE } from '../sim/config.ts';
import { safeInZone } from '../sim/director.ts';
import { researchBlocker } from '../sim/progress.ts';
import type { Sim } from '../sim/sim.ts';
import { esc } from './dom.ts';

const MINUTES_PER_DAY = 24 * 60;

const bar = (share: number, tone = '') => `<span class="progress ${tone}"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></span>`;

function span(minutes: number): string {
  const d = Math.floor(minutes / MINUTES_PER_DAY);
  const h = Math.floor((minutes % MINUTES_PER_DAY) / 60);
  return d > 0 ? `${d} d ${h} h` : `${h} h ${Math.floor(minutes % 60)} min`;
}

/**
 * How the run is going against what ends it: each way to win with how far along it is, and the
 * two ways to lose with how close they are.
 */
export function missionHtml(sim: Sim): string {
  const w = sim.world;
  const routes: string[] = [];
  if (w.endless) {
    routes.push(`<li class="route"><b>Endless</b> <em>day ${w.stage + 1}</em><span>Keep the city standing as long as you can.</span></li>`);
  } else {
    const relief = (CAMPAIGN.reliefDay - 1) * MINUTES_PER_DAY;
    const elapsed = elapsedMinutes(w);
    routes.push(
      `<li class="route" data-tip="Survive until the Army's relief column arrives at dawn on day ${CAMPAIGN.reliefDay}.">
        <b>Hold out</b> <em>${span(Math.max(0, relief - elapsed))} left</em>${bar(elapsed / relief)}
        <span>The relief column arrives at dawn on day ${CAMPAIGN.reliefDay}.</span></li>`,
    );

    const total = w.outbreaks.length;
    const contained = w.outbreaks.filter((o) => o.contained).length;
    const unconfirmed = w.outbreaks.filter((o) => !o.contained && !o.precise).length;
    const early = w.stage + 1 < CAMPAIGN.eradicationFromDay;
    routes.push(
      `<li class="route" data-tip="Win early by leaving no zombie and no carrier anywhere in the city${early ? `, from day ${CAMPAIGN.eradicationFromDay}` : ''}.">
        <b>Eradicate</b> <em>${contained}/${total} outbreaks contained</em>${bar(total ? contained / total : 0)}
        <span>${early ? `Counts from day ${CAMPAIGN.eradicationFromDay}. ` : ''}${total - contained - unconfirmed} active${unconfirmed ? `, ${unconfirmed} unconfirmed` : ''}. Hidden carriers count too.</span></li>`,
    );

    const hospital = w.shelters.some((s) => s.kind === 'hospital' && s.secured);
    const blocker = researchBlocker(w);
    const ready = w.vaccineResearch >= 1;
    const steps = [
      `<i class="${hospital ? 'done' : ''}">Secure a hospital</i>`,
      `<i class="${w.samples >= CURE.samplesNeeded ? 'done' : ''}">Samples ${Math.min(w.samples, CURE.samplesNeeded)}/${CURE.samplesNeeded}</i>`,
      `<i class="${ready ? 'done' : ''}">Research ${Math.floor(w.vaccineResearch * 100)}%</i>`,
    ].join(' → ');
    routes.push(
      `<li class="route" data-tip="Samples come from quarantined carriers, cured patients and zombies put down. A secured, staffed hospital turns them into a cure, using medicine.">
        <b>Cure</b> <em>${ready ? 'ready' : `${Math.floor(w.vaccineResearch * 100)}%`}</em>${bar(w.vaccineResearch, 'cure')}
        <span class="steps">${steps}</span>
        ${blocker ? `<span class="blocker">${esc(blocker)}</span>` : ''}
        ${ready ? `<button class="primary" data-mission="cure">Release the cure (${CURE.releaseCost.medicine} medicine)</button>` : ''}</li>`,
    );
  }

  const safe = safeInZone(w) / Math.max(1, w.startPopulation);
  const floor = CAMPAIGN.fallenBelowShare;
  const breaches = w.day.breaches / CAMPAIGN.breachesAllowed;
  const dangers = `
    <li class="danger-row" data-tip="${CAMPAIGN.breachesAllowed} infections across the cordon in one day loses the run. The count resets at dawn.">
      <b>Breaches today</b> <em>${w.day.breaches}/${CAMPAIGN.breachesAllowed}</em>${bar(breaches, breaches > 0.6 ? 'danger' : 'warn')}</li>
    <li class="danger-row" data-tip="The run is lost if fewer than ${Math.round(floor * 100)}% of the city's people are still safe.">
      <b>City safe</b> <em>${Math.round(safe * 100)}% (lose below ${Math.round(floor * 100)}%)</em>${bar((safe - floor) / (1 - floor), safe - floor < 0.15 ? 'danger' : 'good')}</li>`;
  return `<ol class="routes">${routes.join('')}</ol><ol class="dangers">${dangers}</ol>`;
}
