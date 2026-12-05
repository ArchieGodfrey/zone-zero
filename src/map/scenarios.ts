/** Hand-made scenarios on bundled maps: each has its own story, a fixed seed and a best score. */
export interface Scenario {
  /** Bundled map id, also the scenario's id. */
  id: string;
  title: string;
  place: string;
  difficulty: 'Standard' | 'Hard' | 'Severe';
  blurb: string;
  seed: number;
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'york',
    title: 'Behind the Walls',
    place: 'York',
    difficulty: 'Standard',
    blurb: 'A compact old town inside its walls, cut in two by the river. Room to learn, and close enough to reach everyone.',
    seed: 3,
  },
  {
    id: 'edinburgh',
    title: 'The Closes',
    place: 'Edinburgh — Old Town',
    difficulty: 'Hard',
    blurb: 'Narrow closes and tall tenements: survivors hide well here, and so do the dead.',
    seed: 1847,
  },
  {
    id: 'soho',
    title: 'Dead West End',
    place: 'London — Soho',
    difficulty: 'Severe',
    blurb: 'The busiest streets in the country, gone quiet. Plenty to find, and plenty waiting in the dark.',
    seed: 1666,
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
