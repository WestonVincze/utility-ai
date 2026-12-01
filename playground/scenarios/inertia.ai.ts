import { IAppraisal, IConsideration, Reasoner, curves } from "../../src/index.ts";

export interface Post {
  name: string;
  x: number;
  y: number;
  /** 0–1. Grows while unchecked, plus a jittery "noise" from rustling bushes. */
  suspicion: number;
}

export interface Night {
  guard: { x: number; y: number };
  posts: Post[];
}

const suspicion: IConsideration<Night, Post> = {
  name: "suspicious",
  evaluate: (_, { target }) => target.suspicion,
};

const nearby: IConsideration<Night, Post> = {
  name: "nearby",
  evaluate: ({ guard }, { target }) => Math.hypot(target.x - guard.x, target.y - guard.y) / 600,
  curve: curves.linear(-0.3, 1), // distance costs up to 30%
};

export function createGuard(settings: { inertia: number; restCooldown: number }, now: () => number) {
  const inspect: IAppraisal<Night, { type: "Inspect" | "Rest" }, Post> = {
    id: "inspect",
    action: { type: "Inspect" },
    targets: (night) => night.posts,
    considerations: [suspicion, nearby],
  };
  const rest: IAppraisal<Night, { type: "Inspect" | "Rest" }> = {
    id: "rest",
    action: { type: "Rest" },
    considerations: [],
    weight: 0.5,                     // a constant score: rest when nothing is suspicious
    cooldown: settings.restCooldown, // seconds before the guard may rest again
  };
  return new Reasoner([inspect, rest], {
    inertia: settings.inertia, // bonus for the current decision and target
    now,                       // simulation time in seconds
  });
}
