# UtilitAI — Utility AI Library for TypeScript

UtilitAI is a lightweight, typed utility AI system for game development. It helps NPCs/agents make decisions by scoring all possible actions against the current game state and selecting the highest-value one.

## Core Concept

Each possible **Action** is wrapped in an **Appraisal** that contains one or more **Considerations**. Each consideration evaluates one aspect of the game state (e.g., hunger level, distance to enemy, ammo count) and returns a normalized score (0–1). The Reasoner collects all appraisals, combines their consideration scores via a **scoring function** (default: average), applies optional **weights**, and returns the action with the highest total score.

```
                    ┌─────────────────┐
                    │    Reasoner     │
                    │(decision engine)│
                    └────────┬────────┘
                             │ holds many
               ┌─────────────┼─────────────┐
               ▼             ▼             ▼
         ┌──────────┐  ┌──────────┐  ┌──────────┐
         │Appraisal │  │Appraisal │  │Appraisal │
         │  (Eat)   │  │  (Rest)  │  │ (Attack) │
         └────┬─────┘  └────┬─────┘  └────┬─────┘
              │             │             │
        ┌─────┴─────┐  ┌────┴───┐   ┌────┴──────┐
        │Consider. 1│  │Cons. 1 │   │Cons. 1    │
        │ (hunger)  │  │(energy)│   │(distance)  │
        └───────────┘  └────────┘   │Cons. 2    │
                                    │ (health)  │
                                    └───────────┘
```

## Key Types (src/main.ts)

| Type | Purpose |
|---|---|
| `Action` | `{ type: string; params?: Record<string, any> }` — a named decision with optional parameters |
| `IContext` | `Record<string, any>` — game state passed to all evaluations |
| `ScoringFunction` | `(scores: number[]) => number` — combines multiple consideration scores |
| `CurveFunction` | `(score: number) => number` — transforms a raw score (e.g., quadratic, logistic) |
| `IConsideration<TContext, TParams>` | Evaluates one aspect of context; returns a number; has optional `curveFunction` and `weight` |
| `IAppraisal<TContext>` | Groups an `Action` with an array of `{ consideration, params }` pairs; has optional `weight` and `scoringFunction` |

## Reasoner (src/main.ts:31)

The `Reasoner<TContext>` class is the decision engine.

### Constructor
```ts
new Reasoner<TContext>(appraisals?, defaultScoringFunction?)
```

### Key Methods
- **`addAppraisal(appraisal)`** — register a static appraisal
- **`removeAppraisalById(id)`** — remove by string ID
- **`removeAppraisalsByActionType(actionType)`** — remove all appraisals for a given action type
- **`getBestAction(context, dynamicAppraisals?)`** — evaluate all appraisals and return the winning action (or `null` if none). Dynamic appraisals are merged with static ones each evaluation.
- **`enableLogging(enable)`** — toggle debug logging
- **`addOnEndHook(hook)` / `clearOnHooks()`** — callbacks after each evaluation

### Decision Lock
If the same action is selected twice in a row, the reasoner locks itself for 0.3 seconds (returns the locked action without re-evaluating). This prevents oscillation ("flip-flopping") between two similarly-scored actions.

### Scoring Flow
```
For each appraisal:
  For each consideration:
    score = consideration.evaluate(context, params)
    score *= consideration.weight
  total = appraisal.scoringFunction(all_scores) ?? defaultScoringFunction(all_scores)
  total *= appraisal.weight
Pick action with highest total
```

### Tie-breaking
If multiple appraisals produce the same score, the reasoner picks randomly from the tied actions.

## Usage Example (from src/reasoner.test.ts)

```ts
interface ExampleContext extends IContext {
  hunger: number;
  energy: number;
}

const hungerConsideration: IConsideration<ExampleContext> = {
  evaluate: (ctx) => ctx.hunger / 100,
};

const reasoner = new Reasoner<ExampleContext>();
reasoner.addAppraisal({
  id: "hunger",
  action: { type: "Eat" },
  considerations: [{ consideration: hungerConsideration }],
  weight: 1,
  scoringFunction: (scores) => scores.reduce((a, b) => a + b, 0) / scores.length,
});
```

## Files

| File | Purpose |
|---|---|
| `src/main.ts` | Core types and `Reasoner` class |
| `src/utils.ts` | `getRandomAction` helper |
| `src/reasoner.test.ts` | Vitest tests |
| `docs/arcitecture.md` | Early design notes (incomplete) |
| `docs/notes.md` | Research notes on utility theory for game AI |
| `deprecated/` | Previous iteration — ignore |

## Build & Test

```bash
npm run dev     # Vite dev server
npm run build   # tsc type-check
npm test        # vitest
```
