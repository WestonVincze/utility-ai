import { AppraisalDefinition, IConsideration, Registry } from "../../src/index.ts";

export type Topic = "billing" | "technical" | "account";

export interface Agent {
  name: string;
  online: boolean;
  /** Open tickets (capacity is 5). */
  load: number;
  skills: Record<Topic, number>; // 0–1
}

export interface Desk {
  ticket: { topic: Topic; urgency: number; vip: boolean };
  agents: Agent[];
}

// Considerations are written once, in code.
const online: IConsideration<Desk, Agent> = {
  name: "online",
  evaluate: (_, { target }) => (target.online ? 1 : 0),
};
const skill: IConsideration<Desk, Agent> = {
  name: "skill",
  evaluate: ({ ticket }, { target }) => target.skills[ticket.topic],
};
const capacity: IConsideration<Desk, Agent, { max: number }> = {
  name: "capacity",
  evaluate: (_, { target, params }) => 1 - target.load / (params?.max ?? 5),
};
const urgency: IConsideration<Desk> = {
  name: "urgency",
  evaluate: ({ ticket }) => ticket.urgency,
};
const vip: IConsideration<Desk> = {
  name: "vip",
  evaluate: ({ ticket }) => (ticket.vip ? 1 : 0),
};

// ...and registered by name, so behaviour can live in JSON.
export const registry: Registry<Desk> = {
  considerations: { online, skill, capacity, urgency, vip },
  targets: { agents: (desk) => desk.agents },
};

export const defaultDefinitions: AppraisalDefinition[] = [
  {
    id: "assign",
    action: { type: "Assign" },
    targets: "agents",
    considerations: [
      { use: "online" },
      { use: "skill", curve: { type: "power", exponent: 2 } },
      { use: "capacity", params: { max: 5 }, weight: 0.7 },
    ],
  },
  {
    id: "escalate",
    action: { type: "Escalate to a lead" },
    priority: 10,
    considerations: [
      { use: "vip" },
      { use: "urgency", curve: { type: "step", threshold: 0.8 } },
    ],
  },
  {
    id: "queue",
    action: { type: "Leave in queue" },
    priority: -1,
    considerations: [],
  },
];
