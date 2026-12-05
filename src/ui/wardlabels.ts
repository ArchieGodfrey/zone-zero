import type { Renderer } from '../render/renderer.ts';
import { PARTIES } from '../sim/config.ts';
import { canAnnex, compliance, explorable, type PartySize } from '../sim/wards.ts';
import type { Ward, World } from '../sim/world.ts';
import { costHtml, esc } from './dom.ts';

const REFRESH_MS = 400;
/** Known districts are named only when the camera is pulled well back; up close the streets speak. */
const KNOWN_NAMES_BELOW_ZOOM = 0.7;
/** Unknown labels sit on the fog cloud, so they stay put on it while the camera pans and tilts. */
const FOG_LABEL_Z = 32;

/**
 * A label at the middle of every district you know (shown when zoomed out) and of the unexplored
 * ones next to them. An unexplored label opens into the three party sizes.
 */
export class WardLabels {
  private readonly root: HTMLElement;
  private readonly labels: HTMLDivElement[] = [];
  private refreshedAt = 0;
  private open = -1;
  private wards: Ward[] = [];
  onPick: (ward: Ward) => void = () => {};
  onParty: (ward: Ward, size: PartySize) => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ward-labels game-ui';
    // Straight after the map, so every panel stacks above the labels.
    parent.after(this.root);
    this.root.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const party = t.closest<HTMLButtonElement>('button[data-party]');
      const label = t.closest<HTMLElement>('[data-ward]');
      if (!label) return;
      const ward = this.wards[Number(label.dataset.ward)];
      if (party) {
        if (party.disabled) return;
        this.open = -1;
        this.refreshedAt = 0;
        this.onParty(ward, party.dataset.party as PartySize);
        return;
      }
      if (!t.closest('.ward-head')) return;
      if (ward.known) {
        this.onPick(ward);
        return;
      }
      this.open = this.open === ward.id ? -1 : ward.id;
      this.refreshedAt = 0;
    });
  }

  update(w: World, renderer: Renderer): void {
    this.wards = w.wards;
    while (this.labels.length < w.wards.length) {
      const b = document.createElement('div');
      b.className = 'ward-label';
      b.dataset.ward = String(this.labels.length);
      this.root.append(b);
      this.labels.push(b);
    }
    const refresh = performance.now() - this.refreshedAt > REFRESH_MS;
    if (refresh) this.refreshedAt = performance.now();
    const far = renderer.zoom < KNOWN_NAMES_BELOW_ZOOM;
    w.wards.forEach((ward, k) => {
      const b = this.labels[k];
      const p = renderer.groundToScreen(ward.x, ward.y, ward.known ? 0 : FOG_LABEL_Z);
      b.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -14px)`;
      if (!refresh) return;
      if (!ward.known) {
        // Districts out of reach stay nameless under the fog; the next ones out invite a party.
        b.hidden = !explorable(w, ward);
        if (b.hidden && this.open === ward.id) this.open = -1;
        b.dataset.status = 'unknown';
        const html = `<button class="ward-head"><b>Unexplored</b><small>Send a party</small></button>${this.open === ward.id ? this.partyCards(w) : ''}`;
        if (b.innerHTML !== html) b.innerHTML = html;
        return;
      }
      b.hidden = !far;
      const open = ward.status === 'unclaimed' && canAnnex(w, ward).ok;
      b.dataset.status = open ? 'open' : ward.status;
      const html = `<button class="ward-head"><b>${esc(ward.name)}</b><small>${ward.status === 'unclaimed' ? (open ? 'Can annex' : 'Not yours') : ward.status === 'developed' ? 'Developed' : 'Yours'} · ${compliance(w, ward)}%</small></button>`;
      if (b.innerHTML !== html) b.innerHTML = html;
    });
  }

  private partyCards(w: World): string {
    const day = w.phase === 'day' || w.status === 'preparing';
    const cards = (Object.keys(PARTIES) as PartySize[])
      .map((size) => {
        const spec = PARTIES[size];
        const ok = day && w.canAfford(spec.cost);
        return `<button class="party-card" data-party="${size}" ${ok ? '' : 'disabled'}><b>${size[0].toUpperCase()}${size.slice(1)} party</b><span>${costHtml(spec.cost)}</span><em>${Math.round(spec.chance * 100)}%</em></button>`;
      })
      .join('');
    return `<div class="party-cards">${cards}${day ? '' : '<small>Parties set out by day</small>'}</div>`;
  }
}
