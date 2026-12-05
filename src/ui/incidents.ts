import type { EventKind, GameEvent } from '../sim/events.ts';
import type { HotspotKind } from '../sim/hotspots.ts';

/**
 * One visual language for everything that happens: each kind of incident has one icon and one
 * colour, used identically on its toast, its map pin, its screen-edge arrow and the log.
 */
export type IncidentStyle = 'outbreak' | 'shelter' | 'home' | 'edge' | 'squad' | 'barricade' | 'strike' | 'virus' | 'news' | 'good' | 'supply';

const PATH: Record<IncidentStyle, string> = {
  outbreak: '<circle cx="8" cy="5" r="2.6"/><circle cx="4.6" cy="10.4" r="2.6"/><circle cx="11.4" cy="10.4" r="2.6"/><circle cx="8" cy="8.6" r="1.2" fill="#000" opacity=".5"/>',
  shelter: '<path d="M8 1.5l5.5 2v4.2c0 3.3-2.3 5.6-5.5 6.8-3.2-1.2-5.5-3.5-5.5-6.8V3.5z"/>',
  home: '<path d="M8 2l6 5.2V14H10V10H6v4H2V7.2z"/>',
  edge: '<path d="M1 7h3v2H1zm5 0h4v2H6zm6 0h3v2h-3z"/><path d="M8 1l3 3H9v2H7V4H5zM8 15l-3-3h2v-2h2v2h2z"/>',
  squad: '<path d="M2 5l6-3 6 3v3l-6-3-6 3zm0 5l6-3 6 3v3l-6-3-6 3z"/>',
  barricade: '<path d="M1 5h14v4H1zM3 9h2v5H3zm8 0h2v5h-2z"/><path d="M3 5l3 4H4L1 5zm5 0l3 4H9L6 5z" fill="#000" opacity=".35"/>',
  strike: '<circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 0h2v5H7zm0 11h2v5H7zM0 7h5v2H0zm11 0h5v2h-5z"/>',
  virus: '<circle cx="8" cy="8" r="3.6"/><path d="M7.3 0h1.4v4H7.3zm0 12h1.4v4H7.3zM0 7.3h4v1.4H0zm12 0h4v1.4h-4zM2.2 3.2l1-1 2.8 2.8-1 1zm7.8 7.8l1-1 2.8 2.8-1 1zM12.8 2.2l1 1L11 6l-1-1zM5 10l1 1-2.8 2.8-1-1z"/>',
  news: '<path d="M2 2h10v12H3a1 1 0 01-1-1zm10 3h2v8a1 1 0 01-2 0z"/><path d="M4 4h6v2H4zm0 3h6v1H4zm0 2h6v1H4zm0 2h4v1H4z" fill="#000" opacity=".45"/>',
  good: '<path d="M6.4 11.6L2.8 8 1.4 9.4l5 5L14.6 6.2 13.2 4.8z"/>',
  supply: '<path d="M2 5l6-3 6 3v7l-6 3-6-3z"/><path d="M8 8v7M2 5l6 3 6-3" fill="none" stroke="#000" stroke-opacity=".4"/>',
};

/** CSS custom property holding each style's colour. */
export const STYLE_VAR: Record<IncidentStyle, string> = {
  outbreak: '--zombie',
  shelter: '--danger',
  home: '--danger-soft',
  edge: '--danger',
  squad: '--warn',
  barricade: '--warn',
  strike: '--danger',
  virus: '--zombie',
  news: '--news',
  good: '--good',
  supply: '--warn',
};

export const incidentIcon = (style: IncidentStyle) => `<svg class="glyph" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${PATH[style]}</svg>`;

export const ALERT_STYLE: Record<HotspotKind, IncidentStyle> = {
  outbreak: 'outbreak',
  shelter: 'shelter',
  home: 'home',
  edge: 'edge',
  squad: 'squad',
  barricade: 'barricade',
  strike: 'strike',
};

const EVENT_STYLE: Partial<Record<EventKind, IncidentStyle>> = {
  outbreak: 'outbreak',
  'shelter-outbreak': 'outbreak',
  'shelter-attacked': 'shelter',
  'shelter-overrun': 'shelter',
  'home-breached': 'home',
  breach: 'edge',
  'barricade-broken': 'barricade',
  'squad-overrun': 'squad',
  mutation: 'virus',
  starving: 'supply',
  news: 'news',
  unlock: 'good',
  secured: 'shelter',
  plan: 'barricade',
  setpiece: 'edge',
};

/** Where an event belongs: an incident at the top, feedback on the player's own action, or just the log. */
export type Channel = 'incident' | 'feedback' | 'log';

/**
 * Only what needs the player's attention reaches the top of the screen: danger, the news and
 * nightfall. Confirmations ("bus evacuated 20 people") and discoveries stay in the log; finds are
 * marked on the map instead.
 */
export function channelOf(e: GameEvent): Channel {
  if (e.kind === 'find' || e.kind === 'headline') return 'log';
  if (e.severity === 'news' || e.severity === 'danger') return 'incident';
  if (e.kind === 'nightfall' || e.kind === 'run-lost' || e.kind === 'run-won') return 'incident';
  // Progress worth celebrating: a new capability, a building secured, a plan going into action.
  if (e.kind === 'unlock' || e.kind === 'secured' || e.kind === 'plan' || e.kind === 'setpiece') return 'incident';
  // "Not enough materials", "can't reach that spot": the answer to something the player just did.
  if (e.kind === 'info' && e.severity === 'warn') return 'feedback';
  return 'log';
}

export function styleOf(e: GameEvent): IncidentStyle {
  return EVENT_STYLE[e.kind] ?? (e.severity === 'good' ? 'good' : e.severity === 'danger' ? 'shelter' : 'supply');
}
