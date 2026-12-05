import { heldWards } from '../sim/wards.ts';
import { samplesNeeded } from '../sim/progress.ts';
import { elapsedMinutes } from '../sim/clock.ts';
import { CAMPAIGN, CURE } from '../sim/config.ts';
import { safeInZone } from '../sim/director.ts';
import { researchBlocker } from '../sim/progress.ts';
import type { Sim } from '../sim/sim.ts';
import { esc } from './dom.ts';
import { forecastText } from '../sim/setpieces.ts';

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
  if (next) parts.push(`<span class="${next.kind}">${next.kind === 'horde' ? (next.outbreak ? '⚠ Outbreak' : '⚠ Horde') : '⇲ Survivors'} ${next.outbreak && !next.scouted ? 'sets off: unknown' : `in ${span(Math.max(0, next.arriveAt - now))}`}</span>`);
  if (w.endless) parts.push(`<b>Endless</b> day ${w.stage + 1}`);
  else {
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
    const total = w.outbreaks.length;
    const contained = w.outbreaks.filter((o) => o.contained).length;
    const held = heldWards(w).length;
    const known = w.wards.filter((k) => k.known).length;
    const progress = (held / Math.max(1, w.wards.length) + contained / Math.max(1, total)) / 2;
    routes.push(
      `<li class="route" data-tip="Win by holding every district in the city with no outbreak left running. Explore the districts next to yours, secure a building in each, annex it, and put its outbreaks out.">
        <b>Reclaim the city</b> <em>${held} of ${w.wards.length} districts</em>${bar(progress)}
        <span>${known} explored · ${contained}/${total} outbreaks contained.</span>
        <span class="how">How: explore outward, secure and annex each district, clear its outbreaks, hold what you take.</span></li>`,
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
      (f) => {
        const said = forecastText(f);
        const hidden = f.outbreak && !f.scouted;
        const note = f.outbreak
          ? hidden
            ? 'Send a unit to the outbreak to learn how many and when they set off.'
            : `Sets off at ${said.when} for the command post: clear the homes on its route.`
          : f.kind === 'convoy'
            ? `From the ${f.side}, some infected: screen them.`
            : `From the ${f.side}: fortify that side.`;
        return `<li class="forecast ${f.kind}" data-x="${f.x}" data-y="${f.y}" data-tip="Click to look.">
        <b>${f.kind === 'horde' ? '⚠' : '⇲'} ${esc(said.what)}</b> <em>${hidden ? '?' : span(Math.max(0, f.arriveAt - now))}</em>
        <span>${note}</span></li>`;
      },
    )
    .join('');
  return `${coming ? `<ol class="coming">${coming}</ol>` : ''}<ol class="routes">${routes.join('')}</ol><ol class="dangers">${dangers}</ol>`;
}
