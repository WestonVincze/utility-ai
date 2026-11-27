import { describe, it, expect, vi } from "vitest";
import { Reasoner, IAppraisal, IConsideration, consider, curves, scoring, selection } from "./index";

interface Ctx {
  hunger: number;
  energy: number;
  foods?: { name: string; distance: number }[];
  threat?: boolean;
}

const hunger: IConsideration<Ctx> = { name: "hunger", evaluate: (c) => c.hunger / 100 };
const fatigue: IConsideration<Ctx> = { name: "fatigue", evaluate: (c) => 1 - c.energy / 100 };
const constant = (value: number): IConsideration<Ctx> => ({ evaluate: () => value });

const eat: IAppraisal<Ctx> = { id: "eat", action: { type: "Eat" }, considerations: [hunger] };
const rest: IAppraisal<Ctx> = { id: "rest", action: { type: "Rest" }, considerations: [fatigue] };

/** A clock the test controls. */
function clock() {
  let time = 0;
  return { now: () => time, advance: (by: number) => (time += by) };
}

describe("Reasoner.decide", () => {
  it("picks the highest-scoring appraisal", () => {
    const reasoner = new Reasoner([eat, rest]);
    expect(reasoner.decide({ hunger: 80, energy: 50 })?.action).toEqual({ type: "Eat" });
    expect(reasoner.decide({ hunger: 30, energy: 50 })?.action).toEqual({ type: "Rest" });
  });

  it("returns appraisal id, score and priority", () => {
    const decision = new Reasoner([eat]).decide({ hunger: 50, energy: 0 });
    expect(decision).toEqual({ appraisalId: "eat", action: { type: "Eat" }, target: undefined, score: 0.5, priority: 0 });
  });

  it("clamps consideration scores to 0–1 and treats NaN as 0", () => {
    const reasoner = new Reasoner<Ctx>([
      { id: "a", action: { type: "A" }, considerations: [constant(5), constant(-3), constant(NaN)], scoring: scoring.average },
    ]);
    const [result] = reasoner.evaluate({ hunger: 0, energy: 0 });
    expect(result.considerations.map((c) => c.score)).toEqual([1, 0, 0]);
    expect(result.combined).toBeCloseTo(1 / 3);
  });

  it("applies curves, with entry curves overriding consideration curves", () => {
    const curved: IConsideration<Ctx> = { evaluate: () => 0.5, curve: curves.quadratic };
    const reasoner = new Reasoner<Ctx>([
      { id: "own", action: { type: "A" }, considerations: [curved] },
      { id: "override", action: { type: "B" }, considerations: [{ consideration: curved, curve: curves.inverse() }] },
    ]);
    const scores = Object.fromEntries(reasoner.evaluate({ hunger: 0, energy: 0 }).map((r) => [r.appraisalId, r.score]));
    expect(scores).toEqual({ own: 0.25, override: 0.5 });
  });

  it("uses consideration weights as importance, never above 1", () => {
    const reasoner = new Reasoner<Ctx>([
      {
        id: "a", action: { type: "A" }, scoring: scoring.average,
        considerations: [{ consideration: constant(1), weight: 3 }, constant(0)],
      },
    ]);
    expect(reasoner.evaluate({ hunger: 0, energy: 0 })[0].score).toBe(0.75);
  });

  it("multiplies the combined score by the appraisal weight", () => {
    const reasoner = new Reasoner<Ctx>([
      { ...eat, weight: 0.5 },
      { ...rest, weight: 1 },
    ]);
    expect(reasoner.decide({ hunger: 50, energy: 50 })?.appraisalId).toBe("rest");
  });

  it("vetoes with a zero under the default scoring and stops evaluating early", () => {
    const later = vi.fn(() => 1);
    const reasoner = new Reasoner<Ctx>([
      { id: "a", action: { type: "A" }, considerations: [constant(0), { evaluate: later }] },
    ]);
    expect(reasoner.decide({ hunger: 0, energy: 0 })).toBeNull();
    expect(later).not.toHaveBeenCalled();
  });

  it("scores an appraisal with no considerations as its weight", () => {
    const reasoner = new Reasoner<Ctx>([eat, { id: "idle", action: { type: "Idle" }, considerations: [], weight: 0.1 }]);
    expect(reasoner.decide({ hunger: 0, energy: 100 })?.appraisalId).toBe("idle");
  });

  it("returns null when nothing scores above 0", () => {
    expect(new Reasoner([eat]).decide({ hunger: 0, energy: 0 })).toBeNull();
    expect(new Reasoner<Ctx>().decide({ hunger: 0, energy: 0 })).toBeNull();
  });

  it("passes typed params through consider()", () => {
    const above: IConsideration<Ctx, unknown, { min: number }> = {
      evaluate: (c, { params }) => (c.hunger >= params.min ? 1 : 0),
    };
    const reasoner = new Reasoner<Ctx>([{ id: "a", action: { type: "A" }, considerations: [consider(above, { min: 40 })] }]);
    expect(reasoner.decide({ hunger: 30, energy: 0 })).toBeNull();
    expect(reasoner.decide({ hunger: 50, energy: 0 })?.appraisalId).toBe("a");
  });

  it("includes extra appraisals for a single call", () => {
    const reasoner = new Reasoner([eat]);
    const flee: IAppraisal<Ctx> = { id: "flee", action: { type: "Flee" }, considerations: [], weight: 5 };
    expect(reasoner.decide({ hunger: 50, energy: 50 }, [flee])?.appraisalId).toBe("flee");
    expect(reasoner.decide({ hunger: 50, energy: 50 })?.appraisalId).toBe("eat");
  });

  it("returns custom action types", () => {
    type NpcAction = { type: "Eat"; parameters: { food: string } };
    const reasoner = new Reasoner<Ctx, NpcAction>([
      { id: "eat", action: { type: "Eat", parameters: { food: "apple" } }, considerations: [] },
    ]);
    expect(reasoner.decide({ hunger: 0, energy: 0 })?.action.parameters.food).toBe("apple");
  });
});

describe("targets", () => {
  const near: IConsideration<Ctx, { distance: number }> = {
    name: "near",
    evaluate: (_, { target }) => 1 - target.distance / 100,
  };
  const eatFood: IAppraisal<Ctx, { type: string }, { name: string; distance: number }> = {
    id: "eat", action: { type: "Eat" }, targets: (c) => c.foods ?? [], considerations: [hunger, near],
  };

  it("scores each target and returns the best one", () => {
    const foods = [{ name: "far", distance: 80 }, { name: "close", distance: 10 }];
    const decision = new Reasoner([eatFood]).decide({ hunger: 100, energy: 100, foods });
    expect(decision?.target).toBe(foods[1]);
  });

  it("skips an appraisal with no targets", () => {
    const reasoner = new Reasoner<Ctx>([eatFood, { id: "idle", action: { type: "Idle" }, considerations: [], weight: 0.01 }]);
    expect(reasoner.decide({ hunger: 100, energy: 100, foods: [] })?.appraisalId).toBe("idle");
  });

  it("lists every target in evaluate()", () => {
    const foods = [{ name: "a", distance: 50 }, { name: "b", distance: 20 }];
    const results = new Reasoner([eatFood]).evaluate({ hunger: 100, energy: 100, foods });
    expect(results.map((r) => (r.target as { name: string }).name)).toEqual(["b", "a"]);
    expect(results[0].considerations.map((c) => c.name)).toEqual(["hunger", "near"]);
  });
});

describe("priority", () => {
  const flee: IAppraisal<Ctx> = {
    id: "flee", action: { type: "Flee" }, priority: 10,
    considerations: [{ evaluate: (c) => (c.threat ? 0.1 : 0) }],
  };

  it("lets a higher tier win even with a lower score", () => {
    const reasoner = new Reasoner([eat, flee]);
    expect(reasoner.decide({ hunger: 100, energy: 0, threat: true })?.appraisalId).toBe("flee");
  });

  it("falls through to lower tiers when a higher tier scores 0", () => {
    const reasoner = new Reasoner([eat, flee]);
    expect(reasoner.decide({ hunger: 100, energy: 0, threat: false })?.appraisalId).toBe("eat");
  });

  it("does not evaluate lower tiers once a higher tier has a candidate", () => {
    const evaluate = vi.fn(() => 1);
    const reasoner = new Reasoner<Ctx>([flee, { id: "low", action: { type: "Low" }, priority: -1, considerations: [{ evaluate }] }]);
    reasoner.decide({ hunger: 0, energy: 0, threat: true });
    expect(evaluate).not.toHaveBeenCalled();
  });
});

describe("selection", () => {
  const a: IAppraisal<Ctx> = { id: "a", action: { type: "A" }, considerations: [constant(0.5)] };
  const b: IAppraisal<Ctx> = { id: "b", action: { type: "B" }, considerations: [constant(0.5)] };

  it("breaks exact ties with the random source", () => {
    expect(new Reasoner([a, b], { random: () => 0 }).decide({ hunger: 0, energy: 0 })?.appraisalId).toBe("b");
    expect(new Reasoner([a, b], { random: () => 0.99 }).decide({ hunger: 0, energy: 0 })?.appraisalId).toBe("a");
  });

  it("supports weighted random selection", () => {
    const low: IAppraisal<Ctx> = { id: "low", action: { type: "L" }, considerations: [constant(0.25)] };
    const high: IAppraisal<Ctx> = { id: "high", action: { type: "H" }, considerations: [constant(0.75)] };
    const pick = (roll: number) =>
      new Reasoner([low, high], { selection: selection.weightedRandom(), random: () => roll }).decide({ hunger: 0, energy: 0 })?.appraisalId;
    // Sorted [high 0.75, low 0.25]: rolls below 0.75 land on high.
    expect(pick(0.5)).toBe("high");
    expect(pick(0.9)).toBe("low");
  });
});

describe("history, inertia and cooldowns", () => {
  it("records the current decision and when it started", () => {
    const { now, advance } = clock();
    const reasoner = new Reasoner([eat, rest], { now });
    reasoner.decide({ hunger: 90, energy: 50 });
    advance(5);
    reasoner.decide({ hunger: 90, energy: 50 });

    expect(reasoner.history.current?.appraisalId).toBe("eat");
    expect(reasoner.history.get("eat")).toEqual({ startedAt: 0, lastActiveAt: 5, count: 1 });
    advance(2);
    expect(reasoner.history.timeSince("eat")).toBe(2);
    expect(reasoner.history.timeSince("rest")).toBe(Infinity);
  });

  it("keeps the current decision with inertia until another option is clearly better", () => {
    const reasoner = new Reasoner([eat, rest], { inertia: 0.25 });
    expect(reasoner.decide({ hunger: 60, energy: 50 })?.appraisalId).toBe("eat");
    // Rest now scores 0.7 vs Eat 0.6 × 1.25 = 0.75: stay.
    expect(reasoner.decide({ hunger: 60, energy: 30 })?.appraisalId).toBe("eat");
    // Rest 0.8 beats 0.75: switch.
    expect(reasoner.decide({ hunger: 60, energy: 20 })?.appraisalId).toBe("rest");
  });

  it("blocks an appraisal for its cooldown after it stops being current", () => {
    const { now, advance } = clock();
    const reasoner = new Reasoner([{ ...eat, cooldown: 10 }, rest], { now });
    expect(reasoner.decide({ hunger: 90, energy: 50 })?.appraisalId).toBe("eat");
    expect(reasoner.decide({ hunger: 90, energy: 50 })?.appraisalId).toBe("eat"); // continuing is allowed
    reasoner.endCurrent();

    advance(9);
    expect(reasoner.decide({ hunger: 90, energy: 50 })?.appraisalId).toBe("rest");
    expect(reasoner.evaluate({ hunger: 90, energy: 50 }).find((r) => r.appraisalId === "eat")?.onCooldown).toBe(true);
    advance(1);
    expect(reasoner.decide({ hunger: 90, energy: 50 })?.appraisalId).toBe("eat");
  });

  it("gives considerations the history, e.g. for novelty per target", () => {
    const { now, advance } = clock();
    const spots = ["rock", "tree"];
    const novelty: IConsideration<Ctx, string> = {
      evaluate: (_, { history, target }) => Math.min(1, history.timeSince("explore", target) / 10),
    };
    const explore: IAppraisal<Ctx> = { id: "explore", action: { type: "Explore" }, targets: () => spots, considerations: [novelty] };
    const reasoner = new Reasoner([explore], { now, random: () => 0.99 });

    const first = reasoner.decide({ hunger: 0, energy: 0 })?.target;
    reasoner.endCurrent();
    advance(1);
    const second = reasoner.decide({ hunger: 0, energy: 0 })?.target;
    expect(new Set([first, second])).toEqual(new Set(spots));
    expect(reasoner.history.get("explore")?.count).toBe(2);
  });

  it("ends the current decision when nothing is selected", () => {
    const reasoner = new Reasoner([eat]);
    reasoner.decide({ hunger: 50, energy: 0 });
    reasoner.decide({ hunger: 0, energy: 0 });
    expect(reasoner.history.current).toBeNull();
  });

  it("notifies listeners with the previous decision", () => {
    const reasoner = new Reasoner([eat, rest]);
    const listener = vi.fn();
    const remove = reasoner.onDecision(listener);

    reasoner.decide({ hunger: 90, energy: 50 });
    reasoner.decide({ hunger: 0, energy: 0 });
    expect(listener.mock.calls.map(([d, p]) => [d.appraisalId, p?.appraisalId ?? null])).toEqual([["eat", null], ["rest", "eat"]]);

    remove();
    reasoner.decide({ hunger: 0, energy: 0 });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("forgets everything on reset()", () => {
    const reasoner = new Reasoner([eat]);
    reasoner.decide({ hunger: 50, energy: 0 });
    reasoner.reset();
    expect(reasoner.history.current).toBeNull();
    expect(reasoner.history.get("eat")).toBeUndefined();
  });
});

describe("appraisal management", () => {
  it("adds, removes and rejects duplicate ids", () => {
    const reasoner = new Reasoner([eat, rest]);
    expect(() => reasoner.addAppraisal(eat)).toThrow(/already registered/);
    reasoner.removeAppraisal("eat");
    expect(reasoner.getAppraisals().map((a) => a.id)).toEqual(["rest"]);
    reasoner.removeAppraisalsByActionType("Rest");
    expect(reasoner.getAppraisals()).toHaveLength(0);
  });

  it("does not mutate the array passed to the constructor", () => {
    const initial = [eat];
    new Reasoner(initial).addAppraisal(rest);
    expect(initial).toHaveLength(1);
  });
});
