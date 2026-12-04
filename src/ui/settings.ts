const KEY = 'zone-zero:settings';

export interface Settings {
  /** Placements are drafted first and only paid for when confirmed. */
  confirmPlacements: boolean;
  /** The camera pans to where a new order sets out from. */
  followOrders: boolean;
  /** Arcs from each unit to where it is headed. */
  routeArcs: boolean;
  shadows: boolean;
  /** Silhouettes of people hidden behind buildings. */
  ghosts: boolean;
  /** Screen-edge arrows towards urgent alerts off-screen. */
  alertArrows: boolean;
  /** Multiplier on wheel and pinch zoom speed. */
  zoomSpeed: number;
  /** Dragging sideways turns the camera the other way. */
  invertX: boolean;
}

const DEFAULTS: Settings = {
  confirmPlacements: true,
  followOrders: true,
  routeArcs: true,
  shadows: true,
  ghosts: true,
  alertArrows: true,
  zoomSpeed: 1,
  invertX: true,
};

function load(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Player preferences, kept in localStorage. Read the live values from `settings`. */
export const settings: Settings = load();

const listeners: (() => void)[] = [];

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value;
  localStorage.setItem(KEY, JSON.stringify(settings));
  for (const l of listeners) l();
}

export function onSettingsChange(listener: () => void): void {
  listeners.push(listener);
}
