/**
 * Built-in scoring functions. Inputs are 0–1 scores with importance weights;
 * outputs are 0–1. A weight of 0 makes a consideration irrelevant.
 */
import type { ScoringFunction } from "./types.js";

const veto = (fn: ScoringFunction): ScoringFunction => Object.assign(fn, { vetoOnZero: true });

/** Weighted mean. A low score pulls the result down but can't veto. */
export const average: ScoringFunction = (scores, weights) => {
  let total = 0;
  let totalWeight = 0;
  for (let i = 0; i < scores.length; i++) {
    total += scores[i] * weights[i];
    totalWeight += weights[i];
  }
  return totalWeight > 0 ? total / totalWeight : 0;
};

/** Product of `score ^ weight`. Any 0 vetoes; more considerations means lower scores. */
export const product: ScoringFunction = veto((scores, weights) => {
  let total = 1;
  for (let i = 0; i < scores.length; i++) total *= scores[i] ** weights[i];
  return total;
});

/**
 * Product of `score ^ weight` with a compensation factor, so appraisals with
 * many considerations aren't penalised just for having more of them.
 * Any 0 vetoes. This is the Reasoner's default.
 */
export const compensatedProduct: ScoringFunction = veto((scores, weights) => {
  if (scores.length === 0) return 0;
  const modFactor = 1 - 1 / scores.length;
  let total = 1;
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i] ** weights[i];
    total *= s + (1 - s) * modFactor * s;
  }
  return total;
});

/** Lowest score among considerations with a weight above 0: only as good as the weakest link. */
export const min: ScoringFunction = veto((scores, weights) => {
  let result = Infinity;
  for (let i = 0; i < scores.length; i++) if (weights[i] > 0 && scores[i] < result) result = scores[i];
  return result === Infinity ? 0 : result;
});

/** Highest score among considerations with a weight above 0: any single strong reason is enough. */
export const max: ScoringFunction = (scores, weights) => {
  let result = 0;
  for (let i = 0; i < scores.length; i++) if (weights[i] > 0 && scores[i] > result) result = scores[i];
  return result;
};
