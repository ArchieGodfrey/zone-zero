export interface CampaignState {
  /** Why the run ended, once it has. */
  outcome: string | null;
  /** People healthy at the end, the score. */
  saved: number;
}
