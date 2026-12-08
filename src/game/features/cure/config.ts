import type { BreakthroughId, CureModId } from './types.ts';

export const CURE = {
  /** As research passes each of these, the labs make a breakthrough: you pick one of the two. The first comes early. */
  milestones: [
    { at: 0.1, options: ['moreScientists', 'fastDiagnosis'] },
    { at: 0.25, options: ['rapidTests', 'contactTracing'] },
    { at: 0.5, options: ['antivirals', 'sedation'] },
    { at: 0.75, options: ['fieldLabs', 'massProduction'] },
  ] satisfies { at: number; options: [BreakthroughId, BreakthroughId] }[],
  breakthroughs: {
    moreScientists: { name: 'More scientists', effect: 'Twice as many scientists, shared between the hospitals', mods: { scientists: 2 } },
    fastDiagnosis: { name: 'Rapid diagnosis', effect: 'Hospitals test each home’s samples in half the time', mods: { diagnosis: 0.5 } },
    rapidTests: { name: 'Rapid tests', effect: 'Half as many people again come to every test centre, and station screening finds half as many carriers again', mods: { visits: 1.5, screening: 1.5 } },
    contactTracing: { name: 'Contact tracing', effect: 'Hidden cases living with a known one are twice as likely to come in', mods: { traced: 2 } },
    antivirals: { name: 'Antivirals', effect: 'The newly sick take half as long again to turn', mods: { turnDelay: 1.5 } },
    sedation: { name: 'Sedation', effect: 'Someone turning at home bites far fewer of the people they live with', mods: { housemateBite: 0.35 } },
    fieldLabs: { name: 'Field labs', effect: 'Every lab studies samples twice as fast', mods: { labSpeed: 2 } },
    massProduction: { name: 'Mass production', effect: 'The cure reaches each district twice as fast', mods: { rollout: 0.5 } },
  } satisfies Record<BreakthroughId, { name: string; effect: string; mods: Partial<Record<CureModId, number>> }>,
  /** Once research reaches this, scientists go out to new reports by themselves (Field protocol). */
  fieldProtocolAt: 0.1,
  /** The first lab is free; each one after costs this, and this much more than the last. More labs are how research goes faster. */
  openLab: { cost: 60, step: 40 },
  /** Samples a lab studies a second, and research each one is worth. */
  samplesPerSecond: 0.25,
  researchPerSample: 0.006,
  /** A lab works only while its district is under control: below this true infection. */
  controlBelow: 0.1,
  /** Samples studied before the labs can say how long each sick person has left. */
  knowTurningAfter: 6,
  /** Seconds for the cure to reach each district once it is ready. */
  rolloutSeconds: 12,
} as const;
