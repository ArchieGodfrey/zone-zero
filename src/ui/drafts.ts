import type { StructureKind } from '../sim/config.ts';
import { RESOURCES, type Cost, type Stock } from '../sim/types.ts';

export type PointTool = 'checkpoint' | 'squad' | StructureKind;

/** A placement the player has drawn but not yet confirmed: nothing is spent until they do. */
export type Draft =
  | { kind: 'barricade'; x0: number; y0: number; x1: number; y1: number; cost: Cost }
  | { kind: 'point'; tool: PointTool; x: number; y: number; cost: Cost; from?: string };

export function totalCost(costs: readonly Cost[]): Cost {
  const out: Cost = {};
  for (const c of costs) for (const r of RESOURCES) if (c[r]) out[r] = (out[r] ?? 0) + (c[r] ?? 0);
  return out;
}

export const affordable = (cost: Cost, stock: Stock) => RESOURCES.every((r) => (cost[r] ?? 0) <= stock[r]);
