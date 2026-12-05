import { structureCost } from './structures.ts';
import { DEFENCE, GUN_NEST, WATCHTOWER, type StructureKind } from './config.ts';
import { scaleCost, type Cost } from './types.ts';
import type { Structure, World } from './world.ts';

export type DefenceKind = 'gunNest' | 'watchtower';
export type PathIndex = 0 | 1 | 2;

interface PathSpec {
  name: string;
  /** What each of the four tiers does, in order. */
  tiers: [string, string, string, string];
  costs: [Cost, Cost, Cost, Cost];
}

/**
 * Three ways to upgrade each defence, four tiers each. One path may go to tier 4 and a second to
 * tier 2; the third stays empty, so every defence is a choice of what it is for.
 */
export const DEFENCE_PATHS: Record<DefenceKind, [PathSpec, PathSpec, PathSpec]> = {
  gunNest: [
    {
      name: 'Rapid fire',
      tiers: ['Reloads 20% faster', 'Reloads 35% faster', 'Reloads twice as fast', 'Reloads three times as fast'],
      costs: [{ supplies: 40 }, { supplies: 70, ammo: 20 }, { supplies: 120, ammo: 40 }, { supplies: 200, ammo: 80 }],
    },
    {
      name: 'Heavy calibre',
      tiers: ['Kills brutes in one hit', 'Better aim (+10%)', 'Shots go through to a second zombie', 'Far better aim (+25%), and hurts abominations badly'],
      costs: [{ supplies: 50, ammo: 20 }, { supplies: 80, ammo: 30 }, { supplies: 140, ammo: 60 }, { supplies: 220, ammo: 100 }],
    },
    {
      name: 'Floodlit',
      tiers: ['+3 m range; sees stalkers in range', '+6 m range', '+10 m range; lights 40 m around it', '+14 m range'],
      costs: [{ supplies: 40 }, { supplies: 70 }, { supplies: 110 }, { supplies: 180 }],
    },
  ],
  watchtower: [
    {
      name: 'Range',
      tiers: ['Sees 20% further', 'Sees 40% further', 'Sees 70% further', 'Sees twice as far'],
      costs: [{ supplies: 30 }, { supplies: 60 }, { supplies: 100 }, { supplies: 160 }],
    },
    {
      name: 'Thermal',
      tiers: ['Sees stalkers', 'Sees stalkers further out', 'Spots carriers in homes', 'Spots carriers twice as far'],
      costs: [{ supplies: 50 }, { supplies: 80 }, { supplies: 130 }, { supplies: 200, medicine: 10 }],
    },
    {
      name: 'Signal',
      tiers: ['Gun nests within 40 m aim 5% better', '…10% better', '…15% better', '…25% better'],
      costs: [{ supplies: 40 }, { supplies: 70 }, { supplies: 110 }, { supplies: 170 }],
    },
  ],
};

export const isDefence = (kind: StructureKind): kind is DefenceKind => kind === 'gunNest' || kind === 'watchtower';

const tier = (s: Structure, path: PathIndex) => s.paths?.[path] ?? 0;

/** Whether a path can take its next tier, and if not, why not. */
export function canUpgrade(s: Structure, path: PathIndex): { ok: boolean; why: string } {
  if (!isDefence(s.kind)) return { ok: false, why: 'Only gun nests and watchtowers upgrade' };
  const t = tier(s, path);
  if (t >= 4) return { ok: false, why: 'Fully upgraded' };
  const others = ([0, 1, 2] as PathIndex[]).filter((p) => p !== path).map((p) => tier(s, p));
  if (t === 0 && others.every((o) => o > 0)) return { ok: false, why: 'Only two paths per defence' };
  if (t + 1 > 2 && others.some((o) => o > 2)) return { ok: false, why: 'Only one path past tier 2' };
  return { ok: true, why: '' };
}

export function upgradeCost(s: Structure, path: PathIndex): Cost | null {
  if (!isDefence(s.kind) || tier(s, path) >= 4) return null;
  return DEFENCE_PATHS[s.kind][path].costs[tier(s, path)];
}

export function upgradeDefence(w: World, s: Structure, path: PathIndex): boolean {
  const check = canUpgrade(s, path);
  const cost = upgradeCost(s, path);
  if (!check.ok || !cost || s.dead) {
    if (!check.ok) w.say('info', 'warn', check.why);
    return false;
  }
  if (!w.spend(cost, 'the upgrade', s)) return false;
  s.paths = [tier(s, 0), tier(s, 1), tier(s, 2)];
  s.paths[path]++;
  for (const [r, n] of Object.entries(cost) as [keyof Cost, number][]) s.spent[r] = (s.spent[r] ?? 0) + n;
  if (isDefence(s.kind)) w.say('info', 'good', `${DEFENCE_PATHS[s.kind][path].name} ${s.paths[path]}: ${DEFENCE_PATHS[s.kind][path].tiers[s.paths[path] - 1]}`, s);
  return true;
}

// --- What the tiers do -----------------------------------------------------------------------

const RELOAD = [1, 0.8, 0.65, 0.5, 0.33];
const NEST_RANGE = [0, 3, 6, 10, 14];
const TOWER_RANGE = [1, 1.2, 1.4, 1.7, 2];
const SIGNAL = [0, 0.05, 0.1, 0.15, 0.25];

export const nestReload = (s: Structure) => GUN_NEST.reload * RELOAD[tier(s, 0)];
export const nestDamage = (s: Structure) => (tier(s, 1) >= 4 ? 3 : tier(s, 1) >= 1 ? 2 : 1);
export const nestPierces = (s: Structure) => tier(s, 1) >= 3;
export const nestAim = (s: Structure) => (tier(s, 1) >= 4 ? 0.25 : tier(s, 1) >= 2 ? 0.1 : 0);
export const nestRange = (s: Structure) => GUN_NEST.range + NEST_RANGE[tier(s, 2)];
/** A floodlit nest sees stalkers in its range, and at tier 3 lights the street around it. */
export const nestDetects = (s: Structure) => tier(s, 2) >= 1;
export const nestLight = (s: Structure) => (tier(s, 2) >= 3 ? DEFENCE.floodlitVision : 0);

export const towerVision = (s: Structure) => WATCHTOWER.vision * TOWER_RANGE[tier(s, 0)];
export const towerDetects = (s: Structure) => (tier(s, 1) >= 2 ? towerVision(s) : tier(s, 1) >= 1 ? towerVision(s) * 0.6 : 0);
export const towerSpotsCarriers = (s: Structure) => (tier(s, 1) >= 4 ? towerVision(s) * 2 : tier(s, 1) >= 3 ? towerVision(s) : 0);

/** How much better a gun nest aims thanks to signal towers nearby: the best one counts. */
export function signalBonus(w: World, nest: Structure): number {
  let best = 0;
  for (const t of w.structures) {
    if (t.dead || t.idle || t.kind !== 'watchtower' || Math.hypot(t.x - nest.x, t.y - nest.y) > DEFENCE.signalRadius) continue;
    best = Math.max(best, SIGNAL[tier(t, 2)]);
  }
  return best;
}

// --- Upkeep and selling ----------------------------------------------------------------------

export const upkeepOf = (w: World, kind: StructureKind) => Math.ceil((DEFENCE.upkeep[kind] ?? DEFENCE.upkeepDefault) * w.mods.upkeep);

/**
 * Dawn: every structure costs a little supply to keep manned. Paid from its own district's stores,
 * most useful first (gun nests, then towers, then the rest); whatever cannot be paid stands idle
 * until it is.
 */
export function chargeUpkeep(w: World): { paid: number; idle: number } {
  let paid = 0;
  let idle = 0;
  const order = [...w.structures].filter((s) => !s.dead && s.kind !== 'siren').sort((a, b) => upkeepOf(w, b.kind) - upkeepOf(w, a.kind));
  for (const s of order) {
    const cost = upkeepOf(w, s.kind);
    if (cost <= 0) continue;
    if (w.canAfford({ supplies: cost }, s)) {
      w.spend({ supplies: cost }, 'upkeep', s);
      paid += cost;
      s.idle = false;
    } else {
      s.idle = true;
      idle++;
    }
  }
  return { paid, idle };
}

export function payUpkeep(w: World, s: Structure): boolean {
  if (!s.idle || !w.spend({ supplies: upkeepOf(w, s.kind) }, 'upkeep', s)) return false;
  s.idle = false;
  return true;
}

/** Selling back: most of what went into it within the first minute, half after that. */
export function refundOf(w: World, s: Structure): Cost {
  const share = w.t - s.builtAt < DEFENCE.fullRefundSeconds ? DEFENCE.earlyRefund : DEFENCE.lateRefund;
  const total: Cost = { ...structureCost(w, s.kind) };
  for (const [r, n] of Object.entries(s.spent) as [keyof Cost, number][]) total[r] = (total[r] ?? 0) + n;
  return scaleCost(total, share);
}
