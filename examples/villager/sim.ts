/**
 * Villager simulation: a deterministic, turn-based example of UtilitAI.
 *
 * A villager walks around a small world, keeping hunger, thirst and fatigue
 * under control, exploring when content, and fleeing when a wolf shows up.
 *
 * Shows:
 *   - targets      Eat/Drink/Sleep/Explore pick the best place, not just the action
 *   - priority     Flee (tier 10) overrides everything; Idle (tier -1) is the fallback
 *   - inertia      the villager finishes walking somewhere instead of dithering
 *   - history      exploring prefers places it hasn't seen recently
 *   - cooldown     after exploring it doesn't immediately set off again
 *   - endCurrent() each action tells the Reasoner when it is done
 */
import { Reasoner, IAppraisal, IConsideration, curves } from "../../src/index.ts";

// ─── World ──────────────────────────────────────────────────────────────────

export interface Point { x: number; y: number }

export interface Place {
  name: string;
  kind: "food" | "water" | "bed" | "sight";
  position: Point;
  /** Food portions left (food only). */
  stock?: number;
}

export interface World {
  tick: number;
  places: Place[];
  /** Where the wolf is, if it's around. */
  wolf: Point | null;
  villager: { position: Point; hunger: number; thirst: number; fatigue: number };
}

export type ActionType = "Eat" | "Drink" | "Sleep" | "Explore" | "Flee" | "Idle";

const SPEED = 5;
export const WOLF_RANGE = 40;
const MAX_STOCK = 3;

export function createWorld(): World {
  return {
    tick: 0,
    places: [
      { name: "Berry Bush", kind: "food", position: { x: 10, y: 35 }, stock: MAX_STOCK },
      { name: "Apple Tree", kind: "food", position: { x: 60, y: 5 }, stock: MAX_STOCK },
      { name: "Stream", kind: "water", position: { x: -5, y: 50 } },
      { name: "Well", kind: "water", position: { x: 35, y: -15 } },
      { name: "Camp", kind: "bed", position: { x: 0, y: 0 } },
      { name: "Shiny Rock", kind: "sight", position: { x: -35, y: 25 } },
      { name: "Old Ruin", kind: "sight", position: { x: 45, y: 45 } },
      { name: "Wildflowers", kind: "sight", position: { x: -20, y: -35 } },
    ],
    wolf: null,
    villager: { position: { x: 0, y: 0 }, hunger: 30, thirst: 20, fatigue: 10 },
  };
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const placesOfKind = (world: World, kind: Place["kind"]) => world.places.filter((p) => p.kind === kind);

// ─── Considerations ─────────────────────────────────────────────────────────

/** How pressing a need is. The S-curve ignores small needs and makes big ones urgent. */
const need = (key: "hunger" | "thirst" | "fatigue"): IConsideration<World> => ({
  name: key,
  evaluate: (world) => world.villager[key] / 100,
  curve: curves.logistic(10, 0.4),
});

/** Closer is better, but distance only halves the score at most: it never vetoes a real need. */
const nearby: IConsideration<World, Place> = {
  name: "nearby",
  evaluate: (world, { target }) => Math.min(1, distance(world.villager.position, target.position) / 100),
  curve: curves.linear(-0.5, 1),
};

const hasFood: IConsideration<World, Place> = {
  name: "has food",
  evaluate: (_, { target }) => ((target.stock ?? 0) > 0 ? 1 : 0),
};

/** Only explore when every need is comfortably low. */
const content: IConsideration<World> = {
  name: "content",
  evaluate: ({ villager: v }) => 1 - Math.max(v.hunger, v.thirst, v.fatigue) / 100,
  curve: curves.power(2),
};

/**
 * Prefer sights not visited recently, using the Reasoner's history.
 * The sight it's currently heading to counts as new, or it would never arrive.
 */
const novelty: IConsideration<World, Place> = {
  name: "novelty",
  evaluate: (_, { history, target }) =>
    history.isCurrent("explore", target) ? 1 : history.timeSince("explore", target) / 60,
};

/** Rules out places close to the wolf. */
const safe: IConsideration<World, Place> = {
  name: "safe",
  evaluate: (world, { target }) => (world.wolf ? distance(target.position, world.wolf) / WOLF_RANGE : 1),
  curve: curves.step(1),
};

/**
 * Whether the wolf is too close. Once fleeing, the villager keeps going until
 * it is well clear (hysteresis), so it doesn't dither at the edge of the range.
 */
const wolfNearby: IConsideration<World> = {
  name: "wolf nearby",
  evaluate: (world, { history }) => {
    if (!world.wolf) return 0;
    const range = history.isCurrent("flee") ? WOLF_RANGE + 20 : WOLF_RANGE;
    return distance(world.villager.position, world.wolf) < range ? 1 : 0;
  },
};

// ─── Appraisals ─────────────────────────────────────────────────────────────

const appraisals: IAppraisal<World, { type: ActionType }, Place>[] = [
  {
    id: "eat", action: { type: "Eat" },
    targets: (world) => placesOfKind(world, "food"),
    considerations: [need("hunger"), hasFood, nearby, safe],
  },
  {
    id: "drink", action: { type: "Drink" },
    targets: (world) => placesOfKind(world, "water"),
    considerations: [need("thirst"), nearby, safe],
  },
  {
    id: "sleep", action: { type: "Sleep" },
    targets: (world) => placesOfKind(world, "bed"),
    considerations: [need("fatigue"), nearby, safe],
  },
  {
    id: "explore", action: { type: "Explore" },
    targets: (world) => placesOfKind(world, "sight"),
    considerations: [content, novelty, safe],
    weight: 0.6,
    cooldown: 5,
  },
  { id: "flee", action: { type: "Flee" }, priority: 10, considerations: [wolfNearby] },
  { id: "idle", action: { type: "Idle" }, priority: -1, considerations: [] },
];

export type VillagerReasoner = Reasoner<World, { type: ActionType }>;

export function createVillagerReasoner(world: World, random: () => number, inertia = 0.2): VillagerReasoner {
  return new Reasoner(appraisals, { inertia, now: () => world.tick, random });
}

// ─── Simulation ─────────────────────────────────────────────────────────────

export interface TickLog {
  tick: number;
  action: ActionType;
  target?: string;
  hunger: number;
  thirst: number;
  fatigue: number;
  wolf: boolean;
}

/** Small seeded PRNG so runs are repeatable. */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runSimulation(ticks = 120, seed = 1): TickLog[] {
  const world = createWorld();
  const reasoner = createVillagerReasoner(world, seededRandom(seed));
  const log: TickLog[] = [];
  while (world.tick < ticks) {
    // A wolf prowls near the Berry Bush for a while.
    world.wolf = world.tick >= 60 && world.tick < 70 ? { x: 15, y: 30 } : null;
    log.push(step(world, reasoner));
  }
  return log;
}

/** Advance the world by one tick: decide, act, update needs. */
export function step(world: World, reasoner: VillagerReasoner): TickLog {
  const v = world.villager;
  const decision = reasoner.decide(world);
  const action = decision?.action.type ?? "Idle";
  const target = decision?.target as Place | undefined;

  if (target && distance(v.position, target.position) > 0) {
    moveToward(v.position, target.position);
  } else if (act(world, action, target)) {
    reasoner.endCurrent();
  }
  if (action === "Flee" && world.wolf) moveAway(v.position, world.wolf);

  // Needs grow every tick; walking is tiring.
  v.hunger = Math.min(100, v.hunger + 1);
  v.thirst = Math.min(100, v.thirst + 1.5);
  v.fatigue = Math.min(100, v.fatigue + (action === "Sleep" ? 0 : 0.8));

  // Food regrows slowly.
  if (world.tick % 15 === 0) for (const p of placesOfKind(world, "food")) p.stock = Math.min(MAX_STOCK, (p.stock ?? 0) + 1);

  const entry: TickLog = {
    tick: world.tick, action, target: target?.name, wolf: world.wolf !== null,
    hunger: Math.round(v.hunger), thirst: Math.round(v.thirst), fatigue: Math.round(v.fatigue),
  };
  world.tick++;
  return entry;
}

/** Perform an action at its target. Returns true when the action is finished. */
function act(world: World, action: ActionType, target: Place | undefined): boolean {
  const v = world.villager;
  switch (action) {
    case "Eat":
      if (!target?.stock) return true;
      target.stock--;
      v.hunger = Math.max(0, v.hunger - 30);
      return v.hunger < 10 || target.stock === 0;
    case "Drink":
      v.thirst = Math.max(0, v.thirst - 40);
      return v.thirst < 10;
    case "Sleep":
      v.fatigue = Math.max(0, v.fatigue - 10);
      return v.fatigue < 5;
    case "Explore":
      return true; // arrived: the sight has been seen
    default:
      return false;
  }
}

function moveToward(from: Point, to: Point): void {
  const d = distance(from, to);
  const step = Math.min(SPEED, d);
  from.x += ((to.x - from.x) / d) * step;
  from.y += ((to.y - from.y) / d) * step;
  if (step === d) Object.assign(from, to);
}

function moveAway(from: Point, threat: Point): void {
  const d = distance(from, threat) || 1;
  from.x += ((from.x - threat.x) / d) * SPEED;
  from.y += ((from.y - threat.y) / d) * SPEED;
}
