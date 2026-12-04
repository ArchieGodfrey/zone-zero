import type { UnlockId, UnlockSource } from '../sim/unlocks.ts';

/** One 16×16 pictogram per capability, filled with currentColor. */
export const UNLOCK_ICON: Record<UnlockId, string> = {
  testingTent: '<path d="M8 2l7 12H1z"/><path d="M8 7l2.4 7H5.6z" fill="#000" opacity=".45"/>',
  fieldHospital: '<path d="M2 3h12v10H2z" opacity=".35"/><path d="M6.8 4.5h2.4v2.3h2.3v2.4H9.2v2.3H6.8V9.2H4.5V6.8h2.3z"/>',
  foodPoint: '<path d="M1 7h14a7 6 0 01-14 0z"/><path d="M5 2c0 1.5 1 1.5 1 3M9 2c0 1.5 1 1.5 1 3" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  generator: '<path d="M9.5 1L3 9h4l-1.5 6L13 7H9z"/>',
  noiseTrap: '<path d="M2 6h3l4-3v10l-4-3H2z"/><path d="M11 5a4 4 0 010 6M12.6 3.4a6.5 6.5 0 010 9.2" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  fortifiedWall: '<path d="M1 3h6v3H1zm8 0h6v3H9zM1 7.5h3v3H1zm5 0h4v3H6zm6 0h3v3h-3zM1 12h6v3H1zm8 0h6v3H9z"/>',
  militia: '<circle cx="8" cy="4" r="2.6"/><path d="M3 15c0-4 2.2-6 5-6s5 2 5 6z"/>',
  sniper: '<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7.3 0h1.4v5H7.3zm0 11h1.4v5H7.3zM0 7.3h5v1.4H0zm11 0h5v1.4h-5z"/>',
  k9: '<ellipse cx="8" cy="11" rx="3.6" ry="3"/><circle cx="3.2" cy="7" r="1.6"/><circle cx="6" cy="4" r="1.6"/><circle cx="10" cy="4" r="1.6"/><circle cx="12.8" cy="7" r="1.6"/>',
  apc: '<path d="M1 8l2-3h9l3 3v4H1z"/><path d="M6 3h5v2H6z"/><circle cx="4" cy="12.5" r="1.6" fill="#000" opacity=".45"/><circle cx="12" cy="12.5" r="1.6" fill="#000" opacity=".45"/>',
  heli: '<path d="M1 3h14v1.2H1z"/><path d="M7.4 4h1.2v2H7.4z"/><path d="M3 8c0-1.5 1.5-2.2 5-2.2s5 .7 5 2.2v2c0 1.3-1.5 2-5 2s-5-.7-5-2z"/><path d="M1 13h14v1H1z"/>',
  decoy: '<path d="M1 9l2-3h10l2 3v3H1z"/><path d="M6.5 2.5h3v3h-3z"/><path d="M4 2l1.5 1.5M12 2l-1.5 1.5" stroke="currentColor" stroke-width="1.2"/>',
  radio: '<path d="M7.3 6h1.4v9H7.3z"/><circle cx="8" cy="5" r="1.4"/><path d="M5 2.5a4 4 0 000 5M11 2.5a4 4 0 010 5M3 1a6.5 6.5 0 000 8M13 1a6.5 6.5 0 010 8" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  fireworks: '<path d="M8 1l1.4 4.6L14 4l-3 3.6 4 2.4-4.8.2L11 15 8 11.2 5 15l.8-4.8L1 10l4-2.4L2 4l4.6 1.6z"/>',
  firebreak: '<path d="M8 2l6 5v7H2V7z" opacity=".4"/><path d="M3.5 5l9 9M12.5 5l-9 9" stroke="currentColor" stroke-width="2"/>',
  closeBridge: '<path d="M1 9h14v1.5H1z"/><path d="M2 10.5c0-3 2.7-5 6-5s6 2 6 5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6.5 3h3v12h-3z"/>',
  vaccinate: '<path d="M10.5 1.5l4 4-1 1-1-1-6 6-2-2 6-6-1-1z"/><path d="M4.5 11.5l-3 3" stroke="currentColor" stroke-width="1.5"/>',
  curfew: '<path d="M11 1.5a6.5 6.5 0 106 8.5 5 5 0 01-6-8.5z"/>',
  patrols: '<path d="M8 2.5a5.5 5.5 0 105.4 6.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2l3 3.8-4.6.6z"/>',
  corridors: '<path d="M1 11c3 0 3-6 7-6s4 6 7 6" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 8.5l3.5 2.5-3.5 2.5z"/>',
  contingency: '<path d="M3 1h1.5v14H3z"/><path d="M4.5 2h9l-2.5 3.5 2.5 3.5h-9z"/>',
  fallback: '<path d="M1 12h14v2.5H1z"/><path d="M7 1h2v6h3l-4 4-4-4h3z"/>',
  sectors: '<path d="M1 1h6.5v6.5H1zm7.5 0H15v6.5H8.5zM1 8.5h6.5V15H1z"/><path d="M8.5 8.5H15V15H8.5z" opacity=".4"/>',
  sealHome: '<path d="M8 1.5l6 5V15H2V6.5z" opacity=".4"/><path d="M5 9h6v5H5z"/><path d="M6.2 9V7.5a1.8 1.8 0 013.6 0V9" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  specialise: '<path d="M10.5 1a4 4 0 00-3.8 5.3L1.5 11.5a1.8 1.8 0 002.5 2.5l5.2-5.2A4 4 0 0014.5 4l-2.2 2.2-2-.5-.5-2z"/>',
  tipLine: '<path d="M3 1h3l1.2 3.5L5.5 6a8.5 8.5 0 004.5 4.5l1.5-1.7L15 10v3a2 2 0 01-2 2C6.4 15 1 9.6 1 3a2 2 0 012-2z"/>',
  thermal: '<path d="M1 8s2.6-5 7-5 7 5 7 5-2.6 5-7 5-7-5-7-5z" opacity=".45"/><circle cx="8" cy="8" r="3"/><circle cx="8" cy="8" r="1.2" fill="#000" opacity=".5"/>',
  watch: '<path d="M8 1.5l6.5 5.5H13v8H3V7H1.5z" opacity=".4"/><path d="M3.5 10.5S5.4 8 8 8s4.5 2.5 4.5 2.5S10.6 13 8 13s-4.5-2.5-4.5-2.5z"/>',
  research: '<path d="M5.5 1h5v1.4h-1V6l4.3 7.2A1.2 1.2 0 0112.8 15H3.2a1.2 1.2 0 01-1-1.8L6.5 6V2.4h-1z"/>',
};

export const SOURCE_ICON: Record<UnlockSource['kind'], string> = {
  start: '<circle cx="8" cy="8" r="4"/>',
  doctrine: '<path d="M3 2h10v12H3z" opacity=".5"/><path d="M5 5h6v1.4H5zm0 3h6v1.4H5z"/>',
  standing: '<path d="M8 1l2.1 4.6 5 .5-3.8 3.4 1.1 4.9L8 11.9l-4.4 2.5 1.1-4.9L.9 6.1l5-.5z"/>',
  building: '<path d="M2 15V6l6-4 6 4v9h-4v-4H6v4z"/>',
  equipment: '<path d="M2 5l6-3 6 3v7l-6 3-6-3z"/>',
  research: UNLOCK_ICON.research,
  request: '<circle cx="8" cy="6" r="4.5"/><path d="M5 10l-1.5 5L8 13l4.5 2L11 10z"/>',
};

export const svgIcon = (paths: string, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${paths}</svg>`;
