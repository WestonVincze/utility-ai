/** Prints the villager simulation. Run with: npm run example */
import { runSimulation } from "./sim.ts";

let previous = "";
for (const t of runSimulation()) {
  const doing = `${t.action}${t.target ? ` → ${t.target}` : ""}`;
  const needs = `hunger ${String(t.hunger).padStart(3)}  thirst ${String(t.thirst).padStart(3)}  fatigue ${String(t.fatigue).padStart(3)}`;
  const line = `${doing.padEnd(26)}${t.wolf ? " 🐺" : ""}`;
  // Only print when the decision changes, plus the needs at that moment.
  if (line !== previous) console.log(`[${String(t.tick).padStart(3)}] ${needs}   ${line}`);
  previous = line;
}
