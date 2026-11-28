import { Reasoner, loadAppraisals, CandidateResult } from "../../src/index.ts";
import { Scenario, h, slider, checkbox, select, breakdown, code, asPackage } from "../ui.ts";
import { Agent, Desk, Topic, defaultDefinitions, registry } from "./routing.ai.ts";
import source from "./routing.ai.ts?raw";

const TOPICS: Topic[] = ["billing", "technical", "account"];

export const routing: Scenario = {
  id: "routing",
  title: "Beyond games: data-driven routing",
  summary: "Route support tickets, with behaviour in JSON",
  mount(root) {
    const desk: Desk = {
      ticket: { topic: "technical", urgency: 0.5, vip: false },
      agents: [
        { name: "Ana", online: true, load: 4, skills: { billing: 0.3, technical: 0.95, account: 0.5 } },
        { name: "Ben", online: true, load: 1, skills: { billing: 0.9, technical: 0.6, account: 0.7 } },
        { name: "Chloe", online: false, load: 0, skills: { billing: 0.5, technical: 0.9, account: 0.9 } },
        { name: "Dev", online: true, load: 2, skills: { billing: 0.6, technical: 0.75, account: 0.4 } },
      ],
    };

    const editor = h("textarea", { class: "json-editor", spellcheck: "false", rows: 26 });
    editor.value = JSON.stringify(defaultDefinitions, null, 2);
    const status = h("div", { class: "status" });
    const verdict = h("div", { class: "verdict" });
    const table = h("div");
    let reasoner = new Reasoner<Desk>(loadAppraisals(defaultDefinitions, registry));

    function load() {
      try {
        const appraisals = loadAppraisals<Desk>(JSON.parse(editor.value), registry);
        reasoner = new Reasoner(appraisals);
        status.className = "status ok";
        status.textContent = `✓ Loaded ${appraisals.length} appraisals`;
      } catch (e) {
        status.className = "status error";
        status.textContent = `✗ ${(e as Error).message}`;
      }
      render();
    }

    function render() {
      const results = reasoner.evaluate(desk);
      const tier = results.find((r) => r.score > 0);
      const label = (r: CandidateResult) =>
        (r.target ? `assign → ${(r.target as Agent).name}` : r.appraisalId) + (tier && r.priority < tier.priority ? " (tier not reached)" : "");
      verdict.replaceChildren(
        h("div", {}, h("small", {}, "Decision"), h("strong", { class: "accent-text" }, tier ? tier.action.type + (tier.target ? ` → ${(tier.target as Agent).name}` : "") : "nothing")),
        h("div", {}, h("small", {}, "Score"), h("strong", {}, tier ? tier.score.toFixed(2) : "–")),
      );
      table.replaceChildren(breakdown(results, { label, showPriority: true, isWinner: (r) => r === tier }));
    }

    const agentRows = h("div", { class: "agent-grid" },
      ...desk.agents.map((a) =>
        h("div", { class: "agent" },
          h("strong", {}, a.name),
          h("span", { class: "muted small" }, TOPICS.map((t) => `${t} ${a.skills[t]}`).join(" · ")),
          checkbox("online", a.online, (v) => { a.online = v; render(); }),
          slider({ label: "open tickets", min: 0, max: 5, value: a.load, onInput: (v) => { a.load = v; render(); } }),
        )));

    let timer = 0;
    editor.addEventListener("input", () => { clearTimeout(timer); timer = window.setTimeout(load, 250); });

    root.append(
      h("p", { class: "lede" },
        "Utility AI isn't only for NPCs. Any time software picks between competing options using several fuzzy factors, it fits: routing tickets, scheduling jobs, choosing a server, ranking notifications, or deciding when to retry.",
      ),
      h("p", {}, "Here, considerations are written in code, but the ", h("em", {}, "behaviour"), " (which considerations, curves, weights and priorities) is plain JSON passed to ",
        h("code", {}, "loadAppraisals()"), ". A product manager could tune it, you could A/B test it, or load it from a server without a deploy."),
      h("div", { class: "panel" },
        h("div", { class: "controls" },
          select("Ticket topic", TOPICS, desk.ticket.topic, (t) => { desk.ticket.topic = t; render(); }),
          slider({ label: "Urgency", min: 0, max: 1, step: 0.05, value: desk.ticket.urgency, format: (v) => v.toFixed(2), onInput: (v) => { desk.ticket.urgency = v; render(); } }),
          checkbox("VIP customer", desk.ticket.vip, (v) => { desk.ticket.vip = v; render(); }),
        ),
        agentRows,
        verdict,
        h("div", { class: "split" },
          h("div", {}, h("h4", {}, "Behaviour (JSON, editable)"), editor, status),
          h("div", {}, h("h4", {}, "Scores"), table),
        ),
      ),
      h("h3", {}, "Try this"),
      h("ul", {},
        h("li", {}, "Ana is the best technical agent but nearly full. Change the capacity ", h("code", {}, "weight"), " from 0.7 to 0 and she gets the ticket anyway."),
        h("li", {}, "Make a VIP ticket with urgency above 0.8: the tier-10 escalation takes over."),
        h("li", {}, "Take everyone offline: ", h("code", {}, "online"), " vetoes every agent and the ticket falls through to the queue."),
        h("li", {}, "Break the JSON on purpose, e.g. ", h("code", {}, '"use": "skil"'), ". Errors name the appraisal and field, so bad config fails loudly at load time, not silently at runtime."),
      ),
      code(asPackage(source), "routing.ai.ts: considerations in code, behaviour as data"),
      code(`const definitions = await fetch("/config/routing.json").then((r) => r.json());\nconst reasoner = new Reasoner(loadAppraisals(definitions, registry));\n\nconst decision = reasoner.decide(desk);\nif (decision?.appraisalId === "assign") assign(ticket, decision.target as Agent);`, "Using it"),
    );
    load();
    return () => clearTimeout(timer);
  },
};
