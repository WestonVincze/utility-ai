import { IAppraisal, IConsideration, curves } from "../../src/index.ts";

export interface Situation {
  health: number;        // 0–100
  ammo: number;          // 0–12
  enemyDistance: number; // metres, 0–50
  grenades: number;
}

// The traditional approach: rules checked in order. The first match wins.
export function ifElse(s: Situation): { action: string; rule: number } {
  if (s.health < 30) return { action: "Heal", rule: 0 };
  if (s.ammo === 0) return { action: "Reload", rule: 1 };
  if (s.enemyDistance < 20) return { action: "Attack", rule: 2 };
  return { action: "Take cover", rule: 3 };
}

// The utility approach: each consideration answers one question with a 0–1 score.
const hurt: IConsideration<Situation> = {
  name: "hurt",
  evaluate: (s) => 1 - s.health / 100,
  curve: curves.logistic(10, 0.6), // shrugs off scratches, panics when badly hurt
};
const enemyClose: IConsideration<Situation> = {
  name: "enemy close",
  evaluate: (s) => 1 - s.enemyDistance / 50,
};
const enemyFar: IConsideration<Situation> = {
  name: "enemy far",
  evaluate: (s) => s.enemyDistance / 50,
  curve: curves.linear(0.7, 0.3), // being near an enemy makes healing risky, never impossible
};
const loaded: IConsideration<Situation> = {
  name: "loaded",
  evaluate: (s) => s.ammo / 12,
  curve: curves.power(0.3), // even a few bullets are worth shooting
};
const lowAmmo: IConsideration<Situation> = {
  name: "low ammo",
  evaluate: (s) => 1 - s.ammo / 12,
  curve: curves.quadratic,
};

export const appraisals: IAppraisal<Situation>[] = [
  { id: "attack", action: { type: "Attack" }, considerations: [loaded, enemyClose] },
  { id: "heal", action: { type: "Heal" }, considerations: [hurt, enemyFar] },
  { id: "reload", action: { type: "Reload" }, considerations: [lowAmmo, enemyFar] },
  { id: "cover", action: { type: "Take cover" }, considerations: [enemyClose, hurt], weight: 0.8 },
];

// Adding a behaviour is one more entry. Nothing else has to change.
export const grenade: IAppraisal<Situation> = {
  id: "grenade",
  action: { type: "Throw grenade" },
  considerations: [
    { name: "has grenade", evaluate: (s) => (s.grenades > 0 ? 1 : 0) },
    { name: "mid range", evaluate: (s) => 1 - Math.abs(s.enemyDistance - 15) / 10 }, // best at 15 m
  ],
};
