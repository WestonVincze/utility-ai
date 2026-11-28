import { Reasoner } from "../../src/index.ts";
import { Scenario, h, slider, checkbox, button, breakdown, code, asPackage } from "../ui.ts";
import { appraisals, grenade, ifElse, Situation } from "./why.ai.ts";
import source from "./why.ai.ts?raw";

const RULES = [
  "if (health < 30)       return Heal",
  "if (ammo === 0)        return Reload",
  "if (enemyDistance < 20) return Attack",
  "return Take cover",
];

const PRESETS: { label: string; note: string; s: Partial<Situation> }[] = [
  { label: "Health 31%", note: "Far enemy, lightly hurt. The rules say take cover.", s: { health: 31, ammo: 12, enemyDistance: 30 } },
  { label: "Health 29%", note: "Lose 2 health and the rules switch to a completely different action. Utility scores barely move.", s: { health: 29, ammo: 12, enemyDistance: 30 } },
  { label: "Point-blank", note: "Badly hurt, but the enemy is 3 m away with a full magazine. The rules heal, standing in the open.", s: { health: 25, ammo: 12, enemyDistance: 3 } },
  { label: "One bullet", note: "One bullet left and the enemy is far away. The rules hide; utility reloads while it's safe.", s: { health: 90, ammo: 1, enemyDistance: 40 } },
];

export const why: Scenario = {
  id: "why",
  title: "Why utility AI?",
  summary: "Rules vs. scores, side by side",
  mount(root) {
    const situation: Situation = { health: 31, ammo: 12, enemyDistance: 30, grenades: 0 };
    const reasoner = new Reasoner(appraisals);

    const rulesBox = h("div", { class: "rules" });
    const utilityBox = h("div");
    const note = h("p", { class: "callout" }, "Pick a situation, or drag the sliders.");
    const verdict = h("div", { class: "verdict" });

    const sliders = {
      health: slider({ label: "Health", min: 0, max: 100, value: situation.health, format: (v) => `${v}%`, onInput: (v) => set({ health: v }) }),
      ammo: slider({ label: "Ammo", min: 0, max: 12, value: situation.ammo, onInput: (v) => set({ ammo: v }) }),
      enemyDistance: slider({ label: "Enemy distance", min: 0, max: 50, value: situation.enemyDistance, format: (v) => `${v} m`, onInput: (v) => set({ enemyDistance: v }) }),
    };

    function set(patch: Partial<Situation>, message?: string) {
      Object.assign(situation, patch);
      for (const [k, v] of Object.entries(patch)) (sliders as any)[k]?.set(v);
      if (message) note.textContent = message;
      render();
    }

    function render() {
      const rule = ifElse(situation);
      rulesBox.replaceChildren(
        ...RULES.map((line, i) => h("div", { class: `rule${i === rule.rule ? " fired" : i < rule.rule ? " skipped" : ""}` }, line)),
      );
      const results = reasoner.evaluate(situation);
      const top = results[0];
      utilityBox.replaceChildren(breakdown(results, { isWinner: (r) => r === top }));
      verdict.replaceChildren(
        h("div", {}, h("small", {}, "Rules choose"), h("strong", {}, rule.action)),
        h("div", {}, h("small", {}, "Utility chooses"), h("strong", { class: "accent-text" }, top.action.type)),
      );
    }

    root.append(
      h("p", { class: "lede" },
        "Most game and app logic starts as a chain of ",
        h("code", {}, "if"), " statements. It's easy to write, but each rule only sees one fact at a time. ",
        "Rules on a cliff edge flip on tiny changes, and every new behaviour means re-thinking the order of all the others.",
      ),
      h("p", {},
        "Utility AI gives every option a ", h("strong", {}, "score from 0 to 1"),
        " built from several ", h("em", {}, "considerations"), " and picks the highest. Options compete on the whole situation, and behaviour changes smoothly as the world does.",
      ),
      h("div", { class: "panel" },
        h("div", { class: "preset-row" }, ...PRESETS.map((p) => button(p.label, () => set({ ...p.s }, p.note)))),
        note,
        h("div", { class: "controls" }, sliders.health, sliders.ammo, sliders.enemyDistance,
          checkbox("Add a grenade action (utility only)", false, (on) => {
            if (on) reasoner.addAppraisal(grenade);
            else reasoner.removeAppraisal(grenade.id);
            set({ grenades: on ? 1 : 0 }, on ? "One new appraisal and grenades just work: try an enemy about 15 m away. For the rules, you'd have to decide where in the chain it goes, and what it breaks." : undefined);
          }),
        ),
        verdict,
        h("div", { class: "split" },
          h("div", {}, h("h4", {}, "if / else"), rulesBox),
          h("div", {}, h("h4", {}, "Utility scores"), utilityBox),
        ),
      ),
      h("h3", {}, "What to notice"),
      h("ul", {},
        h("li", {}, "Each chip is one consideration's 0–1 score. A ", h("span", { class: "chip veto inline" }, "0"), " vetoes its appraisal: you can't reload with a full magazine."),
        h("li", {}, "Curves shape each answer: ", h("code", {}, "hurt"), " uses an S-curve, so a scratch doesn't matter but 30% health does."),
        h("li", {}, "The breakdown above is ", h("code", {}, "reasoner.evaluate(situation)"), ". You get it for free with every decision, so the AI is never a black box."),
      ),
      code(asPackage(source), "why.ai.ts: the whole AI for this page"),
    );
    render();
  },
};
