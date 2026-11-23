/**
 * RPG NPC Example — Utility AI Decision Making
 *
 * An NPC with hunger, thirst, and energy must decide what to do.
 * The world has scattered objects (food, water, beds, curiosities).
 * Distance to relevant objects factors into every decision.
 *
 * Key concepts demonstrated:
 *   - Considerations with curve functions (quadratic, logistic)
 *   - Multiplication scoring for need-based actions
 *   - Average scoring for exploration/curiosity actions
 *   - Weights to prioritise urgency over convenience
 *   - Dynamic appraisal injection for one-time events
 *
 * Run with: npx tsx examples/rpg_npc.ts
 */

import { Reasoner, IContext, IConsideration, IAppraisal, CurveFunction } from "../src/main.ts";

// ─── Helpers ────────────────────────────────────────────────────────────────

interface Position { x: number; y: number }

function distance(a: Position, b: Position): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

// ─── World Types ────────────────────────────────────────────────────────────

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

// ─── NPC Context ────────────────────────────────────────────────────────────

interface RpgContext extends IContext {
  hunger: number;        // 0–100 (100 = starving)
  thirst: number;        // 0–100 (100 = dehydrated)
  energy: number;        // 0–100 (100 = fully rested)
  position: Position;
  worldObjects: WorldObject[];
}

// ─── Object Locator ─────────────────────────────────────────────────────────

function nearestOfType(
  pos: Position,
  objects: WorldObject[],
  type: WorldObject["type"]
): { distance: number; name: string; position: Position } | null {
  const matches = objects.filter((o) => o.type === type);
  if (matches.length === 0) return null;

  let best = matches[0];
  let bestDist = distance(pos, best.position);

  for (let i = 1; i < matches.length; i++) {
    const d = distance(pos, matches[i].position);
    if (d < bestDist) {
      bestDist = d;
      best = matches[i];
    }
  }

  return { distance: bestDist, name: best.name, position: best.position };
}

// ─── Curves ─────────────────────────────────────────────────────────────────

/** Quadratic — scores grow slowly at first, then shoot up (urgency). */
const quadratic: CurveFunction = (s) => s * s;

/** Logistic S-curve — sharp transition near the midpoint. */
const logistic: CurveFunction = (s) => 1 / (1 + Math.exp(-12 * (s - 0.5)));

// ─── Consideration Factories ────────────────────────────────────────────────

/**
 * How urgent a need is (0–1). Quadratic curve means moderate needs
 * stay low while critical needs dominate — the NPC won't bother eating
 * until hunger actually hurts.
 */
function needUrgency(getValue: (ctx: RpgContext) => number): IConsideration<RpgContext> {
  return { evaluate: (ctx) => getValue(ctx) / 100, curveFunction: quadratic, weight: 1 };
}

/**
 * Distance to the nearest object of a type (0 = far or absent, 1 = right here).
 * The logistic curve creates a sweet spot: close enough is almost as good as adjacent.
 */
function proximity(type: WorldObject["type"], maxDist = 60): IConsideration<RpgContext> {
  return {
    evaluate: (ctx) => {
      const target = nearestOfType(ctx.position, ctx.worldObjects, type);
      return target ? Math.max(0, 1 - target.distance / maxDist) : 0;
    },
    curveFunction: logistic,
    weight: 1,
  };
}

/** Small random noise to break ties and add variety. */
const noise: IConsideration<RpgContext> = {
  evaluate: () => Math.random() * 0.15,
  weight: 1,
};

// ─── Build Appraisals ───────────────────────────────────────────────────────

function createRpgReasoner(): Reasoner<RpgContext> {
  const reasoner = new Reasoner<RpgContext>([]);

  // ── Eat ──────────────────────────────────────────────────────────
  // Score = hungerUrgency × foodProximity
  // If either is 0, the whole score is 0 — no point eating if not hungry
  // or if no food exists nearby.
  reasoner.addAppraisal({
    id: "eat",
    action: { type: "Eat", parameters: { animation: "eat" } },
    considerations: [
      { consideration: needUrgency((ctx) => ctx.hunger), weight: 3 },
      { consideration: proximity("food", 60) },
    ],
    scoringFunction: (s) => s[0] * s[1],
    weight: 1,
  });

  // ── Drink ────────────────────────────────────────────────────────
  reasoner.addAppraisal({
    id: "drink",
    action: { type: "Drink", parameters: { animation: "drink" } },
    considerations: [
      { consideration: needUrgency((ctx) => ctx.thirst), weight: 3 },
      { consideration: proximity("water", 50) },
    ],
    scoringFunction: (s) => s[0] * s[1],
    weight: 1,
  });

  // ── Rest ─────────────────────────────────────────────────────────
  // Fatigue = 100 - energy, so high energy → low rest urgency.
  reasoner.addAppraisal({
    id: "rest",
    action: { type: "Rest", parameters: { animation: "sleep" } },
    considerations: [
      { consideration: needUrgency((ctx) => 100 - ctx.energy), weight: 3 },
      { consideration: proximity("rest", 40) },
    ],
    scoringFunction: (s) => s[0] * s[1],
    weight: 1,
  });

  // ── Explore ──────────────────────────────────────────────────────
  // Curiosity-driven wandering. Uses average — noise prevents it from
  // ever being zero, so there's always a tiny chance to explore.
  reasoner.addAppraisal({
    id: "explore",
    action: { type: "Explore", parameters: { animation: "walk" } },
    considerations: [
      { consideration: proximity("curiosity", 80), weight: 2 },
      { consideration: noise },
    ],
    scoringFunction: (s) => (s[0] + s[1]) / 2,
    weight: 0.8,
  });

  // ── Idle ─────────────────────────────────────────────────────────
  // Fallback. Scores just above zero so the Reasoner never returns null.
  reasoner.addAppraisal({
    id: "idle",
    action: { type: "Idle", parameters: { animation: "stand" } },
    considerations: [{ consideration: noise }],
    scoringFunction: (s) => s[0],
    weight: 0.3,
  });

  return reasoner;
}

// ─── Simulation ─────────────────────────────────────────────────────────────

function simulateAction(ctx: RpgContext, action: { type: string; parameters?: Record<string, any> } | null): void {
  if (!action) return;

  switch (action.type) {
    case "Eat": {
      const target = nearestOfType(ctx.position, ctx.worldObjects, "food");
      if (target) ctx.position = target.position;
      ctx.hunger = Math.max(0, ctx.hunger - 45);
      ctx.energy = Math.max(0, ctx.energy - 5);
      ctx.thirst = Math.min(100, ctx.thirst + 2);
      break;
    }
    case "Drink": {
      const target = nearestOfType(ctx.position, ctx.worldObjects, "water");
      if (target) ctx.position = target.position;
      ctx.thirst = Math.max(0, ctx.thirst - 40);
      ctx.energy = Math.max(0, ctx.energy - 5);
      break;
    }
    case "Rest": {
      const target = nearestOfType(ctx.position, ctx.worldObjects, "rest");
      if (target) ctx.position = target.position;
      ctx.energy = Math.min(100, ctx.energy + 40);
      ctx.hunger = Math.min(100, ctx.hunger + 4);
      ctx.thirst = Math.min(100, ctx.thirst + 4);
      break;
    }
    case "Explore": {
      const target = nearestOfType(ctx.position, ctx.worldObjects, "curiosity");
      if (target) {
        const dx = target.position.x - ctx.position.x;
        const dy = target.position.y - ctx.position.y;
        ctx.position.x += dx * 0.4;
        ctx.position.y += dy * 0.4;
      }
      ctx.energy = Math.max(0, ctx.energy - 8);
      ctx.hunger = Math.min(100, ctx.hunger + 2);
      ctx.thirst = Math.min(100, ctx.thirst + 2);
      break;
    }
    default: {
      ctx.energy = Math.min(100, ctx.energy + 6);
      ctx.hunger = Math.min(100, ctx.hunger + 3);
      ctx.thirst = Math.min(100, ctx.thirst + 3);
      break;
    }
  }

  // Passive drain each tick
  ctx.hunger = Math.min(100, ctx.hunger + 6);
  ctx.thirst = Math.min(100, ctx.thirst + 5);
  ctx.energy = Math.max(0, ctx.energy - 4);
}

function reportTick(
  tick: number,
  ctx: RpgContext,
  action: { type: string; parameters?: Record<string, any> } | null
): void {
  const pos = `(${ctx.position.x.toFixed(0)}, ${ctx.position.y.toFixed(0)})`;
  const needs =
    `H:${ctx.hunger.toString().padStart(3)} T:${ctx.thirst.toString().padStart(3)} E:${ctx.energy.toString().padStart(3)}`;
  const anim = action?.parameters?.animation ? ` [${action.parameters.animation}]` : "";
  console.log(`[${tick.toString().padStart(2)}] ${needs}  @ ${pos.padEnd(10)} → ${action?.type ?? "NONE"}${anim}`);
}

// ─── Main ───────────────────────────────────────────────────────────────────

const reasoner = createRpgReasoner();
// reasoner.enableLogging(true);  // Uncomment to see per-appraisal scores

const npc: RpgContext = {
  hunger: 10,
  thirst: 15,
  energy: 95,
  position: { x: -15, y: 10 },
  worldObjects: WORLD,
};

const TICKS = 35;
const header = "Needs                    Position     Action";
console.log("\n" + header);
console.log("─".repeat(header.length));

for (let tick = 0; tick < TICKS; tick++) {
  // The Reasoner auto-locks for 0.3s when the same action repeats.
  // In a real game this prevents oscillation. In a sync simulation
  // we unlock each tick so it re-evaluates fresh.
  reasoner.unlockDecision();

  const action = reasoner.getBestAction(npc);
  reportTick(tick, npc, action);
  simulateAction(npc, action);
}

console.log("\n── Bonus: Dynamic appraisal injection ──\n");
console.log("A bear appears! A one-time 'Flee' appraisal is passed to getBestAction().\n");

const panic: IAppraisal<RpgContext> = {
  id: "panic",
  action: { type: "Flee", parameters: { animation: "run" } },
  considerations: [{ consideration: { evaluate: () => 1 } }],
  scoringFunction: (s) => s[0],
  weight: 5,
};

reasoner.unlockDecision();
const panicAction = reasoner.getBestAction(npc, [panic]);
reportTick(0, npc, panicAction);
console.log("→ Weight 5 overrides all other appraisals — NPC flees regardless of needs.");
