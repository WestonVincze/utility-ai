import { Reasoner, CandidateResult } from "../../src/index.ts";
import { Scenario, h, slider, canvas, pointer, breakdown, code, asPackage, cssVar, button } from "../ui.ts";
import { attack, Battle, Enemy, proximity, threat, weakness } from "./targets.ai.ts";
import source from "./targets.ai.ts?raw";

const W = 560;
const H = 340;
const KINDS: Enemy["kind"][] = ["grunt", "archer", "brute"];
const ICON = { grunt: "G", archer: "A", brute: "B" };

export const targets: Scenario = {
  id: "targets",
  title: "Targets",
  summary: "Choose what to act on, not just what to do",
  mount(root) {
    const battle: Battle = {
      hero: { x: 90, y: H / 2 },
      enemies: [
        { name: "Grunt 1", kind: "grunt", x: 200, y: 120, hp: 100 },
        { name: "Archer 1", kind: "archer", x: 470, y: 70, hp: 100 },
        { name: "Brute 1", kind: "brute", x: 330, y: 250, hp: 35 },
      ],
    };
    const counts = { grunt: 1, archer: 1, brute: 1 };
    // Per-appraisal importance, so the user can see how weights shift the choice.
    const weights = { close: 1, weak: 1, threat: 1 };
    const reasoner = new Reasoner<Battle>([]);
    const rebuild = () => {
      reasoner.removeAppraisal("attack");
      reasoner.addAppraisal({
        ...attack,
        considerations: [
          { consideration: proximity, weight: weights.close },
          { consideration: weakness, weight: weights.weak },
          { consideration: threat, weight: weights.threat },
        ],
      });
    };
    rebuild();

    const { el: stage, ctx } = canvas(W, H);
    const list = h("div", { class: "enemy-list" });
    const table = h("div");
    let dragging: Enemy | null = null;
    let results: CandidateResult[] = [];

    function render() {
      results = reasoner.evaluate(battle);
      const winner = results[0]?.score > 0 ? (results[0].target as Enemy) : null;
      drawStage(winner);
      table.replaceChildren(results.length
        ? breakdown(results, { label: (r) => (r.target as Enemy).name, isWinner: (r) => r.target === winner })
        : h("p", { class: "muted" }, "No targets: the attack appraisal has nothing to score, so it can't be chosen."));
    }

    function drawStage(winner: Enemy | null) {
      const fg = cssVar("--fg"), accent = cssVar("--accent"), muted = cssVar("--muted"), line = cssVar("--line"), danger = cssVar("--danger");
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = line;
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.arc(battle.hero.x, battle.hero.y, 400, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.setLineDash([]);

      for (const r of results) {
        const e = r.target as Enemy;
        ctx.strokeStyle = e === winner ? accent : line;
        ctx.lineWidth = e === winner ? 3 : 1;
        ctx.beginPath(); ctx.moveTo(battle.hero.x, battle.hero.y); ctx.lineTo(e.x, e.y); ctx.stroke();
        ctx.fillStyle = e === winner ? accent : muted;
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillText(r.score.toFixed(2), (battle.hero.x + e.x) / 2 + 4, (battle.hero.y + e.y) / 2 - 4);
      }
      ctx.lineWidth = 1;

      for (const e of battle.enemies) {
        ctx.fillStyle = e === winner ? accent : danger;
        ctx.beginPath(); ctx.arc(e.x, e.y, 16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.font = "bold 14px system-ui, sans-serif"; ctx.textAlign = "center";
        ctx.fillText(ICON[e.kind], e.x, e.y + 5);
        // HP bar.
        ctx.fillStyle = line; ctx.fillRect(e.x - 18, e.y + 21, 36, 4);
        ctx.fillStyle = fg; ctx.fillRect(e.x - 18, e.y + 21, 36 * (e.hp / 100), 4);
        ctx.textAlign = "start";
      }
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(battle.hero.x, battle.hero.y, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cssVar("--bg"); ctx.font = "bold 13px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("You", battle.hero.x, battle.hero.y + 4); ctx.textAlign = "start";
    }

    function renderList() {
      list.replaceChildren(...battle.enemies.map((e) =>
        h("div", { class: "enemy" },
          h("strong", {}, e.name),
          slider({ label: "HP", min: 0, max: 100, step: 5, value: e.hp, onInput: (v) => { e.hp = v; render(); } }),
          button("Remove", () => { battle.enemies = battle.enemies.filter((x) => x !== e); renderList(); render(); }, "small"),
        )));
    }

    const hit = (p: { x: number; y: number }) => battle.enemies.find((e) => Math.hypot(e.x - p.x, e.y - p.y) < 20) ?? null;
    stage.addEventListener("pointerdown", (e) => {
      const p = pointer(stage, e, W);
      dragging = hit(p);
      if (!dragging && p.x > 130) {
        const kind = KINDS[(battle.enemies.length) % 3];
        battle.enemies.push({ name: `${kind[0].toUpperCase()}${kind.slice(1)} ${++counts[kind]}`, kind, x: p.x, y: p.y, hp: 100 });
        renderList();
        render();
      }
    });
    stage.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const p = pointer(stage, e, W);
      dragging.x = Math.max(130, Math.min(W - 20, p.x));
      dragging.y = Math.max(20, Math.min(H - 30, p.y));
      render();
    });
    const stopDrag = () => (dragging = null);
    window.addEventListener("pointerup", stopDrag);

    const weightSlider = (label: string, key: keyof typeof weights) =>
      slider({ label: `Importance: ${label}`, min: 0, max: 3, step: 0.25, value: weights[key], format: (v) => v.toFixed(2), onInput: (v) => { weights[key] = v; rebuild(); render(); } });

    root.append(
      h("p", { class: "lede" },
        "Real decisions are rarely just ", h("em", {}, "what"), " to do. They're ", h("em", {}, "what, and to whom"),
        ": which enemy to attack, which food to eat, which server should take a job.",
      ),
      h("p", {}, "Give an appraisal a ", h("code", {}, "targets"), " function and it's scored once per target. The best pair wins, and ",
        h("code", {}, "decision.target"), " tells you who. Considerations read the candidate from ", h("code", {}, "input.target"), "."),
      h("div", { class: "panel" },
        h("p", { class: "muted small" }, "Click to add an enemy (grunts, archers and brutes in turn). Drag to move them."),
        stage,
        h("div", { class: "controls" }, weightSlider("close", "close"), weightSlider("weak", "weak"), weightSlider("threat", "threat")),
        list,
        h("h4", {}, "Every candidate, scored"),
        table,
      ),
      h("h3", {}, "Try this"),
      h("ul", {},
        h("li", {}, "Drag the archer close: it has the highest threat, so it wins quickly."),
        h("li", {}, "Set the grunt to 10 HP: finishing off a weak enemy can beat attacking a dangerous one."),
        h("li", {}, "Set ", h("em", {}, "close"), "'s importance to 0: distance stops mattering at all. Weights are importance, not multipliers, so scores stay in 0–1."),
      ),
      code(asPackage(source), "targets.ai.ts"),
      code(`considerations: [\n  consider(proximity, undefined, { weight: 2 }), // or { consideration: proximity, weight: 2 }\n  weakness,\n  threat,\n]`, "Changing a consideration's importance for one appraisal"),
    );
    renderList();
    render();
    return () => window.removeEventListener("pointerup", stopDrag);
  },
};
