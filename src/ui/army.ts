import { canRequest, rank, REQUESTS, type RequestId } from '../sim/army.ts';
import { ARMY, STANDING } from '../sim/config.ts';
import { reviewStanding } from '../sim/director.ts';
import { objectiveStatus } from '../sim/objectives.ts';
import type { Sim } from '../sim/sim.ts';
import { STANDING_SOURCES, type StandingSource } from '../sim/world.ts';
import { esc } from './dom.ts';

const REFRESH_MS = 500;
const CHART_W = 300;
const CHART_H = 110;
const TREND_HOURS = 6;
const RIVAL_COLOURS = ['#7f8ea3', '#6f9c8e', '#a3887f', '#8f86a8'];

const SOURCE_LABEL: Record<StandingSource, { label: string; tip: string }> = {
  sightings: { label: 'Sightings', tip: `Documented evidence: +${STANDING.sighting} for each zombie seen for the first time.` },
  kills: { label: 'Infected destroyed', tip: `+${STANDING.kill} for each zombie destroyed while in view.` },
  quarantines: { label: 'Carriers quarantined', tip: `+${STANDING.quarantined} for each carrier caught at a checkpoint.` },
  survivors: { label: 'Survivors found', tip: `+${STANDING.survivor} for each survivor found by scouts.` },
  review: { label: 'Dawn reviews', tip: `Up to +${STANDING.reviewSafeShare} for the share of the city still safe, minus 1 per ${STANDING.reviewPanicPer} points of peak panic.` },
  objectives: { label: "Minister's requests", tip: `+${STANDING.reviewObjective} at dawn for meeting the day's request.` },
  breaches: { label: 'Breaches', tip: `${STANDING.breach} for each infection that escapes the cordon.` },
  strikes: { label: 'Air-strike casualties', tip: `${STANDING.strikeCivilian} for each civilian killed by an air strike.` },
  requests: { label: 'Spent on requests', tip: 'Standing spent on Army requests.' },
};

const REQUEST_ICON: Record<RequestId, string> = { drone: '✈', airdrop: '⬇', medics: '✚', guard: '★', strike: '✸' };

/**
 * The Army liaison: where your district stands against the others competing for military help,
 * where that standing came from, what the next review is likely to bring, and what it can buy.
 */
export class ArmyPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly onTarget: (id: RequestId) => void;
  private html = '';
  private refreshedAt = 0;
  open = false;

  constructor(root: HTMLElement, sim: Sim, onTarget: (id: RequestId) => void) {
    this.root = root;
    this.sim = sim;
    this.onTarget = onTarget;
    root.addEventListener('pointerdown', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button || button.disabled) return;
      if (button.dataset.close !== undefined) {
        this.toggle(false);
        return;
      }
      const id = button.dataset.request as RequestId | undefined;
      if (!id) return;
      if (REQUESTS[id].targeted) this.onTarget(id);
      else sim.requestArmy(id);
      this.refreshedAt = 0;
    });
  }

  /** The story drawer decides which tab shows; this asks it to open or fold this one. */
  onToggle: (open: boolean) => void = () => {};

  toggle(open = !this.open): void {
    this.onToggle(open);
  }

  /** Called by the drawer as its tab opens or closes. */
  setOpen(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    this.refreshedAt = 0;
    this.update();
  }

  update(): void {
    if (!this.open) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const html = this.render();
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
    }
  }

  private render(): string {
    const w = this.sim.world;
    const you = rank(w);
    const history = w.standingHistory;
    const past = history[Math.max(0, history.length - 1 - TREND_HOURS)];
    const trend = past ? w.standing - past.you : 0;
    return `
      <header><div><span class="kicker">Army liaison</span><h2>National priority #${you} <small>of ${w.rivals.length + 1}</small></h2></div>
</header>
      <div class="standing-row">
        <div data-tip="Spend standing on Army requests below. Earn it with evidence and results.">
          <b class="big">${Math.floor(w.standing)}</b><span>standing</span></div>
        <div class="${trend >= 0 ? 'up' : 'down'}" data-tip="Change over the last ${TREND_HOURS} in-game hours.">
          <b>${trend >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(trend))}</b><span>last ${TREND_HOURS} h</span></div>
      </div>
      ${this.chart()}
      ${this.ranking()}
      <section><h3>Next dawn review (projected)</h3>${this.projection()}</section>
      <section><h3>Requests</h3><div class="requests">${this.requests()}</div></section>
      <section><h3>Where your standing comes from</h3>${this.ledger()}</section>`;
  }

  private chart(): string {
    const w = this.sim.world;
    const h = w.standingHistory;
    if (h.length < 2) return '<p class="hint">The chart fills in as the hours pass.</p>';
    const values = h.flatMap((s) => [s.you, ...s.rivals]);
    const lo = Math.min(0, ...values);
    const hi = Math.max(10, ...values);
    const x = (i: number) => (i / (h.length - 1)) * CHART_W;
    const y = (v: number) => CHART_H - ((v - lo) / (hi - lo)) * (CHART_H - 8) - 4;
    const line = (pick: (s: (typeof h)[number]) => number) => h.map((s, i) => `${x(i).toFixed(1)},${y(pick(s)).toFixed(1)}`).join(' ');
    const rivals = w.rivals
      .map((_, k) => `<polyline points="${line((s) => s.rivals[k])}" stroke="${RIVAL_COLOURS[k % RIVAL_COLOURS.length]}" />`)
      .join('');
    return `<svg class="chart" viewBox="0 0 ${CHART_W} ${CHART_H}" preserveAspectRatio="none" data-tip="Your standing (gold) against the other districts, hour by hour.">
      ${rivals}<polyline class="you" points="${line((s) => s.you)}" /></svg>`;
  }

  private ranking(): string {
    const w = this.sim.world;
    const rows = [
      ...w.rivals.map((r, k) => ({ name: r.name, standing: r.standing, rate: r.rate, colour: RIVAL_COLOURS[k % RIVAL_COLOURS.length], you: false })),
      { name: 'Your district', standing: w.standing, rate: NaN, colour: 'var(--accent)', you: true },
    ].sort((a, b) => b.standing - a.standing);
    return `<ol class="ranking">${rows
      .map(
        (r, i) => `<li class="${r.you ? 'you' : ''}" data-tip="${r.you ? 'You.' : `${esc(r.name)} gains about ${r.rate.toFixed(1)} standing an hour.`}">
          <span><i style="background:${r.colour}"></i>${i + 1}. ${esc(r.name)}</span>
          <span>${r.you ? '' : `<small>+${r.rate.toFixed(1)}/h</small>`}<b>${Math.floor(r.standing)}</b></span></li>`,
      )
      .join('')}</ol>`;
  }

  private projection(): string {
    const w = this.sim.world;
    const review = reviewStanding(w);
    const status = objectiveStatus(w);
    const objective = status === 'on-track' ? STANDING.reviewObjective : 0;
    const total = Math.round(review.safe + review.panic + objective);
    return `<dl>
      <dt data-tip="Up to +${STANDING.reviewSafeShare} for the share of the starting population still safe.">${Math.round(review.safeShare * 100)}% of the city safe</dt><dd class="up">+${Math.round(review.safe)}</dd>
      <dt data-tip="Minus 1 for every ${STANDING.reviewPanicPer} points of today's peak panic.">Peak panic ${Math.round(w.day.peakPanic)}</dt><dd class="down">${Math.round(review.panic)}</dd>
      <dt data-tip="+${STANDING.reviewObjective} if today's request is still met at dawn.">Minister's request ${status === 'failed' ? 'missed' : 'on track'}</dt><dd class="${objective ? 'up' : ''}">+${objective}</dd>
      <dt><b>If the review were now</b></dt><dd><b>${total >= 0 ? '+' : ''}${total}</b></dd></dl>`;
  }

  private requests(): string {
    const w = this.sim.world;
    return (Object.keys(REQUESTS) as RequestId[])
      .map((id) => {
        const check = canRequest(w, id);
        const spec = ARMY[id];
        const ready = w.requestReadyAt[id] ?? -Infinity;
        const cooling = w.t < ready ? Math.min(1, (ready - w.t) / spec.cooldown) : 0;
        const tip = `${REQUESTS[id].description}.${REQUESTS[id].targeted ? ' Click, then choose a spot on the map.' : ''} Cooldown ${Math.round(spec.cooldown / 60)} min.`;
        return `<button class="request" data-request="${id}" ${check.ok ? '' : 'disabled'} data-tip="${esc(tip)}">
          <span class="glyph">${REQUEST_ICON[id]}</span>
          <span class="name">${REQUESTS[id].name}${REQUESTS[id].targeted ? '…' : ''}${spec.rank < 5 ? `<small>priority #${spec.rank}+</small>` : ''}</span>
          <span class="price">${spec.cost}</span>
          ${check.ok ? '' : `<em class="why">${esc(check.reason)}</em>`}
          ${cooling > 0 ? `<i class="cooldown" style="width:${(cooling * 100).toFixed(0)}%"></i>` : ''}</button>`;
      })
      .join('');
  }

  private ledger(): string {
    const w = this.sim.world;
    const rows = STANDING_SOURCES.filter((s) => w.ledger[s] !== 0 || w.ledgerToday[s] !== 0)
      .map((s) => {
        const fmt = (v: number) => `<span class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${Math.round(v)}</span>`;
        return `<tr data-tip="${esc(SOURCE_LABEL[s].tip)}"><td>${SOURCE_LABEL[s].label}</td><td>${fmt(w.ledgerToday[s])}</td><td>${fmt(w.ledger[s])}</td></tr>`;
      })
      .join('');
    return rows
      ? `<table class="ledger"><thead><tr><th></th><th>Today</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="hint">Nothing yet. Sight the infected, quarantine carriers and keep people safe.</p>';
  }
}
