export const RESOURCES = ['materials', 'rations', 'ammo', 'medicine', 'fuel'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Stock = Record<Resource, number>;
export type Cost = Partial<Stock>;

export const emptyStock = (): Stock => ({ materials: 0, rations: 0, ammo: 0, medicine: 0, fuel: 0 });

export const DIRECTIVES = ['stay', 'shelter', 'evacuate'] as const;
export type Directive = (typeof DIRECTIVES)[number];

/** Directive-grid value: 0 follows the zone-wide directive, otherwise DIRECTIVES[value - 1]. */
export const directiveCode = (d: Directive | null) => (d === null ? 0 : DIRECTIVES.indexOf(d) + 1);

export type Intent = 'idle' | 'home' | 'shelter' | 'evacuate' | 'flee';

export function scaleCost(cost: Cost, factor: number): Cost {
  const out: Cost = {};
  for (const [r, v] of Object.entries(cost) as [Resource, number][]) out[r] = Math.round(v * factor);
  return out;
}

export function describeCost(cost: Cost): string {
  return (Object.entries(cost) as [Resource, number][]).map(([r, v]) => `${v} ${r}`).join(' + ');
}
