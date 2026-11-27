/**
 * Curve factories. Each returns a function that clamps its input to 0–1
 * and returns a value in 0–1.
 */
import type { CurveFunction } from "./types.js";

/** Clamp to [min, max] (0–1 by default). NaN becomes `min`. */
export const clamp = (value: number, min = 0, max = 1): number =>
  value > min ? (value < max ? value : max) : min;

/** `slope × x + intercept`, clamped. `linear()` is the identity. */
export const linear = (slope = 1, intercept = 0): CurveFunction =>
  (x) => clamp(slope * clamp(x) + intercept);

/** `x ^ exponent`. Above 1: stays low until x is large (urgency). Below 1: rises quickly. */
export const power = (exponent: number): CurveFunction =>
  (x) => clamp(x) ** exponent;

/** `x²`, a common urgency curve. */
export const quadratic: CurveFunction = power(2);

/** `1 − curve(x)`. With no argument, `1 − x`. */
export const inverse = (curve: CurveFunction = (x) => x): CurveFunction =>
  (x) => 1 - clamp(curve(clamp(x)));

/** S-curve with its steepest point at `midpoint`. Higher `steepness` = sharper switch. */
export const logistic = (steepness = 10, midpoint = 0.5): CurveFunction =>
  (x) => 1 / (1 + Math.exp(-steepness * (clamp(x) - midpoint)));

/** 0 below `threshold`, 1 at or above it. */
export const step = (threshold = 0.5): CurveFunction =>
  (x) => (clamp(x) >= threshold ? 1 : 0);
