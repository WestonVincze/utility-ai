import { IAppraisal, IConsideration, curves } from "../../src/index.ts";

export interface Enemy {
  name: string;
  kind: "grunt" | "archer" | "brute";
  x: number;
  y: number;
  hp: number; // 0–100
}

export interface Battle {
  hero: { x: number; y: number };
  enemies: Enemy[];
}

const RANGE = 400;
const THREAT = { grunt: 0.4, archer: 1, brute: 0.7 };

// The second argument's `target` is the candidate being scored.
export const proximity: IConsideration<Battle, Enemy> = {
  name: "close",
  evaluate: ({ hero }, { target }) => 1 - Math.hypot(target.x - hero.x, target.y - hero.y) / RANGE,
  curve: curves.power(0.7),
};

export const weakness: IConsideration<Battle, Enemy> = {
  name: "weak",
  evaluate: (_, { target }) => 1 - target.hp / 100,
  curve: curves.linear(0.7, 0.3), // a healthy enemy is still a valid target
};

export const threat: IConsideration<Battle, Enemy> = {
  name: "threat",
  evaluate: (_, { target }) => THREAT[target.kind],
};

export const attack: IAppraisal<Battle, { type: "Attack" }, Enemy> = {
  id: "attack",
  action: { type: "Attack" },
  targets: (battle) => battle.enemies.filter((e) => e.hp > 0), // scored once per enemy
  considerations: [proximity, weakness, threat],
};

// reasoner.decide(battle)
//   → { appraisalId: "attack", target: { name: "Archer 1", ... }, score: 0.71, ... }
