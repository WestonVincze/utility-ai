import { curves, CurveFunction } from "../../src/index.ts";
import { Scenario, h, slider, select, checkbox, canvas, code, cssVar, fmt } from "../ui.ts";

type Kind = "linear" | "power" | "logistic" | "step";
const KINDS: Kind[] = ["logistic", "power", "linear", "step"];

const DESCRIPTIONS: Record<Kind, string> = {
  logistic: "An S-curve. Small values barely register, then urgency ramps up quickly around the midpoint. Great for needs like hunger or fatigue.",
  power: "Exponent above 1 stays low until the input is large (urgency). Below 1 it rises fast and flattens (diminishing returns: the first few bullets matter most).",
  linear: "A straight line. Use a negative slope for 'less is better' and an intercept to stop it reaching 0, so it scales a score down without vetoing it.",
  step: "On or off. Turns a measurement into a yes/no gate, such as 'is the target in range'.",
};

const W = 520;
const H = 300;
const PAD = 36;
const WORK_SCORE = 0.5;

export const curvesScenario: Scenario = {
  id: "curves",
  title: "Response curves",
  summary: "Turn raw numbers into how much they matter",
  mount(root) {
    const state = { kind: "logistic" as Kind, steepness: 10, midpoint: 0.6, exponent: 2, slope: 1, intercept: 0, threshold: 0.7, invert: false, hunger: 50 };
    const { el: stage, ctx } = canvas(W, H);
    const paramBox = h("div", { class: "controls" });
    const desc = h("p", { class: "muted" });
    const snippet = h("div");
    const readout = h("div", { class: "verdict" });

    const build = (): { fn: CurveFunction; text: string } => {
      let fn: CurveFunction;
      let text: string;
      switch (state.kind) {
        case "logistic": fn = curves.logistic(state.steepness, state.midpoint); text = `curves.logistic(${state.steepness}, ${fmt(state.midpoint)})`; break;
        case "power": fn = curves.power(state.exponent); text = `curves.power(${fmt(state.exponent, 1)})`; break;
        case "linear": fn = curves.linear(state.slope, state.intercept); text = `curves.linear(${fmt(state.slope, 1)}, ${fmt(state.intercept)})`; break;
        case "step": fn = curves.step(state.threshold); text = `curves.step(${fmt(state.threshold)})`; break;
      }
      return state.invert ? { fn: curves.inverse(fn), text: `curves.inverse(${text})` } : { fn, text };
    };

    function params() {
      const p = (label: string, key: keyof typeof state, min: number, max: number, step: number) =>
        slider({ label, min, max, step, value: state[key] as number, format: (v) => fmt(v, step < 0.1 ? 2 : 1), onInput: (v) => { (state as any)[key] = v; draw(); } });
      const byKind: Record<Kind, HTMLElement[]> = {
        logistic: [p("Steepness", "steepness", 1, 30, 1), p("Midpoint", "midpoint", 0, 1, 0.05)],
        power: [p("Exponent", "exponent", 0.1, 5, 0.1)],
        linear: [p("Slope", "slope", -2, 2, 0.1), p("Intercept", "intercept", -1, 1, 0.05)],
        step: [p("Threshold", "threshold", 0, 1, 0.05)],
      };
      paramBox.replaceChildren(...byKind[state.kind]);
      desc.textContent = DESCRIPTIONS[state.kind];
    }

    const X = (x: number) => PAD + x * (W - PAD * 2);
    const Y = (y: number) => H - PAD - y * (H - PAD * 2);

    function draw() {
      const { fn, text } = build();
      const ink = cssVar("--fg"), muted = cssVar("--muted"), accent = cssVar("--accent"), line = cssVar("--line"), warn = cssVar("--warn");
      ctx.clearRect(0, 0, W, H);
      ctx.font = "12px system-ui, sans-serif";

      // Grid and axes.
      ctx.strokeStyle = line;
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo(X(0), Y(i / 4)); ctx.lineTo(X(1), Y(i / 4)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(X(i / 4), Y(0)); ctx.lineTo(X(i / 4), Y(1)); ctx.stroke();
      }
      ctx.fillStyle = muted;
      ctx.fillText("hunger →", X(1) - 52, H - 10);
      ctx.save(); ctx.translate(12, Y(0.5) + 30); ctx.rotate(-Math.PI / 2); ctx.fillText("score →", 0, 0); ctx.restore();
      ctx.fillText("0", X(0) - 4, H - 20); ctx.fillText("100", X(1) - 10, H - 20);

      // The competing option: "keep working" always scores 0.5.
      ctx.strokeStyle = warn; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(X(0), Y(WORK_SCORE)); ctx.lineTo(X(1), Y(WORK_SCORE)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = warn; ctx.fillText("Work (always 0.5)", X(0) + 4, Y(WORK_SCORE) - 6);

      // The curve.
      ctx.strokeStyle = accent; ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const x = i / 200;
        i === 0 ? ctx.moveTo(X(x), Y(fn(x))) : ctx.lineTo(X(x), Y(fn(x)));
      }
      ctx.stroke();

      // Current input.
      const x = state.hunger / 100, y = fn(x);
      ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(X(x), Y(0)); ctx.lineTo(X(x), Y(y)); ctx.lineTo(X(0), Y(y)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(X(x), Y(y), 6, 0, Math.PI * 2); ctx.fill();

      // Where does eating start to beat working?
      let crossing: number | null = null;
      for (let i = 0; i <= 100; i++) if (fn(i / 100) > WORK_SCORE) { crossing = i; break; }

      snippet.replaceChildren(code(`const hunger: IConsideration<Agent> = {\n  name: "hunger",\n  evaluate: (agent) => agent.hunger / 100,\n  curve: ${text},\n};`));
      readout.replaceChildren(
        h("div", {}, h("small", {}, "Eat scores"), h("strong", { class: "accent-text" }, fmt(y))),
        h("div", {}, h("small", {}, "Decision"), h("strong", {}, y > WORK_SCORE ? "Eat" : "Keep working")),
        h("div", {}, h("small", {}, "Stops working to eat at"), h("strong", {}, crossing === null ? "never" : `hunger ${crossing}`)),
      );
    }

    stage.addEventListener("pointermove", (e) => {
      if (e.buttons !== 1) return;
      const rect = stage.getBoundingClientRect();
      const x = ((e.clientX - rect.left) * (W / rect.width) - PAD) / (W - PAD * 2);
      state.hunger = Math.round(Math.max(0, Math.min(1, x)) * 100);
      hungerSlider.set(state.hunger);
      draw();
    });

    const hungerSlider = slider({ label: "Hunger (input)", min: 0, max: 100, value: state.hunger, onInput: (v) => { state.hunger = v; draw(); } });

    root.append(
      h("p", { class: "lede" },
        "Raw values rarely matter in a straight line. Being 10% hungry is nothing; being 90% hungry is an emergency. ",
        "A ", h("strong", {}, "response curve"), " maps a consideration's raw 0–1 input to how much it should count.",
      ),
      h("p", {}, "Here a worker decides between ", h("em", {}, "Eat"), " (scored by the curve) and ", h("em", {}, "Keep working"),
        " (always 0.5). Change the curve and watch the hunger level at which they take a break move."),
      h("div", { class: "panel" },
        h("div", { class: "controls" },
          select("Curve", KINDS, state.kind, (k) => { state.kind = k; params(); draw(); }),
          checkbox("inverse()", state.invert, (v) => { state.invert = v; draw(); }),
          hungerSlider,
        ),
        paramBox,
        desc,
        stage,
        h("p", { class: "muted small" }, "Tip: drag on the chart to move the input."),
        readout,
      ),
      snippet,
      h("h3", {}, "Tips"),
      h("ul", {},
        h("li", {}, "Every curve clamps its input and output to 0–1, so a bad input can't break a decision."),
        h("li", {}, "Tune curves, not code: a different ", h("code", {}, "midpoint"), " gives a more or less patient worker with no other changes."),
        h("li", {}, "Curves can also be set in JSON definitions, e.g. ", h("code", {}, '{ "type": "logistic", "midpoint": 0.6 }'), "."),
      ),
    );
    params();
    draw();
  },
};
