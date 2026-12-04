import type { Renderer } from '../render/renderer.ts';
import { NIGHT } from '../sim/config.ts';
import { zombieClusters } from '../sim/hotspots.ts';
import { activeOutbreaks } from '../sim/outbreaks.ts';
import type { PanicSource } from '../sim/panic.ts';
import type { World } from '../sim/world.ts';
import { el } from './dom.ts';
import { HoverMenu, type MenuContent, type MenuRow } from './hovermenu.ts';
import type { IncidentStyle } from './incidents.ts';

type TopKey = 'sighted' | 'panic';

const PANIC_LABEL: Record<PanicSource, [string, IncidentStyle]> = {
  bites: ['People bitten', 'outbreak'],
  sightings: ['Zombies seen in the street', 'outbreak'],
  breaches: ['Cordon breaches', 'edge'],
  homes: ['Homes broken into', 'home'],
  shelters: ['Shelters overrun', 'shelter'],
  squads: ['Squads overrun', 'squad'],
  evacuation: ['Evacuation orders', 'news'],
  'shelter-order': ['Shelter orders', 'news'],
  hunger: ['Shelters out of rations', 'supply'],
  strike: ['Air strikes', 'strike'],
  'stay-order': ['Stay-at-home orders', 'good'],
  quiet: ['Quiet streets', 'good'],
  community: ['Community buildings open', 'good'],
  food: ['Food handed out', 'good'],
  radio: ['Radio broadcasts', 'news'],
  curfew: ['Night curfew', 'news'],
  fireworks: ['Fireworks', 'strike'],
};

/** Below this much change in the last minute, a cause isn't worth listing. */
const MIN_FLOW = 0.1;

/** The top bar's breakdowns: what's been sighted and where, and what's driving panic. */
export function topMenus(root: HTMLElement, w: World, renderer: Renderer, flyTo: (x: number, y: number) => void): HoverMenu<TopKey> {
  const triggers = new Map<TopKey, HTMLElement>([
    ['sighted', el('sighted-toggle')],
    ['panic', el('panic-toggle')],
  ]);
  const content = (key: TopKey): MenuContent => (key === 'sighted' ? sighted(w, renderer, flyTo) : panic(w));
  return new HoverMenu(root, triggers, content, 'below');
}

function sighted(w: World, renderer: Renderer, flyTo: (x: number, y: number) => void): MenuContent {
  const now: MenuRow[] = zombieClusters(w, true).map((c) => ({
    icon: 'outbreak',
    label: `${c.count} in sight`,
    detail: w.places.describe(c.x, c.y),
    pick: () => flyTo(c.x, c.y),
  }));
  // Groups that share a place name read as one sighting.
  const byPlace = new Map<string, { x: number; y: number; count: number; age: number }>();
  for (const s of renderer.lastSeen(w)) {
    const place = w.places.describe(s.x, s.y);
    const g = byPlace.get(place);
    if (g) {
      g.count += s.count;
      g.age = Math.min(g.age, s.age);
    } else byPlace.set(place, { ...s });
  }
  const earlier: MenuRow[] = [...byPlace].map(([place, s]) => ({
    icon: 'virus',
    label: `${s.count} last seen ${Math.max(1, Math.round(s.age))} s ago`,
    detail: place,
    pick: () => flyTo(s.x, s.y),
  }));
  const sites: MenuRow[] = activeOutbreaks(w).map((o) => ({
    icon: o.precise ? 'outbreak' : 'virus',
    label: o.precise ? 'Outbreak not yet contained' : 'Unconfirmed reports',
    detail: o.place,
    pick: () => flyTo(o.x, o.y),
  }));
  const hidden = w.zombies.some((z) => !z.dead && !z.visible);
  return {
    title: hidden ? 'Sighted · more out there' : 'Sighted',
    rows: [...now, ...earlier, ...sites],
    empty: hidden ? 'None in sight, but some are still out there.' : 'No zombies left that anyone knows of.',
  };
}

function panic(w: World): MenuContent {
  const rows: MenuRow[] = (Object.entries(w.panicFlow) as [PanicSource, number][])
    .filter(([, v]) => Math.abs(v) >= MIN_FLOW)
    .sort((a, b) => b[1] - a[1])
    .map(([source, v]) => {
      const [label, icon] = PANIC_LABEL[source];
      return { icon, label, detail: v > 0 ? 'Raising panic' : 'Calming people', value: `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`, tone: v > 0 ? 'up' : 'down' };
    });
  if (w.dark > 0.2) {
    rows.push({ icon: 'virus', label: 'Night', detail: `Everything frightens people ${Math.round(NIGHT.panicGain * w.dark * 100)}% more`, value: '' });
  }
  return { title: `Panic ${Math.round(w.panic)} · last minute`, rows, empty: 'Nothing is moving panic right now.' };
}
