export interface RunRecord {
  best?: number;
  isNewBest: boolean;
}

const key = (daily: string) => `zone-zero:daily:${daily}`;

export function bestScore(daily: string): number | undefined {
  const value = Number(localStorage.getItem(key(daily)));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function recordScore(daily: string | undefined, score: number): RunRecord {
  if (!daily) return { isNewBest: false };
  const best = bestScore(daily);
  if (best !== undefined && best >= score) return { best, isNewBest: false };
  localStorage.setItem(key(daily), String(score));
  return { best: score, isNewBest: true };
}
