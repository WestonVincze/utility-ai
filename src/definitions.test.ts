import { describe, it, expect } from "vitest";
import { Reasoner, loadAppraisals, AppraisalDefinition, Registry } from "./index";

interface Ctx {
  hunger: number;
  foods: { name: string; distance: number }[];
}

const registry: Registry<Ctx> = {
  considerations: {
    hunger: { evaluate: (c) => c.hunger / 100 },
    proximity: { evaluate: (_, { target, params }) => 1 - target.distance / params.maxDistance },
  },
  targets: { foods: (c) => c.foods },
};

const definitions: AppraisalDefinition[] = JSON.parse(`[
  {
    "id": "eat",
    "action": { "type": "Eat" },
    "targets": "foods",
    "scoring": "product",
    "inertia": 0.1,
    "considerations": [
      { "use": "hunger", "curve": { "type": "power", "exponent": 2 } },
      { "use": "proximity", "params": { "maxDistance": 100 }, "weight": 0.5 }
    ]
  },
  { "id": "idle", "action": { "type": "Idle" }, "considerations": [], "weight": 0.05, "priority": -1 }
]`);

describe("loadAppraisals", () => {
  it("builds working appraisals from JSON", () => {
    const appraisals = loadAppraisals(definitions, registry);
    const reasoner = new Reasoner(appraisals);
    const foods = [{ name: "far", distance: 90 }, { name: "near", distance: 10 }];

    const decision = reasoner.decide({ hunger: 80, foods });
    expect(decision?.appraisalId).toBe("eat");
    expect(decision?.target).toBe(foods[1]);
    // 0.8² × 0.9^0.5
    expect(decision?.score).toBeCloseTo(0.64 * Math.sqrt(0.9));

    expect(reasoner.decide({ hunger: 0, foods })?.appraisalId).toBe("idle");
  });

  it("supports inverted curves and registered curves and scoring", () => {
    const [appraisal] = loadAppraisals<Ctx>(
      [{
        id: "a", action: { type: "A" }, scoring: "half",
        considerations: [{ use: "hunger", curve: { type: "linear", invert: true } }, { use: "hunger", curve: "double" }],
      }],
      { ...registry, curves: { double: (x) => x * 2 }, scoring: { half: (s) => s[0] / 2 } },
    );
    const [result] = new Reasoner([appraisal]).evaluate({ hunger: 30, foods: [] });
    expect(result.considerations.map((c) => c.score)).toEqual([0.7, 0.6]);
    expect(result.combined).toBe(0.35);
  });

  it.each([
    [{ id: "x", action: { type: "A" }, considerations: [{ use: "thirst" }] }, /Appraisal "x": considerations\[0\]: unknown consideration "thirst" \(known: hunger, proximity\)/],
    [{ id: "x", action: { type: "A" }, considerations: [], targets: "water" }, /unknown target provider "water"/],
    [{ id: "x", action: { type: "A" }, considerations: [], scoring: "median" }, /unknown scoring function "median"/],
    [{ id: "x", action: { type: "A" }, considerations: [{ use: "hunger", curve: { type: "cubic" } }] }, /unknown curve type "cubic"/],
    [{ id: "x", action: { type: "A" }, considerations: [{ use: "hunger", curve: { type: "power" } }] }, /`exponent` is required/],
    [{ id: "x", action: { type: "A" }, considerations: [{ use: "hunger", weight: -1 }] }, /`weight` must be a number >= 0/],
    [{ id: "x", action: { type: "A" }, considerations: [], priority: "high" }, /`priority` must be a finite number/],
    [{ action: { type: "A" }, considerations: [] }, /Appraisal #0: `id` must be a non-empty string/],
    [{ id: "x", considerations: [] }, /`action.type` must be a string/],
  ])("rejects invalid definition %#", (definition, error) => {
    expect(() => loadAppraisals([definition as unknown as AppraisalDefinition], registry)).toThrow(error);
  });

  it("rejects duplicate ids", () => {
    const def = { id: "x", action: { type: "A" }, considerations: [] };
    expect(() => loadAppraisals([def, def], registry)).toThrow(/duplicate id/);
  });
});
