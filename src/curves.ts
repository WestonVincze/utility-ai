/**
 * Curve factories. Each returns a CurveFunction that clamps its input to 0–1
 * and returns a value in 0–1.
 */
import type { CurveFunction } from "./types.js";

/** Clamp a value to [min, max] (0–1 by default). */
export const clamp = (value: number, min = 0, max = 1): number =>
  value < min ? min : value > max ? max : value;

/** `slope × x + intercept`, clamped. `linear()` is the identity on 0–1. */
export const linear = (slope = 1, intercept = 0): CurveFunction =>
  (x) => clamp(slope * clamp(x) + intercept);

/** `x ^ exponent`. Exponents above 1 stay low until x is large (urgency); below 1 rise quickly. */
export const power = (exponent: number): CurveFunction =>
  (x) => clamp(x) ** exponent;

/** `x²`, a common urgency curve. */
export const quadratic: CurveFunction = power(2);

/** `1 - x`. Wrap another curve to invert it: `inverse(quadratic)`. */
export const inverse = (curve: CurveFunction = (x) => x): CurveFunction =>
  (x) => 1 - clamp(curve(clamp(x)));

/** S-curve with a sharp transition at `midpoint`. Higher `steepness` = sharper. */
export const logistic = (steepness = 10, midpoint = 0.5): CurveFunction =>
  (x) => 1 / (1 + Math.exp(-steepness * (clamp(x) - midpoint)));

/** 0 below `threshold`, 1 at or above it. */
export const step = (threshold = 0.5): CurveFunction =>
  (x) => (clamp(x) >= threshold ? 1 : 0);
