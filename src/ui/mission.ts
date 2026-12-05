import { elapsedMinutes } from '../sim/clock.ts';
import { CURE, RADIO, RECLAIM } from '../sim/config.ts';
import { mastHeld, mastOf, nextStep } from '../sim/radio.ts';
import { reclaimed, settlements, yourPeople } from '../sim/director.ts';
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
    if (w.radio.rescueAt >= 0) parts.push(`Rescue in <b>${span(Math.max(0, (w.radio.rescueAt - w.t) * 2))}</b>`);
    const r = reclaimed(w);
    parts.push(`<b>${r.held}/${r.needed}</b> buildings held`);
    if (w.vaccineResearch > 0) parts.push(`cure <b>${Math.floor(w.vaccineResearch * 100)}%</b>`);
  }
  parts.push(`<b>${settlements(w).length}</b> settlement${settlements(w).length === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

/** The rescue route: find the mast, take it, repair and power it, broadcast, then hold it. */
function rescueHtml(sim: Sim): string {
  const w = sim.world;
  const mast = mastOf(w);
  const r = w.radio;
  const found = !!mast?.discovered;
  const held = mastHeld(w);
  const step = (done: boolean, text: string) => `<i class="${done ? 'done' : ''}">${text}</i>`;
  const steps = [
    step(found, found ? `Mast found: ${esc(mast?.name ?? '')}` : 'Find the radio mast'),
    step(held || r.repaired, 'Clear it'),
    step(r.repaired, 'Repair'),
    step(r.powered, 'Power'),
    step(r.contactAt >= 0, 'Broadcast'),
  ].join(' → ');
  const next = nextStep(w);
  const progress = r.contactAt >= 0 ? 0.6 + 0.4 * Math.min(1, (w.t - r.contactAt) / (r.rescueAt - r.contactAt)) : [found, held, r.repaired, r.powered].filter(Boolean).length * 0.15;
  const status = r.rescueAt >= 0 ? `rescue in ${span(Math.max(0, (r.rescueAt - w.t) * 2))}` : next ? next.why.toLowerCase() : found ? 'take it back' : 'not yet found';
  const button = next
    ? `<button class="primary" data-radio="${next.step}" ${next.ready ? '' : 'disabled'}>${next.step === 'repair' ? `Repair the mast (${RADIO.repairCost.materials} materials)` : next.step === 'power' ? `Power it (${RADIO.powerCost.fuel} fuel)` : 'Broadcast'}</button>`
    : '';
  return `<li class="route" data-tip="The tallest building far from home carries a radio mast. Take it, repair and power it, and broadcast: the outside will answer with supply drops and a rescue flight two days later. Broadcasting draws the dead; the mast must be held until the flight lands.">
      <b>Rescue</b> <em>${status}</em>${bar(progress, 'cure')}
      <span class="steps">${steps}</span>
      <span class="how">How: scout far to find the mast, then turn it into a fortress until the flight lands.</span>
      ${mast && found ? `<button class="link" data-x="${mast.x}" data-y="${mast.y}">Go to the mast</button>` : ''}
      ${button}</li>`;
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
    routes.push(rescueHtml(sim));
    const hospital = w.shelters.some((s) => s.kind === 'hospital' && s.secured);
    const blocker = researchBlocker(w);
    const ready = w.vaccineResearch >= 1;
    const steps = [
      `<i class="${hospital ? 'done' : ''}">Clear a hospital</i>`,
      `<i class="${w.samples >= CURE.samplesNeeded ? 'done' : ''}">Samples ${Math.min(w.samples, CURE.samplesNeeded)}/${CURE.samplesNeeded}</i>`,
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
    const r = reclaimed(w);
    const steps2 = [
      `<i class="${r.held >= r.needed ? 'done' : ''}">${r.held}/${r.needed} buildings held</i>`,
      `<i class="${r.explored >= RECLAIM.exploredShare ? 'done' : ''}">${Math.round(r.explored * 100)}% explored (of ${Math.round(RECLAIM.exploredShare * 100)}%)</i>`,
      `<i class="${r.outbreaks === 0 ? 'done' : ''}">${r.outbreaks} outbreak${r.outbreaks === 1 ? '' : 's'} running</i>`,
    ].join(' · ');
    routes.push(
      `<li class="route" data-tip="Win by taking the district back: hold ${Math.round(RECLAIM.buildingShare * 100)}% of its public buildings, explore ${Math.round(RECLAIM.exploredShare * 100)}% of it, and leave no outbreak you know of running.">
        <b>Reclaim</b> <em>${Math.round(Math.min(r.held / r.needed, r.explored / RECLAIM.exploredShare) * 100)}%</em>${bar(Math.min(r.held / r.needed, r.explored / RECLAIM.exploredShare), 'good')}
        <span class="steps">${steps2}</span>
        <span class="how">How: scout far, clear building after building, and hunt down every outbreak you find.</span></li>`,
    );
  }

  const held = settlements(w);
  const hungry = held.filter((s) => s.hungry).length;
  const dangers = `
    <li class="danger-row" data-tip="Every building you hold. Lose the last and the run is over.">
      <b>Settlements</b> <em>${held.length}${hungry ? ` · ${hungry} hungry` : ''}</em>${bar(Math.min(1, held.length / 4), held.length <= 1 ? 'danger' : 'good')}</li>
    <li class="danger-row" data-tip="Everyone in your settlements and out with your units.">
      <b>Your people</b> <em>${yourPeople(w)}</em></li>`;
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
