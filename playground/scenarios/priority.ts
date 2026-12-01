import { Reasoner, selection, SelectionFunction } from "../../src/index.ts";
import { Scenario, h, slider, checkbox, button, breakdown, code, asPackage, bar } from "../ui.ts";
import { appraisals, Tavern } from "./priority.ai.ts";
import source from "./priority.ai.ts?raw";

const RUNS = 500;

export const priority: Scenario = {
  id: "priority",
  title: "Priority & selection",
  summary: "Emergencies, fallbacks and variety",
  mount(root) {
    const tavern: Tavern = { hunger: 0.55, boredom: 0.6, friendNearby: 0.5, fire: false, closed: false };
    let mode: "best" | "weighted" = "best";
    let threshold = 0;

    const table = h("div");
    const histogram = h("div", { class: "histogram" });
    const thresholdSlider = slider({ label: "threshold: keep options scoring at least this fraction of the best", min: 0, max: 1, step: 0.05, value: threshold, format: (v) => v.toFixed(2), onInput: (v) => { threshold = v; run(); } });

    const selectionFn = (): SelectionFunction => (mode === "best" ? selection.best : selection.weightedRandom({ threshold }));

    function render() {
      const reasoner = new Reasoner(appraisals);
      const results = reasoner.evaluate(tavern);
      // Results are sorted by tier, then score: the first one above 0 is the best of the winning tier.
      const top = results.find((r) => r.score > 0);
      table.replaceChildren(breakdown(results, {
        showPriority: true,
        label: (r) => r.action.type + (top && r.priority < top.priority ? " (tier not reached)" : ""),
        isWinner: (r) => (mode === "best" ? r === top : r.priority === top?.priority && r.score > 0),
      }));
      run();
    }

    /** Decide many times and count what was chosen. */
    function run() {
      const reasoner = new Reasoner(appraisals, { selection: selectionFn() });
      const counts = new Map<string, number>();
      for (let i = 0; i < RUNS; i++) {
        const d = reasoner.decide(tavern);
        const key = d?.action.type ?? "(nothing)";
        counts.set(key, (counts.get(key) ?? 0) + 1);
        reasoner.reset(); // independent decisions: no history between runs
      }
      thresholdSlider.style.display = mode === "weighted" ? "" : "none";
      histogram.replaceChildren(
        h("h4", {}, `${RUNS} decisions in this exact situation`),
        ...[...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) =>
          h("div", { class: "hist-row" }, h("span", {}, k), bar(n / RUNS, "accent"), h("span", { class: "muted" }, `${Math.round((n / RUNS) * 100)}%`))),
      );
    }

    const set = (patch: Partial<Tavern>) => { Object.assign(tavern, patch); render(); };
    const modeButtons = h("div", { class: "segmented" });
    const renderModes = () => modeButtons.replaceChildren(
      button("selection.best", () => { mode = "best"; renderModes(); render(); }, mode === "best" ? "active" : ""),
      button("selection.weightedRandom()", () => { mode = "weighted"; renderModes(); render(); }, mode === "weighted" ? "active" : ""),
    );
    renderModes();

    root.append(
      h("p", { class: "lede" },
        "Pure scores have two classic problems. An emergency can be outscored by a very attractive everyday option, ",
        "and an agent that always picks the single best option is predictable, which can feel robotic in games.",
      ),
      h("h3", {}, "Priority tiers"),
      h("p", {}, "Give an appraisal a ", h("code", {}, "priority"), ". Tiers are scored from highest to lowest, and the first tier with any score above 0 wins outright. ",
        "This is the ", h("em", {}, "dual utility"), " approach: tiers decide ", h("em", {}, "which kind"), " of action, and scores decide ", h("em", {}, "which one"), " within it."),
      h("h3", {}, "Selection"),
      h("p", {}, "Inside the winning tier, the ", h("code", {}, "selection"), " option picks one. ", h("code", {}, "best"),
        " takes the top score. ", h("code", {}, "weightedRandom"), " rolls the dice in proportion to score, and ",
        h("code", {}, "threshold"), " drops options that score too far below the best."),
      h("div", { class: "panel" },
        h("div", { class: "controls" },
          slider({ label: "Hunger", min: 0, max: 1, step: 0.05, value: tavern.hunger, format: (v) => v.toFixed(2), onInput: (v) => set({ hunger: v }) }),
          slider({ label: "Boredom", min: 0, max: 1, step: 0.05, value: tavern.boredom, format: (v) => v.toFixed(2), onInput: (v) => set({ boredom: v }) }),
          slider({ label: "Friend nearby", min: 0, max: 1, step: 0.05, value: tavern.friendNearby, format: (v) => v.toFixed(2), onInput: (v) => set({ friendNearby: v }) }),
        ),
        h("div", { class: "controls" },
          checkbox("🔥 Fire! (tier 10)", tavern.fire, (v) => set({ fire: v })),
          checkbox("Closing time (tier 0 is vetoed, so the tier -1 fallback is used)", tavern.closed, (v) => set({ closed: v })),
        ),
        modeButtons,
        thresholdSlider,
        h("div", { class: "split" }, table, histogram),
      ),
      h("h3", {}, "What to notice"),
      h("ul", {},
        h("li", {}, "With the fire on, Flee wins 100% of the time, even when Eat scores 1.0. Lower tiers aren't scored at all, which also saves work."),
        h("li", {}, "A fallback tier with no considerations (it always scores 1) means ", h("code", {}, "decide()"), " never returns null."),
        h("li", {}, "With ", h("code", {}, "weightedRandom"), ", options with close scores are picked about equally often. Raise ", h("code", {}, "threshold"), " to cut off the weak ones."),
        h("li", {}, "Pass ", h("code", {}, "random"), " to the Reasoner (a seeded generator) to make random choices repeatable for replays and tests."),
      ),
      code(asPackage(source), "priority.ai.ts"),
      code(`const reasoner = new Reasoner(appraisals, {\n  selection: selection.weightedRandom({ threshold: 0.8 }),\n  random: seededRandom(42), // optional: repeatable runs\n});`, "Choosing a selection mode"),
    );
    render();
  },
};
