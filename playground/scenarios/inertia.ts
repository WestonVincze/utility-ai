import { Post } from "./inertia.ai.ts";
import { DT, NightSim, Settings } from "./inertia.sim.ts";
import { Scenario, h, slider, canvas, code, asPackage, cssVar, button, breakdown } from "../ui.ts";
import source from "./inertia.ai.ts?raw";

const W = 560;
const H = 360;
const COLORS: Record<string, string> = { Gate: "--c1", Stables: "--c2", Well: "--c3", Rest: "--muted", Idle: "--line" };

export const inertia: Scenario = {
  id: "inertia",
  title: "Inertia, cooldowns & history",
  summary: "Stop agents dithering between close options",
  mount(root) {
    const settings: Settings = { inertia: 0, restCooldown: 0, noise: 0.1 };
    let sim = new NightSim(settings);
    let running = true;
    let speed = 1;

    const { el: stage, ctx } = canvas(W, H);
    const stats = h("div", { class: "verdict" });
    const timeline = h("div", { class: "timeline" });
    const table = h("div");

    const update = (patch: Partial<Settings>) => { Object.assign(settings, patch); sim.configure({ ...settings }); };

    function draw() {
      const c = (v: string) => cssVar(v);
      ctx.clearRect(0, 0, W, H);
      // Trail: where the guard has been. Zig-zags mean dithering.
      ctx.strokeStyle = c("--accent"); ctx.globalAlpha = 0.35; ctx.lineWidth = 2;
      ctx.beginPath();
      sim.trail.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke(); ctx.globalAlpha = 1;

      for (const p of sim.night.posts) {
        const isTarget = sim.current === p.name;
        ctx.fillStyle = c(COLORS[p.name]);
        ctx.globalAlpha = 0.15 + p.suspicion * 0.6;
        ctx.beginPath(); ctx.arc(p.x, p.y, 18 + p.suspicion * 22, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI * 2); ctx.fill();
        if (isTarget) { ctx.strokeStyle = c("--fg"); ctx.lineWidth = 2; ctx.stroke(); }
        ctx.fillStyle = c("--fg"); ctx.font = "13px system-ui, sans-serif"; ctx.textAlign = "center";
        ctx.fillText(`${p.name} ${p.suspicion.toFixed(2)}`, p.x, p.y + 48);
      }
      const g = sim.night.guard;
      ctx.fillStyle = c("--fg");
      ctx.beginPath(); ctx.arc(g.x, g.y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(sim.current === "Rest" ? "💤" : "", g.x, g.y - 14);
      ctx.textAlign = "start";

      const recent = sim.recentSwitches();
      stats.replaceChildren(
        h("div", {}, h("small", {}, "Doing"), h("strong", {}, sim.current === "Rest" || sim.current === "Idle" ? sim.current : `Inspect → ${sim.current}`)),
        h("div", {}, h("small", {}, "Changes of mind (last 10 s)"), h("strong", { class: recent > 6 ? "danger-text" : "accent-text" }, recent)),
        h("div", {}, h("small", {}, "Time"), h("strong", {}, `${sim.time.toFixed(0)} s`)),
      );
      timeline.replaceChildren(...sim.timeline.map((k) => h("span", { style: `background:var(${COLORS[k]})`, title: k })));
    }

    function renderTable() {
      const results = sim.reasoner.evaluate(sim.night);
      table.replaceChildren(breakdown(results, { label: (r) => (r.target ? `inspect → ${(r.target as Post).name}` : r.appraisalId), isWinner: (r) => r === results[0] }));
    }

    let last = performance.now();
    let acc = 0;
    let frame = 0;
    let raf = 0;
    const loop = (t: number) => {
      acc += running ? Math.min(0.25, (t - last) / 1000) * speed : 0;
      last = t;
      while (acc >= DT) { sim.step(); acc -= DT; }
      draw();
      if (frame++ % 6 === 0) renderTable();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const pause = button("Pause", () => { running = !running; pause.textContent = running ? "Pause" : "Play"; });

    root.append(
      h("p", { class: "lede" },
        "Scores change every frame. When two options are close, tiny changes flip the winner back and forth: the agent walks toward one, turns around, then turns back again. ",
        "It looks broken, even though each individual decision was \"correct\".",
      ),
      h("p", {}, "This guard inspects whichever post looks most suspicious. Rustling bushes add random noise to each post's score. Watch the trail and the timeline below, then fix it."),
      h("div", { class: "panel" },
        h("div", { class: "controls" },
          slider({ label: "inertia", min: 0, max: 0.5, step: 0.05, value: settings.inertia, format: (v) => `+${Math.round(v * 100)}%`, onInput: (v) => update({ inertia: v }) }),
          slider({ label: "Rest cooldown", min: 0, max: 20, step: 1, value: settings.restCooldown, format: (v) => `${v} s`, onInput: (v) => update({ restCooldown: v }) }),
          slider({ label: "Noise", min: 0, max: 0.3, step: 0.02, value: settings.noise, format: (v) => `±${v.toFixed(2)}`, onInput: (v) => update({ noise: v }) }),
          slider({ label: "Speed", min: 0.5, max: 4, step: 0.5, value: speed, format: (v) => `${v}×`, onInput: (v) => (speed = v) }),
        ),
        h("div", { class: "preset-row" }, pause, button("Restart", () => { sim = new NightSim({ ...settings }); })),
        stage,
        stats,
        h("div", { class: "legend" },
          ...["Gate", "Stables", "Well", "Rest"].map((k) => h("span", {}, h("i", { style: `background:var(${COLORS[k]})` }), k)),
          h("span", { class: "muted" }, "← last 15 seconds"),
        ),
        timeline,
        h("h4", {}, "Live scores"),
        table,
      ),
      h("h3", {}, "The three tools"),
      h("ul", {},
        h("li", {}, h("strong", {}, "inertia"), " multiplies the current decision's score (and target's) by 1 + inertia. A challenger has to be clearly better to take over. Try +20%: the timeline turns into long solid blocks."),
        h("li", {}, h("strong", {}, "cooldown"), " blocks an appraisal for a while after it ends. With 0 s the guard rests in short bursts between every inspection; with 10 s, rests are rarer."),
        h("li", {}, h("strong", {}, "history"), " is passed to every consideration: ", h("code", {}, "history.timeSince(id, target)"), " and ", h("code", {}, "history.isCurrent(id, target)"),
          " let you write novelty, boredom or hysteresis rules yourself. The villager lesson uses both."),
        h("li", {}, "Call ", h("code", {}, "reasoner.endCurrent()"), " when an action finishes. The guard calls it after inspecting a post, which starts any cooldown."),
      ),
      code(asPackage(source), "inertia.ai.ts"),
      code(`// Times use whatever unit now() returns. Ticks and turns work too.\nconst reasoner = new Reasoner(appraisals, { inertia: 0.2, now: () => world.turn });\n\n// Per appraisal\n{ id: "rest", cooldown: 3, inertia: 0.5, ... }`, "Options"),
    );
    return () => cancelAnimationFrame(raf);
  },
};
