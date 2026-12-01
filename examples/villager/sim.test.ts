import { describe, it, expect } from "vitest";
import { runSimulation } from "./sim";

// These tests check that the example behaves sensibly, across several seeds.
describe.each([1, 2, 3, 42])("villager simulation (seed %i)", (seed) => {
  const log = runSimulation(200, seed);

  it("keeps every need below a critical level", () => {
    const worst = Math.max(...log.map((t) => Math.max(t.hunger, t.thirst, t.fatigue)));
    expect(worst).toBeLessThan(85);
  });

  it("uses every kind of action", () => {
    const used = new Set(log.map((t) => t.action));
    for (const action of ["Eat", "Drink", "Sleep", "Explore", "Flee"]) expect(used).toContain(action);
  });

  it("flees as soon as the wolf appears and avoids places near it", () => {
    const wolfTicks = log.filter((t) => t.wolf);
    expect(wolfTicks[0].action).toBe("Flee");
    // The Stream and Berry Bush are within the wolf's range.
    expect(wolfTicks.some((t) => t.target === "Stream" || t.target === "Berry Bush")).toBe(false);
  });

  it("explores different sights", () => {
    const sights = new Set(log.filter((t) => t.action === "Explore").map((t) => t.target));
    expect(sights.size).toBeGreaterThan(1);
  });

  it("commits to a decision instead of switching back and forth", () => {
    // A → B → A within three ticks would be dithering.
    const dithers = log.filter((t, i) => i >= 2 && t.action === log[i - 2].action && t.action !== log[i - 1].action);
    expect(dithers).toHaveLength(0);
  });
});
