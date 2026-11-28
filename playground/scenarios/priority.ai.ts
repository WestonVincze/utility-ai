import { IAppraisal, curves } from "../../src/index.ts";

export interface Tavern {
  hunger: number;       // 0–1
  boredom: number;      // 0–1
  friendNearby: number; // 0–1, how close a friend is
  fire: boolean;
  closed: boolean;      // at closing time the everyday options are off
}

export const appraisals: IAppraisal<Tavern>[] = [
  // Tier 10: emergencies. Whenever one scores above 0, lower tiers aren't even scored.
  {
    id: "flee", action: { type: "Flee" }, priority: 10,
    considerations: [{ name: "fire", evaluate: (t) => (t.fire ? 1 : 0) }],
  },

  // Tier 0: everyday options that compete on score.
  {
    id: "eat", action: { type: "Eat" },
    considerations: [
      { name: "open", evaluate: (t) => (t.closed ? 0 : 1) },
      { name: "hunger", evaluate: (t) => t.hunger, curve: curves.logistic(8, 0.5) },
    ],
  },
  {
    id: "chat", action: { type: "Chat" },
    considerations: [
      { name: "open", evaluate: (t) => (t.closed ? 0 : 1) },
      { name: "friend", evaluate: (t) => t.friendNearby },
    ],
  },
  {
    id: "play", action: { type: "Play cards" },
    considerations: [
      { name: "open", evaluate: (t) => (t.closed ? 0 : 1) },
      { name: "bored", evaluate: (t) => t.boredom },
    ],
  },

  // Tier -1: the fallback. Only reached when nothing above scores.
  { id: "sleep", action: { type: "Go home" }, priority: -1, considerations: [] },
];
