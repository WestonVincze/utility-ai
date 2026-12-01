import "./style.css";
import { h, code, Scenario } from "./ui.ts";
import { why } from "./scenarios/why.ts";
import { curvesScenario } from "./scenarios/curves.ts";
import { targets } from "./scenarios/targets.ts";
import { priority } from "./scenarios/priority.ts";
import { inertia } from "./scenarios/inertia.ts";
import { routing } from "./scenarios/routing.ts";
import { villager } from "./scenarios/villager.ts";

const SCENARIOS: Scenario[] = [why, curvesScenario, targets, priority, inertia, routing, villager];

const home: Scenario = {
  id: "",
  title: "UtilitAI playground",
  summary: "",
  mount(root) {
    root.append(
      h("p", { class: "lede" },
        "UtilitAI is a small, typed library for making decisions: game characters choosing what to do next, simulations, or any app that has to pick between competing options. ",
        "These interactive lessons show how it works and why you might want it. Every scenario runs the real library in your browser.",
      ),
      code(`npm install utilitai`),
      h("h3", {}, "The idea in one minute"),
      h("p", {}, "Instead of hand-ordering rules, describe each possible ", h("strong", {}, "action"), " and the ", h("strong", {}, "considerations"),
        " that make it a good idea right now. Each consideration returns a score from 0 to 1. They're combined, and the best-scoring action wins."),
      code(`import { Reasoner, curves } from "utilitai";

const reasoner = new Reasoner<World>([
  {
    id: "eat",
    action: { type: "Eat" },
    considerations: [
      { name: "hunger", evaluate: (w) => w.hunger / 100, curve: curves.logistic(10, 0.4) },
      { name: "has food", evaluate: (w) => (w.food > 0 ? 1 : 0) }, // a 0 vetoes the action
    ],
  },
  { id: "work", action: { type: "Work" }, considerations: [], weight: 0.5 },
]);

const decision = reasoner.decide(world); // { appraisalId: "eat", action: { type: "Eat" }, score: 0.73, ... }`),
      h("h3", {}, "Why use it"),
      h("div", { class: "cards" },
        card("Behaviour that scales", "Adding an action is one more appraisal. No re-ordering rules or untangling state machines."),
        card("Smooth, believable choices", "Curves and weights make behaviour change gradually instead of flipping at hard-coded thresholds."),
        card("Explainable", "reasoner.evaluate() gives the score of every option and every consideration. Nothing is a black box."),
        card("Built for real loops", "Targets, priority tiers, inertia, cooldowns and decision history are built in."),
        card("Tunable as data", "Define behaviour in JSON and tweak it without recompiling."),
        card("Tiny and typed", "No dependencies, no runtime assumptions. Works in browsers, Node and game engines."),
      ),
      h("h3", {}, "Lessons"),
      h("ol", { class: "lesson-list" }, ...SCENARIOS.map((s) => h("li", {}, h("a", { href: `#/${s.id}` }, s.title), h("span", { class: "muted" }, ` · ${s.summary}`)))),
    );
  },
};

function card(title: string, body: string) {
  return h("div", { class: "card" }, h("strong", {}, title), h("p", {}, body));
}

const nav = document.getElementById("nav")!;
const main = document.getElementById("main")!;
let cleanup: (() => void) | void;

function route() {
  const id = location.hash.replace(/^#\/?/, "");
  const index = SCENARIOS.findIndex((s) => s.id === id);
  const scenario = index >= 0 ? SCENARIOS[index] : home;

  cleanup?.();
  main.replaceChildren();
  const body = h("div", { class: "scenario" });
  if (index >= 0) main.append(h("div", { class: "eyebrow" }, `Lesson ${index + 1} of ${SCENARIOS.length}`));
  main.append(h("h1", {}, scenario.title), body);
  cleanup = scenario.mount(body);

  const prev = SCENARIOS[index - 1];
  const next = index === -1 ? SCENARIOS[0] : SCENARIOS[index + 1];
  main.append(h("nav", { class: "pager" },
    index >= 0 ? h("a", { href: prev ? `#/${prev.id}` : "#/" }, `← ${prev ? prev.title : "Introduction"}`) : h("span"),
    next ? h("a", { href: `#/${next.id}` }, `${next.title} →`) : h("span"),
  ));

  nav.replaceChildren(
    h("a", { href: "#/", class: index === -1 ? "active" : "" }, "Introduction"),
    ...SCENARIOS.map((s, i) => h("a", { href: `#/${s.id}`, class: i === index ? "active" : "" }, h("span", { class: "num" }, i + 1), h("span", {}, s.title, h("small", {}, s.summary)))),
  );
  document.title = index >= 0 ? `${scenario.title} · UtilitAI` : "UtilitAI playground";
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);
route();
