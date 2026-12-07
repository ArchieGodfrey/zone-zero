export interface WardsState {
  /** Confirmed patients held in quarantine, by hospital (shelter id). */
  held: Record<number, number>;
  /** Patients taken in so far, and teams lost to one turning on the way. */
  admitted: number;
  teamsLost: number;
}
