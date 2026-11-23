/**
 * Interactive Utility AI Visualizer
 *
 * Provides a live-editable context with sliders and a "Decide Action" button.
 * Each appraisal's score is broken down into consideration-level detail
 * so the user can see exactly why a decision was made.
 *
 * Serve with: npx vite examples/interactive --open
 */

import { Reasoner, IContext, IConsideration, IAppraisal, CurveFunction } from "../../src/main.ts";

// ─── World & Types ──────────────────────────────────────────────────────────

interface Position { x: number; y: number }

interface WorldObject {
  type: "food" | "water" | "rest" | "curiosity";
  name: string;
  position: Position;
}

const WORLD: WorldObject[] = [
  { type: "food", name: "Apple Tree", position: { x: 50, y: 0 } },
  { type: "food", name: "Berry Bush", position: { x: 5, y: 30 } },
  { type: "water", name: "Stream", position: { x: 0, y: 40 } },
  { type: "water", name: "Well", position: { x: 30, y: -10 } },
  { type: "rest", name: "Camp Bedroll", position: { x: 10, y: 15 } },
  { type: "rest", name: "Hay Pile", position: { x: 20, y: 20 } },
  { type: "curiosity", name: "Shiny Rock", position: { x: -20, y: 30 } },
  { type: "curiosity", name: "Strange Flowers", position: { x: -10, y: -30 } },
];

interface RpgContext extends IContext {
  hunger: number;
  thirst: number;
  energy: number;
  position: Position;
  worldObjects: WorldObject[];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function distance(a: Position, b: Position): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function nearestOfType(
  pos: Position, objects: WorldObject[], type: WorldObject["type"]
): { distance: number; name: string } | null {
  const matches = objects.filter((o) => o.type === type);
  if (matches.length === 0) return null;
  let best = matches[0];
  let bestDist = distance(pos, best.position);
  for (let i = 1; i < matches.length; i++) {
    const d = distance(pos, matches[i].position);
    if (d < bestDist) { bestDist = d; best = matches[i]; }
  }
  return { distance: bestDist, name: best.name };
}

// ─── Curves ─────────────────────────────────────────────────────────────────

const quadratic: CurveFunction = (s) => s * s;
const logistic: CurveFunction = (s) => 1 / (1 + Math.exp(-12 * (s - 0.5)));

const CURVE_LABELS = new Map<CurveFunction, string>([
  [quadratic, "²"],
  [logistic, "S"],
]);

// ─── Consideration Factories ────────────────────────────────────────────────

function needUrgency(label: string, getValue: (ctx: RpgContext) => number): IConsideration<RpgContext> & { _label: string } {
  return { _label: label, evaluate: (ctx) => getValue(ctx) / 100, curveFunction: quadratic, weight: 1 };
}

function proximity(label: string, type: WorldObject["type"], maxDist = 60): IConsideration<RpgContext> & { _label: string } {
  return {
    _label: label,
    evaluate: (ctx) => {
      const target = nearestOfType(ctx.position, ctx.worldObjects, type);
      return target ? Math.max(0, 1 - target.distance / maxDist) : 0;
    },
    curveFunction: logistic,
    weight: 1,
  };
}

const noise: IConsideration<RpgContext> & { _label: string } = {
  _label: "random",
  evaluate: () => Math.random() * 0.15,
  weight: 1,
};

// ─── Build Reasoner ─────────────────────────────────────────────────────────

function createReasoner(): Reasoner<RpgContext> {
  const r = new Reasoner<RpgContext>([]);

  r.addAppraisal({
    id: "eat", action: { type: "Eat", parameters: { animation: "eat" } },
    considerations: [
      { consideration: needUrgency("hunger", (ctx) => ctx.hunger), weight: 3 },
      { consideration: proximity("food dist", "food", 60) },
    ],
    scoringFunction: (s) => s[0] * s[1], weight: 1,
  });

  r.addAppraisal({
    id: "drink", action: { type: "Drink", parameters: { animation: "drink" } },
    considerations: [
      { consideration: needUrgency("thirst", (ctx) => ctx.thirst), weight: 3 },
      { consideration: proximity("water dist", "water", 50) },
    ],
    scoringFunction: (s) => s[0] * s[1], weight: 1,
  });

  r.addAppraisal({
    id: "rest", action: { type: "Rest", parameters: { animation: "sleep" } },
    considerations: [
      { consideration: needUrgency("fatigue", (ctx) => 100 - ctx.energy), weight: 3 },
      { consideration: proximity("bed dist", "rest", 40) },
    ],
    scoringFunction: (s) => s[0] * s[1], weight: 1,
  });

  r.addAppraisal({
    id: "explore", action: { type: "Explore", parameters: { animation: "walk" } },
    considerations: [
      { consideration: proximity("curiosity dist", "curiosity", 80), weight: 2 },
      { consideration: noise },
    ],
    scoringFunction: (s) => (s[0] + s[1]) / 2, weight: 0.8,
  });

  r.addAppraisal({
    id: "idle", action: { type: "Idle", parameters: { animation: "stand" } },
    considerations: [{ consideration: noise }],
    scoringFunction: (s) => s[0], weight: 0.3,
  });

  return r;
}

// ─── Detail extraction ──────────────────────────────────────────────────────

interface ConsiderationDetail {
  raw: number;
  curved: number;
  weighted: number;
  curveLabel: string;
  weight: number;
  label: string;
}

function evaluateConsideration(
  ctx: RpgContext,
  entry: { consideration: IConsideration<RpgContext, any>; params?: any; weight?: number },
): ConsiderationDetail {
  const { consideration, params, weight: entryWeight } = entry;
  const raw = consideration.evaluate(ctx, params);
  const curved = consideration.curveFunction ? consideration.curveFunction(raw) : raw;
  const effectiveWeight = entryWeight ?? consideration.weight ?? 1;
  return {
    raw,
    curved,
    weighted: curved * effectiveWeight,
    curveLabel: consideration.curveFunction ? CURVE_LABELS.get(consideration.curveFunction) ?? "ƒ" : "",
    weight: effectiveWeight,
    label: (consideration as any)._label ?? "",
  };
}

// ─── Scoring strategy labels ────────────────────────────────────────────────

function scoringLabel(fn?: (s: number[]) => number): string {
  if (!fn) return "average";
  const src = fn.toString();
  if (src.includes("*")) return "multiply";
  if (src.includes("+")) return "average";
  return "custom";
}

// ─── Context info (nearest distances) ────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  food: "Nearest food", water: "Nearest water", rest: "Nearest bed", curiosity: "Nearest curiosity",
};

function updateContextInfo(ctx: RpgContext): void {
  for (const [type, label] of Object.entries(TYPE_LABELS)) {
    const el = document.getElementById(`nearest-${type}`)!;
    const target = nearestOfType(ctx.position, ctx.worldObjects, type as WorldObject["type"]);
    el.textContent = target ? `${target.name} (${target.distance.toFixed(0)}m)` : "none";
  }
}

// ─── Render ─────────────────────────────────────────────────────────────────

const EMOJI: Record<string, string> = {
  Eat: "🍎", Drink: "💧", Rest: "🛏️", Explore: "🔍", Idle: "💤",
};

function render(ctx: RpgContext, reasoner: Reasoner<RpgContext>): void {
  // ── Refresh context info ──
  updateContextInfo(ctx);

  // ── Build evaluation results ──
  const appraisals = (reasoner as any).appraisals as any[];
  const entries: { appraisal: any; total: number; details: ConsiderationDetail[]; combined: number }[] = [];

  let bestTotal = -Infinity;

  for (const appraisal of appraisals) {
    const details = appraisal.considerations.map((c: any) => evaluateConsideration(ctx, c));
    const scores = details.map((d: ConsiderationDetail) => d.weighted);
    const scoringFn = appraisal.scoringFunction ?? reasoner["defaultScoringFunction"];
    const combined = scoringFn(scores);
    const weight = appraisal.weight ?? reasoner["defaultWeight"];
    const total = combined * weight;
    if (total > bestTotal) bestTotal = total;
    entries.push({ appraisal, total, details, combined });
  }

  entries.sort((a, b) => b.total - a.total);
  const winner = entries[0];
  bestTotal = Math.max(bestTotal, 0.001);

  // ── Winner banner ──
  const banner = document.getElementById("winner-banner")!;
  const winnerLabel = document.getElementById("winner-label")!;
  if (winner && winner.total > 0) {
    const emoji = EMOJI[winner.appraisal.action.type] ?? "❓";
    banner.className = "has-winner";
    winnerLabel.innerHTML = `${emoji} ${winner.appraisal.action.type} <span class="score">${winner.total.toFixed(3)}</span>`;
  } else {
    banner.className = "";
    winnerLabel.textContent = "No action selected (all scores are 0)";
  }

  // ── Scores list ──
  const list = document.getElementById("scores-list")!;
  list.innerHTML = "";

  for (const { appraisal, total, details, combined } of entries) {
    const emoji = EMOJI[appraisal.action.type] ?? "❓";
    const pct = bestTotal > 0 ? (total / bestTotal) * 100 : 0;
    const isWinner = total === bestTotal && total > 0;
    const container = document.createElement("div");
    container.className = `appraisal-card${isWinner ? " winner" : ""}`;

    // Header
    container.innerHTML = `
      <div class="appraisal-row">
        <span class="appraisal-icon">${emoji}</span>
        <span class="appraisal-name">${appraisal.action.type}</span>
        <div class="score-bar-track">
          <div class="score-bar-fill" style="width:${Math.min(pct, 100)}%"></div>
        </div>
        <span class="appraisal-score">${total.toFixed(3)}${isWinner ? " ★" : ""}</span>
      </div>
      <div class="appraisal-detail">
        <div class="scoring-fn">scoring: ${scoringLabel(appraisal.scoringFunction)} | weight: ${appraisal.weight ?? 1}</div>
      </div>
    `;

    // Consideration breakdown
    for (const d of details) {
      const parts = [`<span class="c-label">${d.label}</span>`];
      parts.push(`<span class="c-raw">${d.raw.toFixed(3)}</span>`);
      if (d.curveLabel) {
        parts.push(`<span class="c-arrow">→</span>`);
        parts.push(`<span class="c-curve-label">${d.curveLabel}</span>`);
        parts.push(`<span class="c-curved">${d.curved.toFixed(3)}</span>`);
      }
      parts.push(`<span class="c-arrow">→</span>`);
      parts.push(`<span class="c-weight">×${d.weight.toFixed(1)}</span>`);
      parts.push(`<span class="c-weighted">${d.weighted.toFixed(3)}</span>`);

      const row = document.createElement("div");
      row.className = "consideration-row";
      row.innerHTML = parts.join("");
      container.querySelector(".appraisal-detail")!.appendChild(row);
    }

    // Final row
    const finalRow = document.createElement("div");
    finalRow.className = "final-row";
    finalRow.innerHTML = `
      <span>combined: <strong>${combined.toFixed(3)}</strong></span>
      <span>× weight ${(appraisal.weight ?? 1).toFixed(2)}</span>
      <span>= <strong>${total.toFixed(3)}</strong></span>
    `;
    container.querySelector(".appraisal-detail")!.appendChild(finalRow);

    list.appendChild(container);
  }
}

// ─── Bootstrap ──────────────────────────────────────────────────────────────

const reasoner = createReasoner();

function readContext(): RpgContext {
  return {
    hunger: parseInt((document.getElementById("hunger") as HTMLInputElement).value, 10),
    thirst: parseInt((document.getElementById("thirst") as HTMLInputElement).value, 10),
    energy: parseInt((document.getElementById("energy") as HTMLInputElement).value, 10),
    position: {
      x: parseInt((document.getElementById("pos-x") as HTMLInputElement).value, 10),
      y: parseInt((document.getElementById("pos-y") as HTMLInputElement).value, 10),
    },
    worldObjects: WORLD,
  };
}

function decide(): void {
  reasoner.unlockDecision();
  const ctx = readContext();
  render(ctx, reasoner);
}

// ── Wire up sliders: update display value on input ──

for (const id of ["hunger", "thirst", "energy", "pos-x", "pos-y"]) {
  const slider = document.getElementById(id) as HTMLInputElement;
  const display = document.getElementById(`${id}-value`)!;
  if (!slider || !display) {
    console.warn(`Missing slider or display for #${id}`);
    continue;
  }
  slider.addEventListener("input", () => {
    display.textContent = slider.value;
  });
}

// ── Decide button ──

document.getElementById("decide-btn")!.addEventListener("click", decide);

// ── Live toggle ──

const liveCheckbox = document.getElementById("live-toggle") as HTMLInputElement;
for (const id of ["hunger", "thirst", "energy", "pos-x", "pos-y"]) {
  const slider = document.getElementById(id) as HTMLInputElement;
  slider.addEventListener("input", () => {
    if (liveCheckbox.checked) decide();
  });
}

// ── World objects table ──

const tbody = document.getElementById("world-objects-table")!;
for (const obj of WORLD) {
  const tr = document.createElement("tr");
  tr.innerHTML = `<td>${obj.name}</td><td>${obj.type}</td><td>${obj.position.x}</td><td>${obj.position.y}</td>`;
  tbody.appendChild(tr);
}

// ── Initial render ──

decide();
