import { describe, it, expect, vi } from "vitest";
import { Reasoner, IAppraisal, IConsideration, IContext } from "./main";
import * as utils from "./utils";

// Mock context
interface ExampleContext extends IContext {
  hunger: number;
  energy: number;
  distanceToFood?: number;
  distanceToBed?: number;
}

function createHungerConsideration(): IConsideration<ExampleContext> {
  return {
    evaluate: (context) => context.hunger / 100,
    curveFunction: (score) => score * score,
  };
}

function createEnergyConsideration(): IConsideration<ExampleContext> {
  return {
    evaluate: (context) => (100 - context.energy) / 100,
    curveFunction: (score) => score,
  };
}

function createHungerAppraisal(): IAppraisal<ExampleContext> {
  return {
    id: "hunger",
    action: { type: "Eat" },
    considerations: [{ consideration: createHungerConsideration() }],
    weight: 1,
    scoringFunction: (scores) => scores.reduce((a, b) => a + b, 0) / scores.length,
  };
}

function createEnergyAppraisal(): IAppraisal<ExampleContext> {
  return {
    id: "energy",
    action: { type: "Rest" },
    considerations: [{ consideration: createEnergyConsideration() }],
    weight: 1,
    scoringFunction: (scores) => scores.reduce((a, b) => a + b, 0) / scores.length,
  };
}

describe("Reasoner", () => {
  it("should return the best action based on appraisals", () => {
    const context: ExampleContext = { hunger: 80, energy: 50 };
    const reasoner = new Reasoner<ExampleContext>();

    reasoner.addAppraisal(createHungerAppraisal());
    reasoner.addAppraisal(createEnergyAppraisal());

    let bestAction = reasoner.getBestAction(context);

    // "hunger" is closer to 100 than energy is to 0, so the action should be "Eat"
    expect(bestAction).toEqual({ type: "Eat" });

    context.hunger -= 50;

    bestAction = reasoner.getBestAction(context);

    // "energy" is closer to 0 than hunger is to 100, so the action should be "Rest"
    expect(bestAction).toEqual({ type: "Rest" })
  });

  it("should factor in the weight of an appraisal", () => {
    const context: ExampleContext = { hunger: 50, energy: 50 };
    const reasoner = new Reasoner<ExampleContext>();

    const flatConsideration: IConsideration<ExampleContext> = {
      evaluate: (ctx) => ctx.hunger / 100,
    };

    const flatEnergyConsideration: IConsideration<ExampleContext> = {
      evaluate: (ctx) => (100 - ctx.energy) / 100,
    };

    const hungerAppraisal = createHungerAppraisal();
    const energyAppraisal = createEnergyAppraisal();
    hungerAppraisal.considerations = [{ consideration: flatConsideration }];
    energyAppraisal.considerations = [{ consideration: flatEnergyConsideration }];
    hungerAppraisal.weight = 0.5;
    energyAppraisal.weight = 1;

    reasoner.addAppraisal(hungerAppraisal);
    reasoner.addAppraisal(energyAppraisal);

    let bestAction = reasoner.getBestAction(context);
    expect(bestAction).toEqual({ type: "Rest" })

    hungerAppraisal.weight = 1;
    energyAppraisal.weight = 0.5;

    bestAction = reasoner.getBestAction(context);
    expect(bestAction).toEqual({ type: "Eat" })
  });

  it("should choose an action randomly if multiple appraisals return the same score", () => {
    const randomizeActionSpy = vi.spyOn(utils, "getRandomAction");

    const context: ExampleContext = { hunger: 50, energy: 50 };
    const reasoner = new Reasoner<ExampleContext>();

    const flatConsideration: IConsideration<ExampleContext> = {
      evaluate: () => 0.5,
    };

    reasoner.addAppraisal({
      id: "a",
      action: { type: "Eat" },
      considerations: [{ consideration: flatConsideration }],
      weight: 1,
      scoringFunction: (scores) => scores.reduce((a, b) => a + b, 0) / scores.length,
    });

    reasoner.addAppraisal({
      id: "b",
      action: { type: "Rest" },
      considerations: [{ consideration: flatConsideration }],
      weight: 1,
      scoringFunction: (scores) => scores.reduce((a, b) => a + b, 0) / scores.length,
    });

    reasoner.getBestAction(context);

    expect(randomizeActionSpy).toHaveBeenCalled();
    randomizeActionSpy.mockRestore();
  });

  it("should handle multiple considerations for a single appraisal", () => {
    const context: ExampleContext = { hunger: 50, energy: 50, distanceToBed: 10, distanceToFood: 20 };
    const reasoner = new Reasoner<ExampleContext>();

    const distanceToFoodConsideration: IConsideration<ExampleContext> = {
      evaluate: context => Math.max(0, 1 - context.distanceToFood! / 100)
    }

    const distanceToBedConsideration: IConsideration<ExampleContext> = {
      evaluate: context => Math.max(0, 1 - context.distanceToBed! / 100)
    }

    const hungerAppraisal = createHungerAppraisal();
    const energyAppraisal = createEnergyAppraisal();
    hungerAppraisal.considerations.push({ consideration: distanceToFoodConsideration });
    energyAppraisal.considerations.push({ consideration: distanceToBedConsideration });

    reasoner.addAppraisal(hungerAppraisal);
    reasoner.addAppraisal(energyAppraisal);

    const bestAction = reasoner.getBestAction(context);
    expect(bestAction).toEqual({ type: "Rest" });
  });
});
