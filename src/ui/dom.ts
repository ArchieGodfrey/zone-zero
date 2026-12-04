import { RESOURCE_COLOR, toCss } from '../render/palette.ts';
import { CLOCK } from '../sim/config.ts';
import { RESOURCES, type Cost, type Resource } from '../sim/types.ts';

export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Names come from OpenStreetMap, so anything interpolated into HTML is escaped. */
export const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const clock = (t: number) =>
  `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const DAY_START_MINUTES = 6 * 60;

/** The in-game clock at simulated time t, starting at 06:00. */
export function dayClock(t: number): string {
  const minutes = (DAY_START_MINUTES + Math.floor(t * CLOCK.minutesPerSecond)) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

const RESOURCE_ICON: Record<Resource, string> = {
  materials: '<path d="M1 9h6v4H1zM9 9h6v4H9zM5 4h6v4H5z"/>',
  rations: '<path d="M3 3h10v2H3zM4 6h8v8H4z"/>',
  ammo: '<path d="M5 6l3-5 3 5v9H5z"/>',
  medicine: '<path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4z"/>',
  fuel: '<path d="M3 2h7v12H3zM11 5l3 2v6h-2V8l-1-1z"/>',
};

export const resourceIcon = (r: Resource) =>
  `<svg class="icon" viewBox="0 0 16 16" fill="${toCss(RESOURCE_COLOR[r])}" aria-hidden="true">${RESOURCE_ICON[r]}</svg>`;

/** A cost as coloured icon + amount pairs, e.g. for buttons. */
export function costHtml(cost: Cost): string {
  return RESOURCES.filter((r) => cost[r])
    .map((r) => `<span class="cost">${resourceIcon(r)}${cost[r]}</span>`)
    .join('');
}
