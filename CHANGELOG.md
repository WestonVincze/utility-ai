# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/). Before 1.0, minor versions (0.x.0) may contain breaking changes.

## [Unreleased]

## [0.1.0] - 2026-12-01

A rewrite into a publishable package. The API has changed throughout: see [Migrating from 0.0.x](#migrating-from-00x).

### Added

- **Targets:** `targets: (context) => Iterable<T>` scores an appraisal once per candidate (which enemy, which food, which server). Considerations read it as `input.target`, and the winner is returned as `decision.target`.
- **Priority tiers:** `priority` on appraisals. Higher tiers win outright whenever any of their candidates scores above 0 (dual utility).
- **Selection modes:** the `selection` option, with `selection.best` (the default: highest score, exact ties broken randomly) and `selection.weightedRandom({ threshold, top })`.
- **Decision history:** `reasoner.history`, which considerations also receive, with `current`, `get`, `timeSince` and `isCurrent`, per appraisal and per appraisal + target.
- **Inertia:** a score bonus for the current decision (Reasoner option or per appraisal) that stops agents flip-flopping.
- **Cooldowns:** `cooldown` blocks an appraisal for a while after it stops being current.
- **`reasoner.endCurrent()`:** marks the current action as finished.
- **Injectable clock:** the `now` option. Any unit works, including ticks or turns.
- **Data-driven definitions:** `loadAppraisals(json, registry)` builds appraisals from plain data. It reports errors with the appraisal and field name.
- **Debugging:** `reasoner.evaluate(context)` returns a full score breakdown (every consideration, the combined score, weight, inertia and cooldown) without changing the history.
- **`reasoner.onDecision(listener)`:** runs after each decision and returns a function that removes the listener.
- **Building blocks:**
  - curves: `linear`, `power`, `quadratic`, `logistic`, `step`, `inverse`;
  - scoring functions: `compensatedProduct`, `product`, `average`, `min`, `max`;
  - per-appraisal consideration overrides: `{ consideration, params, weight, curve }` or `consider()`.
- **Repeatable randomness:** the `random` option, for seeded and repeatable selection.
- **Interactive playground:** seven lessons that run the library in the browser, deployed to GitHub Pages.
- **Villager example:** a turn-based simulation, with behaviour tests across several random seeds.

### Changed

- **Packaging:**
  - Ships compiled ESM JavaScript with type declarations (`dist/`) instead of raw TypeScript source.
  - No runtime dependencies. 0.0.x mistakenly listed build tools such as esbuild and rollup as dependencies.
- **Scores stay in 0–1:** consideration results are clamped (NaN becomes 0). Consideration `weight` now means importance inside the scoring function rather than a multiplier.
- **New default scoring:** `scoring.compensatedProduct`, so appraisals with many considerations aren't penalised. A 0 still vetoes, and evaluation stops at the first veto.
- **Unique ids:** `addAppraisal` throws if the id is already registered.

### Removed

- The decision-lock mechanism, replaced by inertia, cooldowns and `endCurrent()`.
- The `IContext` constraint: any context type works.
- Console logging from inside the library. Use `evaluate()` or `onDecision()` instead.

### Migrating from 0.0.x

| 0.0.x | 0.1.0 |
|---|---|
| `reasoner.getBestAction(context)` returns an `Action` | `reasoner.decide(context)` returns a `Decision` (`{ appraisalId, action, target, score, priority }`) or `null` |
| `new Reasoner(appraisals, scoringFn)` | `new Reasoner(appraisals, { defaultScoring: scoringFn, … })` |
| `removeAppraisalById(id)` | `removeAppraisal(id)` |
| `consideration.curveFunction` | `consideration.curve` |
| `appraisal.scoringFunction` | `appraisal.scoring` (a `ScoringFunction` now receives `(scores, weights)`) |
| `evaluate(context, params)` | `evaluate(context, { target, params, history, now })` |
| `considerations: [{ consideration, params }]` | Unchanged, and a consideration can also be listed directly |
| `Action.params` | `Action.parameters` |

[Unreleased]: https://github.com/WestonVincze/utility-ai/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/WestonVincze/utility-ai/releases/tag/v0.1.0
