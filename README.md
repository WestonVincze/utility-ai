# UtilitAI

[![CI](https://github.com/WestonVincze/utility-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/WestonVincze/utility-ai/actions/workflows/ci.yml)

Typed utility AI for TypeScript. Agents score their options against the current situation and pick the one with the highest **utility**. It works for game NPCs (real-time or turn-based), simulations, and any app that has to choose between competing actions.

It has no runtime dependencies and runs in browsers, Node and game engines.

**[Try the interactive playground →](https://westonvincze.github.io/utility-ai/)**

```bash
npm install utilitai
```

## Quick start

```ts
import { Reasoner, IAppraisal, curves } from "utilitai";

interface World {
  hunger: number;                         // 0–100
  foods: { name: string; distance: number }[];
  danger: boolean;
}

const appraisals: IAppraisal<World>[] = [
  {
    id: "eat",
    action: { type: "Eat" },
    targets: (world) => world.foods,      // scored once per food; the best one wins
    considerations: [
      { name: "hunger", evaluate: (w) => w.hunger / 100, curve: curves.logistic(10, 0.4) },
      { name: "nearby", evaluate: (_, { target }) => 1 - target.distance / 100 },
    ],
  },
  {
    id: "flee",
    action: { type: "Flee" },
    priority: 10,                         // beats every lower tier whenever it scores above 0
    considerations: [{ evaluate: (w) => (w.danger ? 1 : 0) }],
  },
  { id: "idle", action: { type: "Idle" }, priority: -1, considerations: [] }, // fallback
];

const reasoner = new Reasoner(appraisals, { inertia: 0.2 });

const decision = reasoner.decide({ hunger: 70, foods: [{ name: "apple", distance: 10 }], danger: false });
// → { appraisalId: "eat", action: { type: "Eat" }, target: { name: "apple", distance: 10 }, score: 0.92, priority: 0 }
```

## How a decision is made

```
for each priority tier, highest first:
  for each appraisal in the tier, and each of its targets:
    each consideration: evaluate → curve → clamp to 0–1
    combined = scoring(scores, weights)      // 0–1; a 0 vetoes by default
    score    = combined × weight × (1 + inertia if it's the current decision)
    (0 while on cooldown)
  if anything in this tier scored above 0: pick one with `selection` and stop
nothing scored → null
```

- **Scores stay in 0–1.** Consideration results are clamped (NaN becomes 0). Consideration `weight` is *importance* inside the scoring function, never a multiplier that pushes scores above 1. Appraisal `weight` scales the whole appraisal.
- **The Reasoner keeps a history,** so use one Reasoner per agent. Appraisals and considerations can be shared between agents.
- **The library only decides.** Your code performs the action and calls `reasoner.endCurrent()` when it's done.

## Concepts

| | |
|---|---|
| **Consideration** | `evaluate(context, { target, params, history, now })` returns a number. Optional `curve`, `weight` (importance) and `name`. |
| **Appraisal** | An `action` with its `considerations`, plus optional `targets`, `scoring`, `weight`, `priority`, `cooldown` and `inertia`. |
| **Decision** | `{ appraisalId, action, target, score, priority }` |
| **History** | `reasoner.history`, which considerations also receive: `current`, `get(id, target?)`, `timeSince(id, target?)`, `isCurrent(id, target?)` |

A consideration can be used as it is, or wrapped as `{ consideration, params, weight, curve }` to change its settings for one appraisal. `consider(c, params)` does the same with type-checked params.

### Targets

`targets: (context) => Iterable<T>` scores the appraisal once per target (which enemy to attack, which food to eat). Considerations read the candidate as `input.target`. An empty list means the appraisal can't be chosen.

### Priority and selection

Appraisals with a higher `priority` always win while any of them scores above 0. Use it for emergencies and fallbacks; this is the "dual utility" approach. Within the winning tier, the `selection` option picks the winner:

- `selection.best` (default): the highest score, with exact ties broken randomly.
- `selection.weightedRandom({ threshold?, top? })`: a random pick, weighted by score, for more varied behaviour. `threshold: 0.8` keeps only options within 80% of the best.

### Inertia, cooldowns and history

- **`inertia`** (Reasoner option or per appraisal) gives a score bonus to the current decision, so agents don't flip between close options. It doesn't apply across priority tiers.
- **`cooldown`** blocks an appraisal for that long after it stops being current.
- **Considerations can read `history`** for novelty, boredom or hysteresis. See [examples/villager/sim.ts](examples/villager/sim.ts).

All times use the units of the `now` option. The default is `Date.now` (milliseconds). For turn-based games and simulations, pass a tick or turn counter, e.g. `now: () => world.turn`.

## Curves

`curves.*`: each one clamps its input to 0–1 and returns a value from 0 to 1.

| Curve | Shape |
|---|---|
| `linear(slope?, intercept?)` | Straight line |
| `power(exponent)`, `quadratic` | Stays low, then rises sharply (urgency) |
| `logistic(steepness?, midpoint?)` | S-curve: small values ignored, large ones urgent |
| `step(threshold?)` | 0 below the threshold, 1 at or above it |
| `inverse(curve?)` | `1 − curve(x)` |

## Scoring

`scoring.*` combines consideration scores into one 0–1 score, using weights as importance.

| Function | Behaviour |
|---|---|
| `compensatedProduct` (default) | Any 0 vetoes; appraisals with many considerations aren't penalised for having more |
| `product` | `∏ score^weight`; any 0 vetoes |
| `average` | Weighted mean; can't veto |
| `min` / `max` | Weakest link / strongest reason |

With a vetoing scoring function, evaluation stops at the first consideration that scores 0. Put cheap, often-zero considerations first.

## Data-driven behaviour

Register considerations, target providers and any custom curves or scoring functions in code, then define appraisals as JSON so they can be tuned without rebuilding:

```ts
import { loadAppraisals, Reasoner } from "utilitai";

const appraisals = loadAppraisals<World>(JSON.parse(json), {
  considerations: { hunger, proximity },
  targets: { foods: (w) => w.foods },
});
const reasoner = new Reasoner(appraisals);
```

```json
[{
  "id": "eat",
  "action": { "type": "Eat" },
  "targets": "foods",
  "inertia": 0.1,
  "considerations": [
    { "use": "hunger", "curve": { "type": "logistic", "steepness": 10, "midpoint": 0.4 } },
    { "use": "proximity", "params": { "maxDistance": 100 }, "weight": 0.5 }
  ]
}]
```

Curves can be given as a name (`"quadratic"`, `"inverse"` or one you registered) or as an object `{ "type": "linear" | "power" | "logistic" | "step", …, "invert": true }`. Unknown names and invalid numbers throw an error that names the appraisal and field.

## Reasoner API

```ts
new Reasoner<TContext, TAction extends Action = Action>(appraisals?, {
  defaultScoring?: ScoringFunction,  // default: scoring.compensatedProduct
  selection?: SelectionFunction,     // default: selection.best
  inertia?: number,                  // default: 0
  now?: () => number,                // default: Date.now
  random?: () => number,             // default: Math.random
})
```

| Method | |
|---|---|
| `decide(context, extraAppraisals?)` | Picks a `Decision` and records it, or returns `null`. `extraAppraisals` apply to this call only. |
| `evaluate(context, extraAppraisals?)` | A score breakdown for every appraisal/target pair, for debugging. Doesn't change the history. |
| `endCurrent()` | Marks the current decision as finished; its cooldown starts. |
| `history` | Read-only decision history. |
| `reset()` | Clears the history. |
| `onDecision((decision, previous) => …)` | Runs after each decision. Returns a function that removes the listener. |
| `addAppraisal` / `removeAppraisal(id)` / `removeAppraisalsByActionType` / `getAppraisals` | Manage appraisals. Ids must be unique. |

To debug, `console.table(reasoner.evaluate(context))` shows every candidate's score, the combined score, the inertia bonus and whether it's on cooldown.

## Interactive playground

```bash
npm run playground        # dev server
npm run playground:build  # static site in playground-dist/
```

Seven short lessons that run the real library in the browser: why utility beats if/else, response curves, targets, priority tiers and selection, inertia and cooldowns, a data-driven ticket router (behaviour edited live as JSON), and the villager below. Each lesson shows the actual source that powers it. The playground lives in [playground/](playground), isn't part of the published package, and is deployed to [GitHub Pages](https://westonvincze.github.io/utility-ai/) on every push to `main`.

## Example

```bash
npm run example
```

[examples/villager](examples/villager) is a turn-based villager that balances hunger, thirst and fatigue, explores when content and flees a wolf. It uses targets, priority tiers, inertia, a cooldown and history-based novelty. [sim.test.ts](examples/villager/sim.test.ts) checks that it behaves sensibly across several random seeds.

## Further reading

- [An Introduction to Utility Theory](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf) (Game AI Pro)
- [Improving AI Decision Modeling Through Utility Theory](https://www.gdcvault.com/play/1012410/Improving-AI-Decision-Modeling-Through) (GDC)
- [Building a Better Centaur: AI at Massive Scale](https://www.gdcvault.com/play/1021848/Building-a-Better-Centaur-AI) (GDC)
- [docs/notes.md](docs/notes.md): research notes

## Development

```bash
npm test            # vitest (watch mode)
npm run typecheck
npm run build       # ESM + type declarations in dist/
```

### Releasing

1. Move the `Unreleased` notes in [CHANGELOG.md](CHANGELOG.md) under a new version heading and set the same `version` in `package.json`.
2. Commit, then tag and push: `git tag v0.1.0 && git push origin v0.1.0`.
3. The [Release workflow](.github/workflows/release.yml) checks that the tag, `package.json` and changelog agree, runs the type-check, tests and build, publishes to npm with provenance, and creates a GitHub release from the changelog section.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT
