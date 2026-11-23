# UtilitAI

A small, typed utility AI library for TypeScript. Agents score every possible action against the current state and pick the one with the highest **utility**. It has no runtime dependencies and works in browsers, Node and game engines.

```bash
npm install utilitai
```

## Quick start

```ts
import { Reasoner, curves, scoring } from "utilitai";

interface Npc { hunger: number; energy: number; distanceToFood: number }

const reasoner = new Reasoner<Npc>([
  {
    id: "eat",
    action: { type: "Eat" },
    considerations: [
      { consideration: { name: "hunger", evaluate: (npc) => npc.hunger / 100, curveFunction: curves.quadratic } },
      { consideration: { name: "food nearby", evaluate: (npc) => 1 - npc.distanceToFood / 50 } },
    ],
    scoringFunction: scoring.product, // either consideration at 0 vetoes eating
  },
  {
    id: "rest",
    action: { type: "Rest" },
    considerations: [{ consideration: { evaluate: (npc) => 1 - npc.energy / 100 } }],
  },
  // No considerations: a constant fallback score of 1 × weight
  { id: "idle", action: { type: "Idle" }, considerations: [], weight: 0.1 },
]);

const action = reasoner.getBestAction({ hunger: 80, energy: 60, distanceToFood: 10 });
// → { type: "Eat" }
```

## Concepts

| Term | What it is |
|---|---|
| **Action** | `{ type, parameters? }`: what the agent decided. The library never runs it. |
| **Consideration** | Scores one aspect of the context, normally from 0 to 1. It can have a `curveFunction`, a `weight` and a `name`. |
| **Appraisal** | An action plus the considerations that score it, a `scoringFunction` that combines them, and a `weight`. |
| **Reasoner** | Scores every appraisal and returns the action with the highest score. |
| **Context** | Whatever state you pass in. Any object type works. |

How a score is calculated:

```
for each appraisal:
  for each consideration:
    score = curveFunction(evaluate(context, params)) × weight
  combined = scoringFunction(scores)     // 1 if there are no considerations
  total    = combined × appraisal.weight
pick the highest total (ties broken randomly; NaN never wins)
```

A consideration's weight can be overridden for a single appraisal with `{ consideration, weight }`. To pass typed `params`, use `consider(consideration, params, weight?)`.

## Curves

`curves.*` returns functions that clamp their input to 0–1 and return a value from 0 to 1:

| Curve | Shape |
|---|---|
| `linear(slope?, intercept?)` | Straight line |
| `power(exponent)`, `quadratic` | Stays low, then rises sharply (urgency) |
| `logistic(steepness?, midpoint?)` | S-curve |
| `step(threshold?)` | 0 below the threshold, 1 at or above it |
| `inverse(curve?)` | `1 − curve(x)` |
| `clamp(value, min?, max?)` | Helper for your own curves |

## Scoring functions

`scoring.*` functions combine consideration scores. The default is `average`.

| Function | Behaviour |
|---|---|
| `average` | Mean. A low score pulls the result down but can't veto. |
| `product` | Any 0 vetoes. Appraisals with more considerations score lower. |
| `compensatedProduct` | Like `product`, but corrects for the number of considerations. |
| `min` / `max` / `sum` | Weakest link / strongest reason / total |

## Reasoner API

```ts
new Reasoner<TContext, TAction extends Action = Action>(appraisals?, {
  defaultScoringFunction?: ScoringFunction, // default: scoring.average
  defaultWeight?: number,                   // default: 1
  autoLockDuration?: number,                // seconds to keep each new decision; default: 0 (off)
  random?: () => number,                    // tie-breaking; default: Math.random
  now?: () => number,                       // milliseconds, for locks; default: Date.now
})
```

| Method | |
|---|---|
| `getBestAction(context, dynamicAppraisals?)` | The winning action, or `null`. `dynamicAppraisals` apply to this call only. |
| `evaluate(context, dynamicAppraisals?)` | Full score breakdown for every appraisal, for debugging and visualisers. Does not touch the lock. |
| `addAppraisal` / `removeAppraisalById` / `removeAppraisalsByActionType` / `getAppraisals` | Manage the static appraisals. |
| `lockDecision(seconds)` / `unlockDecision()` / `isLocked()` | While locked, `getBestAction` returns the previous action without re-evaluating. |
| `addOnEndHook((action, context) => …)` | Runs after each evaluated decision. Returns a function that removes the hook. |
| `enableLogging(enable?)` | Logs each evaluation to the console. When logging is off, no log output is built. |

Use `autoLockDuration` to stop an agent switching back and forth between actions with similar scores. For paused, fixed-step or turn-based games, pass your own clock as `now`.

## Examples

```bash
npm run example:rpg          # console simulation of an NPC managing hunger, thirst and energy
npm run example:interactive  # browser visualiser showing each score breakdown
```

Used in [Baby Simulator](https://github.com/WestonVincze/baby-simulator) ([live demo](https://baby-simulator.vercel.app/)).

## Further reading

- [An Introduction to Utility Theory](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf) (Game AI Pro)
- [Improving AI Decision Modeling Through Utility Theory](https://www.gdcvault.com/play/1012410/Improving-AI-Decision-Modeling-Through) (GDC)
- [Building a Better Centaur: AI at Massive Scale](https://www.gdcvault.com/play/1021848/Building-a-Better-Centaur-AI) (GDC)
- [docs/notes.md](docs/notes.md): research notes

## Development

```bash
npm test            # vitest (watch mode)
npm run typecheck
npm run build       # emits ESM + type declarations to dist/
```

## License

MIT
