import type { PoiKind } from '../../../map/types.ts';

export const TESTING = {
  /** One shared supply of test kits: what there is at the start, the most there can be, and how fast more come in. */
  kits: { start: 80, max: 120, perSecond: 0.8 },
  /** At most one warning this often that tests are going undone for want of kits. */
  kitWarnSeconds: 45,
  /** Visits to the test centre a second per thousand people, at full trust, by day. */
  visitsPerThousand: 2.5,
  /** Share of visits that still come with no trust at all: the worried go whatever you say. */
  untrustingShare: 0.4,
  /** At night, visits fall to this share. */
  nightShare: 0.3,
  /** How much likelier than anyone else the unwell, and the hidden infected (contacts traced), are to come. */
  unwellBias: 80,
  /** Cases already known (bitten, or the first reported) come in to be isolated before anyone. */
  confirmedBias: 120,
  hiddenBias: 8,
  /** Contact tracing: the hidden infected living with a confirmed case are this much likelier again. */
  tracedBias: 6,
  /** Metres a second: people go to be tested with some purpose. */
  speed: 4,
  /** Further than this from the centre, people drive there instead, this fast. */
  walkUpToM: 120,
  driveSpeed: 10,
  /** A test centre goes within this far of the district's middle, so nobody walks across town. */
  centreWithinM: 220,
  maxVisitors: 240,
  /** Buildings that become test centres, in order of preference; failing those, the district's largest home. */
  centreKinds: ['school', 'community', 'pharmacy', 'supermarket'] satisfies PoiKind[],
  /** Spread across a border with booths on it, against one without. */
  boothCut: 0.5,
  /** A car this close to a booth has been checked. */
  boothCatchM: 8,
  /** Results are reported at most this often per district. */
  reportEverySeconds: 6,
  /** How long a positive result stays marked on the map. */
  markSeconds: 6,
} as const;
