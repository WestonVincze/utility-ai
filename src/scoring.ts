/**
 * Built-in scoring functions for combining consideration scores.
 * The Reasoner never passes an empty array (an appraisal with no
 * considerations scores 1), but each function still handles one.
 */
import type { ScoringFunction } from "./types.js";

/** Mean of all scores. A single low score drags the result down but cannot veto. */
export const average: ScoringFunction = (scores) => {
  if (scores.length === 0) return 0;
  let total = 0;
  for (const s of scores) total += s;
  return total / scores.length;
};

/** Sum of all scores. */
export const sum: ScoringFunction = (scores) => {
  let total = 0;
  for (const s of scores) total += s;
  return total;
};

/** Product of all scores. Any score of 0 vetoes the action. */
export const product: ScoringFunction = (scores) => {
  let total = 1;
  for (const s of scores) total *= s;
  return total;
};

/** Lowest score: the action is only as good as its weakest consideration. */
export const min: ScoringFunction = (scores) => (scores.length === 0 ? 0 : Math.min(...scores));

/** Highest score: any single strong consideration is enough. */
export const max: ScoringFunction = (scores) => (scores.length === 0 ? 0 : Math.max(...scores));

/**
 * Product with a compensation factor, so appraisals with many considerations
 * are not penalised just for having more of them. A score of 0 still vetoes.
 * Expects scores in the 0–1 range.
 */
export const compensatedProduct: ScoringFunction = (scores) => {
  if (scores.length === 0) return 0;
  const modFactor = 1 - 1 / scores.length;
  let total = 1;
  for (const s of scores) total *= s + (1 - s) * modFactor * s;
  return total;
};
