import type { World } from '../../core/world.ts';

/** Pays for something out of authority, or says why not. */
export function spendAuthority(w: World, amount: number, what: string): boolean {
  if (w.measures.authority < amount) {
    w.say('measure', 'warn', `${what} needs ${Math.ceil(amount)} authority`);
    return false;
  }
  w.measures.authority -= amount;
  return true;
}
