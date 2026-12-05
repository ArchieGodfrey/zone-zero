import type { AbilityId } from './types.ts';

export const ABILITIES = {
  squad: { name: 'Squad', key: '1', cost: 40, cooldown: 0, blurb: 'Sends a squad from the command post, by road, to where you click. It holds there and shoots what comes near.' },
  siren: { name: 'Siren', key: '2', cost: 20, cooldown: 15, blurb: 'For a while, every zombie in earshot walks towards it. Lead them into your squads.' },
  strike: { name: 'Strike', key: '3', cost: 80, cooldown: 45, blurb: 'After a short warning, kills everything in a small area: anyone in the homes there too.' },
  barricade: { name: 'Barricade', key: '4', cost: 2, cooldown: 0, blurb: 'Drag across a street. The dead go round, or batter through where there is no way round. Cost per 3 m.' },
} satisfies Record<AbilityId, { name: string; key: string; cost: number; cooldown: number; blurb: string }>;

export const SIREN = { radius: 140, seconds: 18 };
export const STRIKE = { radius: 22, delay: 3, trust: 0.12 };
export const BARRICADE = { hp: 12, maxCells: 30 };
