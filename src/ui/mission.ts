import { heldWards } from '../sim/wards.ts';
import type { Sim } from '../sim/sim.ts';
import { esc } from './dom.ts';
import { forecastText } from '../sim/setpieces.ts';

const bar = (share: number, tone = '') => `<span class="progress ${tone}"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></span>`;

/** One line for the closed drawer on a small screen: what comes tonight and how far along the win is. */
export function missionMiniHtml(sim: Sim): string {
  const w = sim.world;
  const parts: string[] = [];
  const next = w.forecasts.find((f) => f.announced && !f.done && f.kind === 'horde');
  if (next) parts.push(`<span class="horde">⚠ ${esc(forecastText(next).what)} at nightfall</span>`);
  parts.push(`districts <b>${heldWards(w).length}/${w.wards.length}</b>`);
  return parts.join(' · ');
}

/** Tonight's wave, then how to win and how to lose. */
export function missionHtml(sim: Sim): string {
  const w = sim.world;
  const coming = w.forecasts
    .filter((f) => f.announced && !f.done && f.kind === 'horde')
    .map((f) => {
      const said = forecastText(f);
      return `<li class="forecast horde" data-x="${f.x}" data-y="${f.y}" data-tip="Click to look."><b>⚠ ${esc(said.what)}</b> <em>at nightfall</em>
        <span>Walks the red route to your command post, breaking into every occupied building on the way.</span></li>`;
    })
    .join('');
  const held = heldWards(w).length;
  const win = `<li class="route"><b>Win</b> <em>${held} of ${w.wards.length} districts</em>${bar(held / Math.max(1, w.wards.length))}
    <span>Take every district, or research a cure at a hospital (${Math.floor(w.vaccineResearch * 100)}%).</span></li>`;
  const lose = `<li class="danger-row"><b>Lose</b> <em>♥ ${w.hqLives}</em><span>Each zombie that reaches the command post takes a life. Lose them all, or most of your people, and the run is over.</span></li>`;
  return `${coming ? `<ol class="coming">${coming}</ol>` : ''}<ol class="routes">${win}${lose}</ol>`;
}
