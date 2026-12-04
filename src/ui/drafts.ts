import type { StructureKind, VehicleKind } from '../sim/config.ts';
import { RESOURCES, type Cost, type Stock } from '../sim/types.ts';

export type RoleTool = 'militia' | 'sniper' | 'k9';
export type PointTool = 'checkpoint' | 'squad' | RoleTool | StructureKind;

/** A placement the player has drawn but not yet confirmed: nothing is spent until they do. */
export type Draft =
  | { kind: 'barricade'; x0: number; y0: number; x1: number; y1: number; cost: Cost; fortified?: boolean }
  | { kind: 'point'; tool: PointTool; x: number; y: number; cost: Cost; from?: string }
  /** A vehicle to commission at a base and send to (x, y). */
  | { kind: 'vehicle'; vehicle: VehicleKind; x: number; y: number; from: string; cost: Cost }
  /** A work crew to recruit at a base (x, y is the base, for drawing). */
  | { kind: 'crew'; x: number; y: number; from: string; cost: Cost };

export function draftLabel(d: Draft, names: { vehicle: (k: VehicleKind) => string; structure: (k: StructureKind) => string }): string {
  if (d.kind === 'barricade') return d.fortified ? 'Fortified wall' : 'Barricade';
  if (d.kind === 'vehicle') return names.vehicle(d.vehicle);
  if (d.kind === 'crew') return 'Work crew';
  if (d.tool === 'squad') return 'Squad';
  if (d.tool === 'checkpoint') return 'Checkpoint';
  if (d.tool === 'militia') return 'Militia';
  if (d.tool === 'sniper') return 'Sniper team';
  if (d.tool === 'k9') return 'K9 team';
  return names.structure(d.tool);
}

export function totalCost(costs: readonly Cost[]): Cost {
  const out: Cost = {};
  for (const c of costs) for (const r of RESOURCES) if (c[r]) out[r] = (out[r] ?? 0) + (c[r] ?? 0);
  return out;
}

export const affordable = (cost: Cost, stock: Stock) => RESOURCES.every((r) => (cost[r] ?? 0) <= stock[r]);
