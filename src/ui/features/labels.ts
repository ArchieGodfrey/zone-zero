import type { Renderer } from '../../render/renderer.ts';
import type { NameSign } from '../../render/names.ts';
import type { Sim } from '../../game/sim.ts';
import { isCured } from '../../game/features/cure/queries.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { districtIncome, isQuarantining, isSealed } from '../../game/features/measures/queries.ts';
import type { District } from '../../game/features/city/types.ts';
import type { World } from '../../game/core/world.ts';
import { linesInto } from '../../game/features/transport/queries.ts';
import { percent } from '../dom.ts';

const REFRESH_MS = 400;

/** What each district's sign says: its name and what is known of its outbreak. */
export class DistrictLabels {
  private readonly sim: Sim;
  private refreshedAt = 0;
  private selected: number | null = null;

  constructor(sim: Sim) {
    this.sim = sim;
  }

  update(renderer: Renderer, selected: number | null): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS && selected === this.selected) return;
    this.refreshedAt = now;
    this.selected = selected;
    const w = this.sim.world;
    renderer.syncNames(
      w.city.districts.map((d): NameSign => {
        const r = reported(w, d);
        const m = w.measures.byDistrict[d.id];
        const quarantining = isQuarantining(w, d);
        const tone = isCured(w, d) ? 'cured' : isSealed(w, d) || quarantining ? 'sealed' : r.cases + r.unwell > 0 ? 'cases' : 'quiet';
        const parts = [r.sick ? `${r.sick} sick` : '', r.unwell ? `${r.unwell} unwell` : '', r.turned ? `${r.turned} turned` : '', r.share !== null ? `${percent(r.share)} tested` : ''].filter(Boolean);
        const station = linesInto(w, d).some((l) => l.kind !== 'bus') ? 'Station · ' : '';
        const detail = station + (tone === 'cured' ? 'Cured' : parts.length ? parts.join(' · ') : 'No reports');
        const active = tone !== 'quiet' || m.testing || m.curfew || m.quarantine || m.panicking || m.trust < 0.5 || r.share !== null;
        return { name: d.name, detail: quarantining ? `Quarantining… · ${detail}` : tone === 'sealed' ? `Quarantined · ${detail}` : detail, tone, selected: selected === d.id, active, trust: m.trust, trustText: trustText(w, d) };
      }),
    );
  }
}

/** Trust, and what the district earns a minute. */
function trustText(w: World, d: District): string {
  const m = w.measures.byDistrict[d.id];
  const level = `Authority ${percent(m.trust)}`;
  if (m.panicking) return `${level} · panic`;
  return `${level} · +$${Math.round(districtIncome(w, d) * 60)}/min`;
}
