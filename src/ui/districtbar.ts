import type { Selection } from '../render/renderer.ts';
import { wardAt } from '../sim/wards.ts';
import type { Ward, World } from '../sim/world.ts';
import { costHtml, esc } from './dom.ts';

const REFRESH_MS = 250;

/**
 * Top left: the district being looked at (the selected building's or district's, or your own) and
 * its stores, which is what anything built or recruited there will spend.
 */
export class DistrictBar {
  private readonly root: HTMLElement;
  private refreshedAt = 0;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  update(w: World, selection: Selection, ward: Ward | null): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const at =
      selection?.kind === 'shelter' ? selection.shelter : selection?.kind === 'home' ? selection.home : selection?.kind === 'structure' ? selection.structure : null;
    const shown = ward ?? (at ? wardAt(w, at) : undefined) ?? w.wards[0];
    if (!shown) return;
    const yours = shown.status !== 'unclaimed';
    const pool = yours ? w.poolAt(shown) : null;
    const html = `<b>${esc(shown.known ? shown.name : 'Unexplored')}</b>${pool ? costHtml({ supplies: Math.floor(pool.supplies), ammo: Math.floor(pool.ammo), medicine: Math.floor(pool.medicine) }) : '<span class="muted">not yours</span>'}`;
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
  }
}
