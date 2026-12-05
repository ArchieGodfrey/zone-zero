import { canRequest, REQUESTS, type RequestId } from '../sim/army.ts';
import { canCallHelp, describeRequest, HELP_TEXT, reliefDay, type HelpId } from '../sim/councils.ts';
import { ARMY, AUTHORITY, CAMPAIGN, COUNCILS } from '../sim/config.ts';
import { reviewAuthority } from '../sim/director.ts';
import { objectiveStatus } from '../sim/objectives.ts';
import type { Sim } from '../sim/sim.ts';
import { AUTHORITY_SOURCES, type AuthoritySource } from '../sim/world.ts';
import { esc } from './dom.ts';

const REFRESH_MS = 500;

const SOURCE_LABEL: Record<AuthoritySource, { label: string; tip: string }> = {
  sightings: { label: 'Sightings', tip: `Documented evidence: +${AUTHORITY.sighting} for each zombie seen for the first time.` },
  kills: { label: 'Infected destroyed', tip: `+${AUTHORITY.kill} for each zombie destroyed while in view.` },
  quarantines: { label: 'Carriers quarantined', tip: `+${AUTHORITY.quarantined} for each carrier caught at a checkpoint.` },
  survivors: { label: 'Survivors found', tip: `+${AUTHORITY.survivor} for each survivor found by scouts.` },
  review: { label: 'Dawn reviews', tip: `Up to +${AUTHORITY.reviewSafeShare} for the share of the city still safe, minus 1 per ${AUTHORITY.reviewPanicPer} points of peak panic.` },
  objectives: { label: "Today's briefs", tip: `+${AUTHORITY.reviewObjective} at dawn for meeting the day's request.` },
  breaches: { label: 'Breaches', tip: `${AUTHORITY.breach} for each infection that escapes the cordon.` },
  strikes: { label: 'Air-strike casualties', tip: `${AUTHORITY.strikeCivilian} for each civilian killed by an air strike.` },
  requests: { label: 'Spent on requests', tip: 'Authority spent on Army requests.' },
};

const REQUEST_ICON: Record<RequestId, string> = { drone: '✈', airdrop: '⬇', medics: '✚', guard: '★', strike: '✸' };

/**
 * Politics: your authority and where it came from, the neighbouring councils' requests and the
 * help their favour buys, the Army's powers, and when the relief column is due.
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
      if (button.dataset.send !== undefined) {
        sim.sendSupplies(sim.world.councils[Number(button.dataset.send)]);
        this.refreshedAt = 0;
        return;
      }
      if (button.dataset.help) {
        sim.callHelp(sim.world.councils[Number(button.dataset.council)], button.dataset.help as HelpId);
        this.refreshedAt = 0;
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
    return `
      <header><div><span class="kicker">Politics</span><h2>${Math.floor(w.authority)} <small>authority</small></h2></div></header>
      <p class="hint">The relief column is due at dawn on <b>day ${reliefDay(w)}</b>. Every ${COUNCILS.favourPerReliefDay} favour the councils give you brings it a day sooner (never before day ${CAMPAIGN.reliefEarliest}).</p>
      <section><h3>Neighbouring councils</h3>${this.councils()}</section>
      <section><h3>Army powers</h3><div class="requests">${this.requests()}</div></section>
      <section><h3>Next dawn review (projected)</h3>${this.projection()}</section>
      <section><h3>Where your authority comes from</h3>${this.ledger()}</section>`;
  }

  private councils(): string {
    const w = this.sim.world;
    return w.councils
      .map((c) => {
        const r = c.request;
        const left = r ? Math.max(0, Math.ceil((r.deadline - w.t) / 60)) : 0;
        const send = r?.kind === 'supplies' ? `<button data-send="${c.id}" ${w.canAfford({ supplies: r.amount }) ? '' : 'disabled'}><span>Send</span><span>${r.amount} supplies</span></button>` : '';
        const help = (Object.keys(HELP_TEXT) as HelpId[])
          .map(
            (h) =>
              `<button data-help="${h}" data-council="${c.id}" ${canCallHelp(c, h) ? '' : 'disabled'} data-tip="${esc(HELP_TEXT[h].effect)}"><span>${HELP_TEXT[h].name}</span><span>${COUNCILS.help[h].favour} favour</span></button>`,
          )
          .join('');
        return `<div class="council"><h4>${esc(c.name)} <small>${c.side} · favour ${c.favour}</small></h4>
          ${r ? `<p>${esc(describeRequest(w, r))} <em>${left} min left</em></p>` : ''}
          <div class="actions">${send}${help}</div></div>`;
      })
      .join('');
  }

  private projection(): string {
    const w = this.sim.world;
    const review = reviewAuthority(w);
    const status = objectiveStatus(w);
    const objective = status === 'on-track' ? AUTHORITY.reviewObjective : 0;
    const total = Math.round(review.safe + review.panic + objective);
    return `<dl>
      <dt data-tip="Up to +${AUTHORITY.reviewSafeShare} for the share of the starting population still safe.">${Math.round(review.safeShare * 100)}% of the city safe</dt><dd class="up">+${Math.round(review.safe)}</dd>
      <dt data-tip="Minus 1 for every ${AUTHORITY.reviewPanicPer} points of today's peak panic.">Peak panic ${Math.round(w.day.peakPanic)}</dt><dd class="down">${Math.round(review.panic)}</dd>
      <dt data-tip="+${AUTHORITY.reviewObjective} if today's request is still met at dawn.">Today's brief ${status === 'failed' ? 'missed' : 'on track'}</dt><dd class="${objective ? 'up' : ''}">+${objective}</dd>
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
          <span class="name">${REQUESTS[id].name}${REQUESTS[id].targeted ? '…' : ''}</span>
          <span class="price">${spec.cost}</span>
          ${check.ok ? '' : `<em class="why">${esc(check.reason)}</em>`}
          ${cooling > 0 ? `<i class="cooldown" style="width:${(cooling * 100).toFixed(0)}%"></i>` : ''}</button>`;
      })
      .join('');
  }

  private ledger(): string {
    const w = this.sim.world;
    const rows = AUTHORITY_SOURCES.filter((s) => w.ledger[s] !== 0 || w.ledgerToday[s] !== 0)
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
