/** A named decision returned by the Reasoner. The library never executes it. */
export interface Action {
  type: string;
  parameters?: Record<string, any>;
}

/**
 * Combines consideration scores (each 0–1) into one 0–1 score.
 * `weights` holds each consideration's importance (default 1), aligned with `scores`.
 */
export interface ScoringFunction {
  (scores: readonly number[], weights: readonly number[]): number;
  /** When true, a consideration scoring 0 ends evaluation early with a combined score of 0. */
  vetoOnZero?: boolean;
}

/** Transforms a 0–1 input into a 0–1 output. */
export type CurveFunction = (x: number) => number;

/** One time-stamped record of an appraisal (or appraisal + target) being selected. */
export interface HistoryEntry {
  /** When it most recently became the current decision. */
  startedAt: number;
  /** The last time it was selected (it stays current until something else wins or `endCurrent()` is called). */
  lastActiveAt: number;
  /** How many separate times it became the current decision. */
  count: number;
}

/** Read-only view of what a Reasoner has decided before. Times use the Reasoner's `now()` units. */
export interface DecisionHistory {
  /** The decision in progress, or null. */
  readonly current: Decision | null;
  get(appraisalId: string, target?: unknown): HistoryEntry | undefined;
  /** Time since it was last selected; `Infinity` if never. */
  timeSince(appraisalId: string, target?: unknown): number;
  /** Whether it is the current decision. */
  isCurrent(appraisalId: string, target?: unknown): boolean;
}

/** Second argument passed to `IConsideration.evaluate`. */
export interface EvaluationInput<TTarget = any, TParams = any> {
  /** The candidate target, or `undefined` for appraisals without `targets`. */
  target: TTarget;
  params: TParams;
  history: DecisionHistory;
  now: number;
}

/** Scores one aspect of a decision. */
export interface IConsideration<TContext, TTarget = any, TParams = any> {
  /** Label shown in `Reasoner.evaluate()` results. */
  name?: string;
  /** Returns a raw value, normally 0–1. After the curve, it is clamped to 0–1 (NaN becomes 0). */
  evaluate: (context: TContext, input: EvaluationInput<TTarget, TParams>) => number;
  curve?: CurveFunction;
  /** Importance passed to the scoring function (default 1). Never pushes scores above 1. */
  weight?: number;
}

/** A consideration plus per-appraisal settings. */
export interface ConsiderationEntry<TContext, TTarget = any> {
  consideration: IConsideration<TContext, TTarget, any>;
  params?: unknown;
  /** Overrides `consideration.weight`. */
  weight?: number;
  /** Overrides `consideration.curve`. */
  curve?: CurveFunction;
}

/** An action, the considerations that score it, and how it competes with other appraisals. */
export interface IAppraisal<TContext, TAction extends Action = Action, TTarget = any> {
  id: string;
  action: TAction;
  /**
   * Candidate targets. Each one is scored separately and the best becomes `Decision.target`.
   * An empty result means the appraisal can't be chosen.
   */
  targets?: (context: TContext) => Iterable<TTarget>;
  /** With no considerations, the combined score is 1 (a constant fallback scaled by `weight`). */
  considerations: (IConsideration<TContext, TTarget, any> | ConsiderationEntry<TContext, TTarget>)[];
  /** Defaults to the Reasoner's `defaultScoring` (`scoring.product`). */
  scoring?: ScoringFunction;
  /** Multiplies the combined 0–1 score. Default 1. */
  weight?: number;
  /**
   * Higher tiers win outright: lower tiers are only considered when every
   * candidate in the higher tiers scores 0. Default 0.
   */
  priority?: number;
  /** After it stops being current, it can't be selected again for this long (in `now()` units). */
  cooldown?: number;
  /** Score bonus while it is the current decision, e.g. 0.2 = +20%. Overrides the Reasoner's `inertia`. */
  inertia?: number;
}

/** The outcome of `Reasoner.decide()`. */
export interface Decision<TAction extends Action = Action> {
  appraisalId: string;
  action: TAction;
  /** The chosen target, or `undefined` for appraisals without `targets`. */
  target: unknown;
  score: number;
  priority: number;
}

/** A scored option, as passed to selection functions. */
export interface Candidate<TAction extends Action = Action> extends Decision<TAction> {}

/** Picks one candidate from the winning priority tier. All candidates have a score above 0. */
export type SelectionFunction = <TAction extends Action>(
  candidates: readonly Candidate<TAction>[],
  random: () => number,
) => Candidate<TAction>;

/** Score breakdown of one consideration. */
export interface ConsiderationResult {
  name?: string;
  raw: number;
  /** After the curve and clamping to 0–1. */
  score: number;
  weight: number;
}

/** Score breakdown of one appraisal/target pair, returned by `Reasoner.evaluate()`. */
export interface CandidateResult<TAction extends Action = Action> extends Candidate<TAction> {
  considerations: ConsiderationResult[];
  /** Output of the scoring function, 0–1. */
  combined: number;
  weight: number;
  /** Inertia multiplier applied (1 when not current). */
  inertia: number;
  /** True when blocked by `cooldown` (its score is 0). */
  onCooldown: boolean;
}

/**
 * Builds a consideration entry with type-checked `params`.
 *
 * @example
 * considerations: [consider(distanceTo, { maxDistance: 50 })]
 */
export function consider<TContext, TTarget, TParams>(
  consideration: IConsideration<TContext, TTarget, TParams>,
  params: TParams,
  options: { weight?: number; curve?: CurveFunction } = {},
): ConsiderationEntry<TContext, TTarget> {
  return { consideration, params, ...options };
}
