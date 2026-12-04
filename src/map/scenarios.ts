/** Hand-made missions on bundled maps: each has its own story, a fixed outbreak and a best score. */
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
    title: 'First Contact',
    place: 'York',
    difficulty: 'Standard',
    blurb: 'Patients turning violent inside the city walls. A compact centre with a river to hold and room to learn.',
    seed: 3,
  },
  {
    id: 'edinburgh',
    title: 'Old Town Lockdown',
    place: 'Edinburgh — Old Town',
    difficulty: 'Hard',
    blurb: 'Narrow closes and tall tenements: the infected stay hidden until they are on top of you.',
    seed: 1847,
  },
  {
    id: 'soho',
    title: 'West End Panic',
    place: 'London — Soho',
    difficulty: 'Severe',
    blurb: 'The busiest streets in the country, packed with people and nowhere to put them.',
    seed: 1666,
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
