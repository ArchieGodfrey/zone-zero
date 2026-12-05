import type { PoiKind } from '../map/types.ts';
import { EQUIPMENT_TEXT } from '../sim/exploration.ts';
import { clearSeconds } from '../sim/clearing.ts';
import { UNLOCKS, type UnlockId, type UnlockSource } from '../sim/unlocks.ts';
import type { World } from '../sim/world.ts';

const POI_NAME: Record<PoiKind, string> = {
  hospital: 'a hospital',
  police: 'a police station',
  fire: 'a fire station',
  school: 'a school',
  pharmacy: 'a pharmacy',
  supermarket: 'a supermarket',
  hardware: 'a hardware store',
  fuel: 'a fuel station',
  community: 'a community centre',
};

/** One way to earn an unlock, with how far along it is when that can be measured (0–1). */
export function sourceText(w: World, s: UnlockSource, id?: UnlockId): { text: string; progress?: number } {
  switch (s.kind) {
    case 'start':
      return { text: 'Available from the start' };
    case 'blueprint': {
      const plans = w.finds.find((f) => f.kind === 'blueprint' && f.blueprint === id && !f.collected);
      return { text: plans?.discovered ? `Collect the plans ${w.places.describe(plans.x, plans.y)}` : 'Find its plans somewhere in the city' };
    }
    case 'building': {
      const holding = w.shelters.filter((x) => x.kind === s.poi && x.active && !x.secured);
      const best = holding.reduce((m, x) => Math.max(m, x.securedFor), 0);
      const most = holding.reduce((m, x) => Math.max(m, x.securedFor / clearSeconds(x)), 0);
      return { text: `Clear ${POI_NAME[s.poi]}: send a squad in`, progress: best > 0 ? Math.min(1, most) : undefined };
    }
    case 'equipment':
      return { text: `Find ${EQUIPMENT_TEXT[s.id].name.toLowerCase()} in a building` };
    case 'research':
      return { text: `Hospital research (${Math.round(w.vaccineResearch * 100)}%, ready at 50%)`, progress: Math.min(1, w.vaccineResearch / 0.5) };
  }
}

/** Every way to earn an unlock, joined as one line. */
export function howToUnlock(w: World, id: UnlockId): string {
  return UNLOCKS[id].sources.map((s) => sourceText(w, s, id).text).join(' · or ');
}
