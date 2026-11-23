import { describe, it, expect } from "vitest";
import { curves, scoring } from "./index";

describe("curves", () => {
  it("clamps input and output to 0–1", () => {
    expect(curves.linear()(1.5)).toBe(1);
    expect(curves.linear()(-1)).toBe(0);
    expect(curves.linear(2, 0.5)(0.5)).toBe(1);
    expect(curves.quadratic(2)).toBe(1);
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

  it("combines scores", () => {
    expect(scoring.average(scores)).toBeCloseTo(0.5833);
    expect(scoring.sum(scores)).toBe(1.75);
    expect(scoring.product(scores)).toBe(0.125);
    expect(scoring.min(scores)).toBe(0.25);
    expect(scoring.max(scores)).toBe(1);
  });

  it("lets a zero veto in product scoring", () => {
    expect(scoring.product([1, 0, 1])).toBe(0);
    expect(scoring.compensatedProduct([1, 0, 1])).toBe(0);
  });

  it("compensates for the number of considerations", () => {
    const few = scoring.compensatedProduct([0.8, 0.8]);
    const many = scoring.compensatedProduct([0.8, 0.8, 0.8, 0.8]);
    expect(few).toBeGreaterThan(scoring.product([0.8, 0.8]));
    // Plain product falls from 0.64 to 0.41; the compensated one falls much less.
    expect(few - many).toBeLessThan(scoring.product([0.8, 0.8]) - scoring.product([0.8, 0.8, 0.8, 0.8]));
  });

  it("handles empty input", () => {
    expect(scoring.average([])).toBe(0);
    expect(scoring.min([])).toBe(0);
    expect(scoring.compensatedProduct([])).toBe(0);
  });
});
