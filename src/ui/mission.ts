import { reliefDay } from '../sim/councils.ts';
import { heldWards } from '../sim/wards.ts';
import { samplesNeeded } from '../sim/progress.ts';
import { elapsedMinutes } from '../sim/clock.ts';
import { CAMPAIGN, CURE } from '../sim/config.ts';
import { hiddenCarriers, safeInZone } from '../sim/director.ts';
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

/** One line for the closed drawer on a small screen: the nearest win and anything coming. */
export function missionMiniHtml(sim: Sim): string {
  const w = sim.world;
  const now = elapsedMinutes(w);
  const parts: string[] = [];
  const next = w.forecasts.find((f) => f.announced && !f.done);
  if (next) parts.push(`<span class="${next.kind}">${next.kind === 'horde' ? '⚠ Horde' : '⇲ Survivors'} in ${span(Math.max(0, next.arriveAt - now))}</span>`);
  if (w.endless) parts.push(`<b>Endless</b> day ${w.stage + 1}`);
  else {
    parts.push(`Relief in <b>${span(Math.max(0, (reliefDay(w) - 1) * MINUTES_PER_DAY - now))}</b>`);
    parts.push(`<b>${w.outbreaks.filter((o) => o.contained).length}/${w.outbreaks.length}</b> contained`);
    if (w.vaccineResearch > 0) parts.push(`cure <b>${Math.floor(w.vaccineResearch * 100)}%</b>`);
  }
  parts.push(`wards <b>${heldWards(w).length}</b>`);
  return parts.join(' · ');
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
    const day = reliefDay(w);
    const relief = (day - 1) * MINUTES_PER_DAY;
    const elapsed = elapsedMinutes(w);
    routes.push(
      `<li class="route" data-tip="Survive until the Army's relief column arrives at dawn on day ${day}. Favour with the neighbouring councils brings it sooner (never before day ${CAMPAIGN.reliefEarliest}).">
        <b>Relief</b> <em>${span(Math.max(0, relief - elapsed))} left</em>${bar(elapsed / relief)}
        <span>The relief column arrives at dawn on day ${day}${day < CAMPAIGN.reliefDay ? `, ${CAMPAIGN.reliefDay - day} day${CAMPAIGN.reliefDay - day === 1 ? '' : 's'} early thanks to the councils` : ''}.</span>
        <span class="how">How: hold your wards through the waves, and win the councils' favour.</span></li>`,
    );

    const total = w.outbreaks.length;
    const contained = w.outbreaks.filter((o) => o.contained).length;
    const unconfirmed = w.outbreaks.filter((o) => !o.contained && !o.precise).length;
    const from = CAMPAIGN.eradicationFromDay - w.mods.eradicateEarlier;
    const early = w.stage + 1 < from;
    const found = w.stats.quarantined + w.stats.cured;
    const hidden = hiddenCarriers(w);
    // Intelligence only has a rough idea: the exact number stays secret.
    const estimate = hidden === 0 ? 'none known' : `about ${Math.max(5, Math.round(hidden / 5) * 5)}`;
    routes.push(
      `<li class="route" data-tip="Win by leaving no zombie and no carrier anywhere in the city, from day ${from}. Carriers hide among the people: shelters that screen arrivals, K9 teams, testing tents and squads clearing buildings find them.">
        <b>Eradicate</b> <em>${found} carriers found · ${estimate} hidden</em>${bar(found / Math.max(1, found + hidden))}
        <span>${early ? `Counts from day ${from}. ` : ''}${contained}/${total} outbreaks contained${unconfirmed ? `, ${unconfirmed} unconfirmed` : ''}.</span>
        <span class="how">How: shelter the city in screened buildings, sweep with K9 and testing tents, clear outbreaks.</span></li>`,
    );

    const hospital = w.shelters.some((s) => s.kind === 'hospital' && s.secured);
    const blocker = researchBlocker(w);
    const ready = w.vaccineResearch >= 1;
    const steps = [
      `<i class="${hospital ? 'done' : ''}">Secure a hospital</i>`,
      `<i class="${w.samples >= samplesNeeded(w) ? 'done' : ''}">Samples ${Math.min(w.samples, samplesNeeded(w))}/${samplesNeeded(w)}</i>`,
      `<i class="${ready ? 'done' : ''}">Research ${Math.floor(w.vaccineResearch * 100)}%</i>`,
    ].join(' → ');
    routes.push(
      `<li class="route" data-tip="Samples come from quarantined carriers, cured patients and zombies put down. A secured, staffed hospital turns them into a cure, using medicine.">
        <b>Cure</b> <em>${ready ? 'ready' : `${Math.floor(w.vaccineResearch * 100)}%`}</em>${bar(w.vaccineResearch, 'cure')}
        <span class="steps">${steps}</span>
        <span class="how">How: clear and staff a hospital, keep it in medicine, feed it samples from carriers caught and zombies put down.</span>
        ${blocker ? `<span class="blocker">${esc(blocker)}</span>` : ''}
        ${ready ? `<button class="primary" data-mission="cure">Release the cure (${CURE.releaseCost.medicine} medicine)</button>` : ''}</li>`,
    );
  }

  const safe = safeInZone(w) / Math.max(1, w.startPopulation);
  const floor = CAMPAIGN.fallenBelowShare;
  const held = heldWards(w).length;
  const dangers = `
    <li class="danger-row" data-tip="Every ward you hold can fall if its buildings are overrun or its homes broken into. Lose them all and the run is over.">
      <b>Wards held</b> <em>${held} of ${w.wards.length}</em>${bar(held / Math.max(1, w.wards.length), held <= 1 ? 'danger' : 'good')}</li>
    <li class="danger-row" data-tip="The run is lost if fewer than ${Math.round(floor * 100)}% of the city's people are still safe.">
      <b>City safe</b> <em>${Math.round(safe * 100)}% (lose below ${Math.round(floor * 100)}%)</em>${bar((safe - floor) / (1 - floor), safe - floor < 0.15 ? 'danger' : 'good')}</li>`;
  const now = elapsedMinutes(w);
  const coming = w.forecasts
    .filter((f) => f.announced && !f.done)
    .map(
      (f) => `<li class="forecast ${f.kind}" data-x="${f.x}" data-y="${f.y}" data-tip="Click to look. It arrives at the ${f.side} edge of the city.">
        <b>${f.kind === 'horde' ? `⚠ Horde of ~${f.size}` : `⇲ ${f.size} survivors`}</b> <em>${span(Math.max(0, f.arriveAt - now))}</em>
        <span>From the ${f.side}${f.kind === 'convoy' ? ', some infected: screen them' : ': fortify that side'}.</span></li>`,
    )
    .join('');
  return `${coming ? `<ol class="coming">${coming}</ol>` : ''}<ol class="routes">${routes.join('')}</ol><ol class="dangers">${dangers}</ol>`;
}
