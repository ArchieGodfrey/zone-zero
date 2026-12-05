import { CAMPAIGN } from '../sim/config.ts';
import type { Sim } from '../sim/sim.ts';

const bar = (share: number, tone = '') => `<span class="progress ${tone}"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></span>`;

/** One line for the closed drawer on a small screen: tonight's wave and the nights to go. */
export function missionMiniHtml(sim: Sim): string {
  const w = sim.world;
  const wave = tonight(w);
  return `${wave.total ? `<span class="horde">⚠ ${wave.total} zombies tonight</span> · ` : ''}night <b>${Math.min(w.stage + 1, CAMPAIGN.nightsToWin)}/${CAMPAIGN.nightsToWin}</b> · ♥ <b>${w.hqLives}</b>`;
}

function tonight(w: Sim['world']): { total: number; entries: number } {
  const waves = w.forecasts.filter((f) => f.announced && !f.done && f.kind === 'horde');
  return { total: waves.reduce((n, f) => n + f.size, 0), entries: waves.length };
}

/** Tonight's wave, then how to win and how to lose. */
export function missionHtml(sim: Sim): string {
  const w = sim.world;
  const wave = tonight(w);
  const coming = wave.total
    ? `<ol class="coming"><li class="forecast horde"><b>⚠ ${wave.total} zombies tonight</b> <em>${wave.entries === 1 ? 'from one direction' : `from ${wave.entries} directions`}</em>
        <span>They come in at the red rings and go for the nearest occupied buildings: the ones pulsing red first. Everyone inside a building they break into joins them.</span></li></ol>`
    : '';
  const night = Math.min(w.stage + 1, CAMPAIGN.nightsToWin);
  const win = `<li class="route"><b>Win</b> <em>night ${night} of ${CAMPAIGN.nightsToWin}</em>${bar(w.stage / CAMPAIGN.nightsToWin)}
    <span>Survive ${CAMPAIGN.nightsToWin} nights. Each dawn pays supplies for the people still alive.</span></li>`;
  const lose = `<li class="danger-row"><b>Lose</b> <em>♥ ${w.hqLives}</em><span>Each zombie that reaches the command post takes a life. Lose them all and the run is over. People lost mean less supplies at dawn.</span></li>`;
  return `${coming}<ol class="routes">${win}${lose}</ol>`;
}
