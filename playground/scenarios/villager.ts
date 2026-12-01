import { createWorld, createVillagerReasoner, step, Place, World, WOLF_RANGE, TickLog } from "../../examples/villager/sim.ts";
import { Scenario, h, slider, canvas, pointer, code, asPackage, cssVar, button, breakdown, bar } from "../ui.ts";
import source from "../../examples/villager/sim.ts?raw";

const W = 560;
const H = 470;
const SCALE = 4.4;
const ORIGIN = { x: 50, y: 48 };
const ICONS: Record<Place["kind"], string> = { food: "🍓", water: "💧", bed: "⛺", sight: "✨" };
const WOLF_TICKS = 12;

const toScreen = (p: { x: number; y: number }) => ({ x: (p.x + ORIGIN.x) * SCALE, y: (p.y + ORIGIN.y) * SCALE });
const toWorld = (p: { x: number; y: number }) => ({ x: p.x / SCALE - ORIGIN.x, y: p.y / SCALE - ORIGIN.y });

export const villager: Scenario = {
  id: "villager",
  title: "Putting it together",
  summary: "A villager with needs, places and a wolf",
  mount(root) {
    let world: World;
    let reasoner: ReturnType<typeof createVillagerReasoner>;
    let wolfUntil = -1;
    let last: TickLog | null = null;
    const log: TickLog[] = [];
    let running = true;
    let ticksPerSecond = 4;

    const reset = () => {
      world = createWorld();
      reasoner = createVillagerReasoner(world, Math.random);
      wolfUntil = -1;
      last = null;
      log.length = 0;
    };
    reset();

    const { el: stage, ctx } = canvas(W, H);
    const needs = h("div", { class: "needs" });
    const table = h("div");
    const history = h("ol", { class: "history" });

    stage.addEventListener("pointerdown", (e) => {
      world.wolf = toWorld(pointer(stage, e, W));
      wolfUntil = world.tick + WOLF_TICKS;
      draw();
    });

    function tick() {
      if (world.tick >= wolfUntil) world.wolf = null;
      last = step(world, reasoner);
      const prev = log[log.length - 1];
      if (!prev || prev.action !== last.action || prev.target !== last.target) {
        log.push(last);
        if (log.length > 12) log.shift();
        history.replaceChildren(...[...log].reverse().map((t) => h("li", {}, h("span", { class: "muted" }, `t${t.tick}`), ` ${t.action}${t.target ? ` → ${t.target}` : ""}`, t.wolf ? " 🐺" : "")));
      }
    }

    function draw() {
      const c = cssVar;
      ctx.clearRect(0, 0, W, H);
      ctx.textAlign = "center";
      if (world.wolf) {
        const w = toScreen(world.wolf);
        ctx.fillStyle = c("--danger"); ctx.globalAlpha = 0.12;
        ctx.beginPath(); ctx.arc(w.x, w.y, WOLF_RANGE * SCALE, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      const target = reasoner.history.current?.target as Place | undefined;
      const v = toScreen(world.villager.position);
      if (target) {
        const t = toScreen(target.position);
        ctx.strokeStyle = c("--accent"); ctx.setLineDash([5, 5]); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(v.x, v.y); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
      }
      for (const p of world.places) {
        const s = toScreen(p.position);
        ctx.font = "26px system-ui, sans-serif";
        ctx.globalAlpha = p.kind === "food" && !p.stock ? 0.3 : 1;
        ctx.fillText(ICONS[p.kind], s.x, s.y + 9);
        ctx.globalAlpha = 1;
        ctx.font = "12px system-ui, sans-serif"; ctx.fillStyle = c("--muted");
        ctx.fillText(p.name + (p.kind === "food" ? ` (${p.stock})` : ""), s.x, s.y + 28);
      }
      if (world.wolf) {
        const w = toScreen(world.wolf);
        ctx.font = "28px system-ui, sans-serif"; ctx.fillText("🐺", w.x, w.y + 10);
      }
      ctx.font = "26px system-ui, sans-serif";
      ctx.fillText("🧑", v.x, v.y + 9);
      ctx.textAlign = "start";

      const vil = world.villager;
      needs.replaceChildren(
        ...(["hunger", "thirst", "fatigue"] as const).map((k) =>
          h("div", { class: "need" }, h("span", {}, k), bar(vil[k] / 100, vil[k] > 70 ? "danger" : "accent"), h("span", { class: "muted" }, Math.round(vil[k])))),
        h("div", { class: "need" }, h("span", {}, "doing"), h("strong", {}, last ? `${last.action}${last.target ? ` → ${last.target}` : ""}` : "–")),
      );
    }

    function renderTable() {
      const results = reasoner.evaluate(world).filter((r) => r.score > 0 || r.priority > 0).slice(0, 8);
      const current = reasoner.history.current;
      table.replaceChildren(breakdown(results, {
        showPriority: true,
        label: (r) => r.appraisalId + (r.target ? ` → ${(r.target as Place).name}` : ""),
        isWinner: (r) => r.appraisalId === current?.appraisalId && r.target === current?.target,
      }));
    }

    let acc = 0;
    let lastTime = performance.now();
    let raf = 0;
    const loop = (t: number) => {
      if (running) acc += Math.min(0.5, (t - lastTime) / 1000) * ticksPerSecond;
      lastTime = t;
      let ticked = false;
      while (acc >= 1) { tick(); acc -= 1; ticked = true; }
      draw();
      if (ticked) renderTable();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const pause = button("Pause", () => { running = !running; pause.textContent = running ? "Pause" : "Play"; });
    const appraisalsSource = source.slice(source.indexOf("// ─── Considerations"), source.indexOf("export function createVillagerReasoner"));

    root.append(
      h("p", { class: "lede" },
        "Everything at once: a villager balances hunger, thirst and fatigue, picks ", h("em", {}, "which"),
        " berry bush or well to use, explores when content, and drops everything to run from a wolf.",
      ),
      h("p", {}, h("strong", {}, "Click the map to drop a wolf."), " The villager flees (priority 10) and won't use places inside the red circle until it's gone."),
      h("div", { class: "panel" },
        h("div", { class: "preset-row" }, pause, button("Restart", () => { reset(); history.replaceChildren(); renderTable(); }),
          slider({ label: "Speed", min: 1, max: 20, value: ticksPerSecond, format: (v) => `${v} ticks/s`, onInput: (v) => (ticksPerSecond = v) })),
        h("div", { class: "split wide-left" },
          stage,
          h("div", {}, needs, h("h4", {}, "Recent decisions"), history),
        ),
        h("h4", {}, "Live scores (top candidates)"),
        table,
      ),
      h("h3", {}, "How it's built"),
      h("ul", {},
        h("li", {}, h("strong", {}, "Targets:"), " Eat, Drink, Sleep and Explore each score every matching place. Distance halves a score at most (", h("code", {}, "linear(-0.5, 1)"), "), so it never vetoes a real need."),
        h("li", {}, h("strong", {}, "Priority:"), " Flee is tier 10 and Idle is tier -1."),
        h("li", {}, h("strong", {}, "History:"), " ", h("code", {}, "novelty"), " uses ", h("code", {}, "history.timeSince(\"explore\", target)"), " so it visits sights it hasn't seen lately. ",
          h("code", {}, "wolfNearby"), " uses ", h("code", {}, "history.isCurrent(\"flee\")"), " to keep running until well clear (hysteresis)."),
        h("li", {}, h("strong", {}, "Ticks as time:"), " the Reasoner uses ", h("code", {}, "now: () => world.tick"), ", so cooldowns are in ticks."),
        h("li", {}, "The library never moves the villager. Your game loop performs the action and calls ", h("code", {}, "endCurrent()"), " when it's done."),
      ),
      code(asPackage(appraisalsSource.replace(/\.\.\/\.\.\/src\/index\.ts/g, "utilitai")), "examples/villager/sim.ts (considerations and appraisals)"),
      h("p", { class: "muted" }, "The same simulation runs headless in the test suite, which checks that needs stay under control across several random seeds. Behaviour tests like these are a good way to keep AI tuning honest."),
    );
    renderTable();
    return () => cancelAnimationFrame(raf);
  },
};

