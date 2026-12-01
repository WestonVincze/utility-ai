import { describe, it, expect } from "vitest";
import { curves, scoring, selection, Candidate } from "./index";

describe("curves", () => {
  it("clamps input and output to 0–1", () => {
    expect(curves.linear()(1.5)).toBe(1);
    expect(curves.linear()(-1)).toBe(0);
    expect(curves.linear(2, 0.5)(0.5)).toBe(1);
    expect(curves.quadratic(2)).toBe(1);
    expect(curves.clamp(NaN)).toBe(0);
  });

  it("shapes values", () => {
    expect(curves.quadratic(0.5)).toBe(0.25);
    expect(curves.power(0.5)(0.25)).toBe(0.5);
    expect(curves.inverse()(0.25)).toBe(0.75);
    expect(curves.inverse(curves.quadratic)(0.5)).toBe(0.75);
    expect(curves.logistic()(0.5)).toBe(0.5);
    expect(curves.logistic(10)(1)).toBeGreaterThan(0.99);
    expect(curves.step(0.5)(0.49)).toBe(0);
    expect(curves.step(0.5)(0.5)).toBe(1);
  });
});

describe("scoring", () => {
  const scores = [0.5, 1, 0.25];
  const ones = [1, 1, 1];

  it("combines scores", () => {
    expect(scoring.average(scores, ones)).toBeCloseTo(0.5833);
    expect(scoring.product(scores, ones)).toBe(0.125);
    expect(scoring.min(scores, ones)).toBe(0.25);
    expect(scoring.max(scores, ones)).toBe(1);
  });

  it("uses weights as importance", () => {
    expect(scoring.average([1, 0], [3, 1])).toBe(0.75);
    expect(scoring.product([0.5, 0.5], [2, 1])).toBe(0.125);
    // Weight 0 means the consideration is ignored.
    expect(scoring.product([0, 0.5], [0, 1])).toBe(0.5);
    expect(scoring.min([0, 0.5], [0, 1])).toBe(0.5);
  });

  it("lets a zero veto in product-style scoring", () => {
    for (const fn of [scoring.product, scoring.compensatedProduct, scoring.min]) {
      expect(fn([1, 0, 1], ones)).toBe(0);
      expect(fn.vetoOnZero).toBe(true);
    }
    expect(scoring.average.vetoOnZero).toBeUndefined();
  });

  it("compensates for the number of considerations", () => {
    const two = scoring.compensatedProduct([0.8, 0.8], [1, 1]);
    const four = scoring.compensatedProduct([0.8, 0.8, 0.8, 0.8], [1, 1, 1, 1]);
    expect(two).toBeGreaterThan(0.64);
    expect(two - four).toBeLessThan(0.64 - 0.8 ** 4);
  });
});

describe("selection", () => {
  const candidate = (score: number): Candidate => ({ appraisalId: String(score), action: { type: "A" }, target: undefined, score, priority: 0 });

  it("best picks the highest score", () => {
    expect(selection.best([candidate(0.2), candidate(0.9), candidate(0.5)], Math.random).score).toBe(0.9);
  });

  it("weightedRandom respects threshold and top", () => {
    const pool = [candidate(1), candidate(0.6), candidate(0.1)];
    const last = () => 0.999999;
    expect(selection.weightedRandom()(pool, last).score).toBe(0.1);
    expect(selection.weightedRandom({ threshold: 0.5 })(pool, last).score).toBe(0.6);
    expect(selection.weightedRandom({ top: 1 })(pool, last).score).toBe(1);
  });
});
