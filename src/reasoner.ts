import { average } from "./scoring.js";
import type {
  Action,
  AppraisalResult,
  IAppraisal,
  ScoringFunction,
} from "./types.js";

export interface ReasonerOptions {
  /** Used by appraisals without a `scoringFunction`. Defaults to `average`. */
  defaultScoringFunction?: ScoringFunction;
  /** Used by appraisals without a `weight`. Defaults to 1. */
  defaultWeight?: number;
  /**
   * After each new decision, keep returning it for this many seconds before
   * re-evaluating. Prevents flip-flopping between close scores. Defaults to 0 (off).
   */
  autoLockDuration?: number;
  /** Random source in [0, 1) used to break ties. Defaults to `Math.random`. */
  random?: () => number;
  /**
   * Current time in milliseconds, used by decision locks. Defaults to `Date.now`.
   * Pass your game clock for paused, fixed-step or turn-based games.
   */
  now?: () => number;
}

export type DecisionHook<TContext, TAction extends Action = Action> = (
  action: TAction,
  context: TContext,
) => void;

// The library targets plain ES2020 (no DOM or Node types), so declare the one global it uses.
declare const console: { log(...data: unknown[]): void };

const NO_APPRAISALS: readonly never[] = [];

/**
 * Scores every appraisal against a context and picks the highest-scoring action.
 */
export class Reasoner<TContext, TAction extends Action = Action> {
  private appraisals: IAppraisal<TContext, TAction>[];
  private lastAction: TAction | null = null;
  private lockedUntil = -Infinity;
  private logEnabled = false;
  private onEndHooks: DecisionHook<TContext, TAction>[] = [];

  private readonly defaultScoringFunction: ScoringFunction;
  private readonly defaultWeight: number;
  private readonly autoLockDuration: number;
  private readonly random: () => number;
  private readonly now: () => number;

  /**
   * @param appraisals initial appraisals, checked on every evaluation (the array is copied)
   * @param options defaults, decision locking and injectable random/time sources
   */
  constructor(appraisals: readonly IAppraisal<TContext, TAction>[] = [], options: ReasonerOptions = {}) {
    this.appraisals = [...appraisals];
    this.defaultScoringFunction = options.defaultScoringFunction ?? average;
    this.defaultWeight = options.defaultWeight ?? 1;
    this.autoLockDuration = options.autoLockDuration ?? 0;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
  }

  /** Log every evaluation to the console. */
  enableLogging(enable = true): void {
    this.logEnabled = enable;
  }

  /**
   * Run `hook` whenever an evaluation selects an action (not while locked).
   * @returns a function that removes the hook
   */
  addOnEndHook(hook: DecisionHook<TContext, TAction>): () => void {
    this.onEndHooks.push(hook);
    return () => {
      this.onEndHooks = this.onEndHooks.filter((h) => h !== hook);
    };
  }

  /** Remove all hooks. */
  clearOnEndHooks(): void {
    this.onEndHooks = [];
  }

  /** The static appraisals currently registered. */
  getAppraisals(): readonly IAppraisal<TContext, TAction>[] {
    return this.appraisals;
  }

  /** Add a static appraisal. */
  addAppraisal(appraisal: IAppraisal<TContext, TAction>): void {
    this.appraisals.push(appraisal);
  }

  /** Remove the appraisal with this id. */
  removeAppraisalById(id: string): void {
    this.appraisals = this.appraisals.filter((appraisal) => appraisal.id !== id);
  }

  /** Remove all appraisals whose action has this type. */
  removeAppraisalsByActionType(actionType: string): void {
    this.appraisals = this.appraisals.filter((appraisal) => appraisal.action.type !== actionType);
  }

  /**
   * Lock decisions for `duration` seconds. While locked, `getBestAction`
   * returns the last action without re-evaluating.
   */
  lockDecision(duration: number): void {
    this.lockedUntil = this.now() + duration * 1000;
  }

  /** Unlock immediately so the next `getBestAction` call re-evaluates. */
  unlockDecision(): void {
    this.lockedUntil = -Infinity;
  }

  /** Whether a decision lock is active. */
  isLocked(): boolean {
    return this.now() < this.lockedUntil;
  }

  /**
   * Score all appraisals and return the winning action, or `null` when no
   * appraisal produces a finite score. Ties are broken randomly.
   *
   * @param context passed to every consideration
   * @param dynamicAppraisals extra appraisals checked for this call only
   */
  getBestAction(
    context: TContext,
    dynamicAppraisals: readonly IAppraisal<TContext, TAction>[] = NO_APPRAISALS,
  ): TAction | null {
    if (this.isLocked()) return this.lastAction;

    let bestScore = -Infinity;
    let tied: IAppraisal<TContext, TAction>[] = [];
    const staticCount = this.appraisals.length;
    const total = staticCount + dynamicAppraisals.length;

    for (let i = 0; i < total; i++) {
      const appraisal = i < staticCount ? this.appraisals[i] : dynamicAppraisals[i - staticCount];
      const trace = this.logEnabled ? emptyResult(appraisal) : undefined;
      const score = this.scoreAppraisal(appraisal, context, trace);
      if (trace) this.logResult(trace);

      // NaN and -Infinity never win.
      if (score > bestScore) {
        bestScore = score;
        tied = [appraisal];
      } else if (score === bestScore && tied.length > 0) {
        tied.push(appraisal);
      }
    }

    if (tied.length === 0) {
      this.lastAction = null;
      this.log("No action selected");
      return null;
    }

    const winner = tied.length === 1 ? tied[0] : tied[Math.floor(this.random() * tied.length)];
    if (tied.length > 1) this.log(`Tie between ${tied.length} appraisals, picked "${winner.id}"`);
    this.log(`Selected "${winner.id}" (${winner.action.type}) with score ${bestScore}`);

    this.lastAction = winner.action;
    if (this.autoLockDuration > 0) this.lockDecision(this.autoLockDuration);
    for (const hook of this.onEndHooks) hook(winner.action, context);

    return winner.action;
  }

  /**
   * Score every appraisal and return the full breakdown, in registration order
   * (static, then dynamic). Ignores and does not change the decision lock.
   */
  evaluate(
    context: TContext,
    dynamicAppraisals: readonly IAppraisal<TContext, TAction>[] = NO_APPRAISALS,
  ): AppraisalResult<TAction>[] {
    const results: AppraisalResult<TAction>[] = [];
    for (const list of [this.appraisals, dynamicAppraisals]) {
      for (const appraisal of list) {
        const result = emptyResult(appraisal);
        this.scoreAppraisal(appraisal, context, result);
        results.push(result);
      }
    }
    return results;
  }

  private scoreAppraisal(
    appraisal: IAppraisal<TContext, TAction>,
    context: TContext,
    trace?: AppraisalResult<TAction>,
  ): number {
    const entries = appraisal.considerations;
    const weight = appraisal.weight ?? this.defaultWeight;
    let combined = 1;

    if (entries.length > 0) {
      const scores = new Array<number>(entries.length);
      for (let i = 0; i < entries.length; i++) {
        const { consideration, params, weight: entryWeight } = entries[i];
        const raw = consideration.evaluate(context, params);
        const curved = consideration.curveFunction ? consideration.curveFunction(raw) : raw;
        const w = entryWeight ?? consideration.weight ?? 1;
        scores[i] = curved * w;
        trace?.considerations.push({ name: consideration.name, raw, curved, weight: w, score: scores[i] });
      }
      combined = (appraisal.scoringFunction ?? this.defaultScoringFunction)(scores);
    }

    const score = combined * weight;
    if (trace) {
      trace.combined = combined;
      trace.weight = weight;
      trace.score = score;
    }
    return score;
  }

  private log(message: string): void {
    if (this.logEnabled) console.log("[Reasoner]", message);
  }

  private logResult(result: AppraisalResult<TAction>): void {
    const lines = [`"${result.id}" (${result.action.type}): ${result.combined} × ${result.weight} = ${result.score}`];
    for (const c of result.considerations) {
      lines.push(`    ${c.name ?? "consideration"}: raw ${c.raw} → curved ${c.curved} × ${c.weight} = ${c.score}`);
    }
    console.log("[Reasoner]", lines.join("\n"));
  }
}

function emptyResult<TAction extends Action>(appraisal: IAppraisal<any, TAction>): AppraisalResult<TAction> {
  return { id: appraisal.id, action: appraisal.action, considerations: [], combined: 0, weight: 0, score: 0 };
}
