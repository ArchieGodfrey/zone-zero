import { directiveAtCell } from './directives.ts';
import { enterHome } from './homes.ts';
import { admit, refreshAccepting } from './shelters.ts';
import type { Home, Point, Shelter, World } from './world.ts';

/** The nearest shelter still taking people in. */
export function nearestAccepting(w: World, at: Point): Shelter | undefined {
  let best: Shelter | undefined;
  let bestD = Infinity;
  for (const s of w.shelters) {
    if (!s.active || s.overrun || !s.accepting) continue;
    const d = Math.hypot(s.x - at.x, s.y - at.y);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function nearestHome(w: World, at: Point): Home | undefined {
  let best: Home | undefined;
  let bestD = Infinity;
  for (const h of w.homes) {
    if (!h.active || h.breached) continue;
    const d = Math.hypot(h.x - at.x, h.y - at.y);
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

/**
 * Time is stopped by day, so nobody is left walking: homes under a shelter order empty into their
 * shelter at once, and anyone out on the street is already where they were going.
 */
export function settlePeople(w: World): void {
  for (const h of w.homes) {
    if (!h.active || h.breached || h.residents === 0 || directiveAtCell(w, h.cell) !== 'shelter') continue;
    const s = h.targetShelter >= 0 && w.shelters[h.targetShelter].accepting ? w.shelters[h.targetShelter] : nearestAccepting(w, h);
    if (!s) continue;
    while (h.residents > 0 && s.accepting) {
      h.residents--;
      s.occupants++;
      refreshAccepting(w, s);
    }
  }
  for (const c of w.civilians) {
    if (c.dead) continue;
    const target = c.intent === 'shelter' ? (c.targetShelter >= 0 && w.shelters[c.targetShelter].accepting ? w.shelters[c.targetShelter] : nearestAccepting(w, c)) : undefined;
    if (target && admit(w, target, c)) {
      c.dead = true;
      continue;
    }
    const home = nearestHome(w, c);
    if (home && enterHome(home, c)) c.dead = true;
  }
  w.civilians = w.civilians.filter((c) => !c.dead);
}
