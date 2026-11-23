import { describe, it, expect, vi } from "vitest";
import { Reasoner, IAppraisal, IConsideration, consider, curves, scoring } from "./index";

interface ExampleContext {
  hunger: number;
  energy: number;
  distanceToFood?: number;
  distanceToBed?: number;
}

function createHungerConsideration(): IConsideration<ExampleContext> {
  return {
    name: "hunger",
    evaluate: (context) => context.hunger / 100,
    curveFunction: (score) => score * score,
  };
}

function createEnergyConsideration(): IConsideration<ExampleContext> {
  return {
    name: "fatigue",
    evaluate: (context) => (100 - context.energy) / 100,
  };
}

function createHungerAppraisal(): IAppraisal<ExampleContext> {
  return {
    id: "hunger",
    action: { type: "Eat" },
    considerations: [{ consideration: createHungerConsideration() }],
  };
}

function createEnergyAppraisal(): IAppraisal<ExampleContext> {
  return {
    id: "energy",
    action: { type: "Rest" },
    considerations: [{ consideration: createEnergyConsideration() }],
  };
}

const constant = (value: number): IConsideration<ExampleContext> => ({ evaluate: () => value });

describe("Reasoner", () => {
  it("returns the best action based on appraisals", () => {
    const context: ExampleContext = { hunger: 80, energy: 50 };
    const reasoner = new Reasoner([createHungerAppraisal(), createEnergyAppraisal()]);

    // 0.8² = 0.64 beats 0.5
    expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });

    context.hunger -= 50;
    // 0.3² = 0.09 loses to 0.5
    expect(reasoner.getBestAction(context)).toEqual({ type: "Rest" });
  });

  it("applies curve functions", () => {
    const reasoner = new Reasoner<ExampleContext>();
    reasoner.addAppraisal(createHungerAppraisal());
    const [result] = reasoner.evaluate({ hunger: 50, energy: 50 });
    expect(result.considerations[0]).toMatchObject({ raw: 0.5, curved: 0.25, score: 0.25 });
  });

  it("factors in the weight of an appraisal", () => {
    const context: ExampleContext = { hunger: 50, energy: 50 };
    const hunger: IAppraisal<ExampleContext> = { id: "h", action: { type: "Eat" }, considerations: [{ consideration: constant(0.5) }], weight: 0.5 };
    const energy: IAppraisal<ExampleContext> = { id: "e", action: { type: "Rest" }, considerations: [{ consideration: constant(0.5) }], weight: 1 };
    const reasoner = new Reasoner([hunger, energy]);

    expect(reasoner.getBestAction(context)).toEqual({ type: "Rest" });

    hunger.weight = 1;
    energy.weight = 0.5;
    expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });
  });

  it("prefers an entry weight over the consideration's own weight", () => {
    const reasoner = new Reasoner<ExampleContext>([
      { id: "a", action: { type: "A" }, considerations: [{ consideration: { evaluate: () => 0.5, weight: 4 }, weight: 2 }] },
    ]);
    expect(reasoner.evaluate({ hunger: 0, energy: 0 })[0].score).toBe(1);
  });

  it("passes typed params through consider()", () => {
    const distance: IConsideration<ExampleContext, { key: "distanceToFood" | "distanceToBed" }> = {
      evaluate: (ctx, params) => 1 - (ctx[params!.key] ?? 100) / 100,
    };
    const reasoner = new Reasoner<ExampleContext>([
      { id: "food", action: { type: "Eat" }, considerations: [consider(distance, { key: "distanceToFood" })] },
      { id: "bed", action: { type: "Rest" }, considerations: [consider(distance, { key: "distanceToBed" })] },
    ]);
    expect(reasoner.getBestAction({ hunger: 0, energy: 0, distanceToFood: 80, distanceToBed: 10 })).toEqual({ type: "Rest" });
  });

  it("breaks ties with the injected random source", () => {
    const random = vi.fn(() => 0.99);
    const reasoner = new Reasoner<ExampleContext>(
      [
        { id: "a", action: { type: "Eat" }, considerations: [{ consideration: constant(0.5) }] },
        { id: "b", action: { type: "Rest" }, considerations: [{ consideration: constant(0.5) }] },
      ],
      { random },
    );

    expect(reasoner.getBestAction({ hunger: 50, energy: 50 })).toEqual({ type: "Rest" });
    expect(random).toHaveBeenCalledOnce();
  });

  it("handles multiple considerations for a single appraisal", () => {
    const context: ExampleContext = { hunger: 50, energy: 50, distanceToBed: 10, distanceToFood: 20 };
    const hunger = createHungerAppraisal();
    const energy = createEnergyAppraisal();
    hunger.considerations.push({ consideration: { evaluate: (c) => Math.max(0, 1 - c.distanceToFood! / 100) } });
    energy.considerations.push({ consideration: { evaluate: (c) => Math.max(0, 1 - c.distanceToBed! / 100) } });

    expect(new Reasoner([hunger, energy]).getBestAction(context)).toEqual({ type: "Rest" });
  });

  it("scores an appraisal with no considerations as its weight", () => {
    const reasoner = new Reasoner<ExampleContext>([
      { id: "idle", action: { type: "Idle" }, considerations: [], weight: 0.1 },
      { id: "eat", action: { type: "Eat" }, considerations: [{ consideration: constant(0) }] },
    ]);
    expect(reasoner.getBestAction({ hunger: 0, energy: 0 })).toEqual({ type: "Idle" });
  });

  it("returns null when no appraisal has a finite score", () => {
    const reasoner = new Reasoner<ExampleContext>([
      { id: "nan", action: { type: "A" }, considerations: [{ consideration: constant(NaN) }] },
    ]);
    expect(reasoner.getBestAction({ hunger: 0, energy: 0 })).toBeNull();
    expect(new Reasoner<ExampleContext>().getBestAction({ hunger: 0, energy: 0 })).toBeNull();
  });

  it("removes appraisals by id and by action type", () => {
    const reasoner = new Reasoner([createHungerAppraisal(), createEnergyAppraisal()]);
    reasoner.removeAppraisalById("hunger");
    expect(reasoner.getAppraisals().map((a) => a.id)).toEqual(["energy"]);
    reasoner.removeAppraisalsByActionType("Rest");
    expect(reasoner.getAppraisals()).toHaveLength(0);
  });

  it("does not mutate the array passed to the constructor", () => {
    const initial = [createHungerAppraisal()];
    const reasoner = new Reasoner(initial);
    reasoner.addAppraisal(createEnergyAppraisal());
    expect(initial).toHaveLength(1);
  });

  it("includes dynamic appraisals for a single call", () => {
    const reasoner = new Reasoner([createHungerAppraisal()]);
    const flee: IAppraisal<ExampleContext> = { id: "flee", action: { type: "Flee" }, considerations: [], weight: 5 };
    const context = { hunger: 50, energy: 50 };

    expect(reasoner.getBestAction(context, [flee])).toEqual({ type: "Flee" });
    expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });
  });

  it("uses the default scoring function and weight from options", () => {
    const reasoner = new Reasoner<ExampleContext>(
      [{ id: "a", action: { type: "A" }, considerations: [{ consideration: constant(0.5) }, { consideration: constant(0) }] }],
      { defaultScoringFunction: scoring.max, defaultWeight: 2 },
    );
    expect(reasoner.evaluate({ hunger: 0, energy: 0 })[0]).toMatchObject({ combined: 0.5, weight: 2, score: 1 });
  });

  describe("decision lock", () => {
    function setup(options = {}) {
      let time = 0;
      const context: ExampleContext = { hunger: 80, energy: 50 };
      const reasoner = new Reasoner([createHungerAppraisal(), createEnergyAppraisal()], { now: () => time, ...options });
      return { reasoner, context, advance: (ms: number) => (time += ms) };
    }

    it("re-evaluates every call by default", () => {
      const { reasoner, context } = setup();
      expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });
      expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });
      context.hunger = 0;
      expect(reasoner.getBestAction(context)).toEqual({ type: "Rest" });
    });

    it("holds a decision for autoLockDuration seconds", () => {
      const { reasoner, context, advance } = setup({ autoLockDuration: 1 });
      expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });

      context.hunger = 0;
      advance(999);
      expect(reasoner.isLocked()).toBe(true);
      expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });

      advance(1);
      expect(reasoner.getBestAction(context)).toEqual({ type: "Rest" });
    });

    it("supports manual lock and unlock", () => {
      const { reasoner, context } = setup();
      reasoner.getBestAction(context);
      reasoner.lockDecision(5);
      context.hunger = 0;
      expect(reasoner.getBestAction(context)).toEqual({ type: "Eat" });
      reasoner.unlockDecision();
      expect(reasoner.getBestAction(context)).toEqual({ type: "Rest" });
    });
  });

  it("runs end hooks after each evaluated decision", () => {
    const reasoner = new Reasoner([createHungerAppraisal()]);
    const hook = vi.fn();
    const remove = reasoner.addOnEndHook(hook);
    const context = { hunger: 50, energy: 50 };

    reasoner.getBestAction(context);
    expect(hook).toHaveBeenCalledWith({ type: "Eat" }, context);

    remove();
    reasoner.getBestAction(context);
    expect(hook).toHaveBeenCalledOnce();
  });

  it("returns a full breakdown from evaluate()", () => {
    const reasoner = new Reasoner([createHungerAppraisal(), createEnergyAppraisal()]);
    const results = reasoner.evaluate({ hunger: 50, energy: 20 });
    expect(results.map((r) => [r.id, r.score])).toEqual([["hunger", 0.25], ["energy", 0.8]]);
    expect(results[1].considerations[0].name).toBe("fatigue");
  });

  it("only builds log output when logging is enabled", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const reasoner = new Reasoner([createHungerAppraisal()]);
    reasoner.getBestAction({ hunger: 50, energy: 50 });
    expect(log).not.toHaveBeenCalled();

    reasoner.enableLogging();
    reasoner.getBestAction({ hunger: 50, energy: 50 });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("returns custom action types", () => {
    type NpcAction = { type: "Eat"; parameters: { food: string } };
    const reasoner = new Reasoner<ExampleContext, NpcAction>([
      { id: "eat", action: { type: "Eat", parameters: { food: "apple" } }, considerations: [] },
    ]);
    const action = reasoner.getBestAction({ hunger: 0, energy: 0 });
    expect(action?.parameters.food).toBe("apple");
  });

  it("works with the built-in curves", () => {
    const reasoner = new Reasoner<ExampleContext>([
      { id: "a", action: { type: "A" }, considerations: [{ consideration: { evaluate: () => 0.2, curveFunction: curves.inverse() } }] },
    ]);
    expect(reasoner.evaluate({ hunger: 0, energy: 0 })[0].score).toBeCloseTo(0.8);
  });
});
