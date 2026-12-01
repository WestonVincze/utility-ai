/**
 * Selection functions pick one candidate from the winning priority tier.
 * Every candidate they receive has a score above 0.
 */
import type { Candidate, SelectionFunction } from "./types.js";

/** Highest score wins; exact ties are broken randomly. The Reasoner's default. */
export const best: SelectionFunction = (candidates, random) => {
  let top = candidates[0];
  let ties = 1;
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.score > top.score) {
      top = c;
      ties = 1;
    } else if (c.score === top.score && random() * ++ties < 1) {
      // Reservoir sampling: each tied candidate ends up chosen with equal probability.
      top = c;
    }
  }
  return top;
};

export interface WeightedRandomOptions {
  /** Only consider candidates scoring at least this fraction of the best score (0–1). Default 0. */
  threshold?: number;
  /** Only consider the N highest-scoring candidates. Default: all. */
  top?: number;
}

/**
 * Picks randomly, with probability proportional to score. Adds variety while
 * still favouring good options. Narrow it with `threshold` and `top`.
 */
export function weightedRandom(options: WeightedRandomOptions = {}): SelectionFunction {
  const { threshold = 0, top = Infinity } = options;
  return <TAction extends Candidate["action"]>(candidates: readonly Candidate<TAction>[], random: () => number) => {
    const sorted = [...candidates].sort((a, b) => b.score - a.score);
    const cutoff = sorted[0].score * threshold;
    const pool = sorted.filter((c, i) => i < top && c.score >= cutoff);

    let total = 0;
    for (const c of pool) total += c.score;
    let roll = random() * total;
    for (const c of pool) {
      roll -= c.score;
      if (roll < 0) return c;
    }
    return pool[pool.length - 1];
  };
}
