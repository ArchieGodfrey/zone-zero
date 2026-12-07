import type { World } from '../../core/world.ts';

/** Takes a test kit for one test; false, and counted against the shortfall, if there are none. */
export function useKit(w: World): boolean {
  if (w.testing.kits >= 1) {
    w.testing.kits -= 1;
    return true;
  }
  w.testing.shortBy++;
  return false;
}
