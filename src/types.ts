/** A named decision returned by the Reasoner. The library never executes it. */
export interface Action {
  type: string;
  parameters?: Record<string, any>;
}

/**
 * Game state passed to every consideration. Any object type works as a context;
 * this alias is kept for convenience and backwards compatibility.
 */
export type IContext = Record<string, any>;

/** Combines the (curved, weighted) consideration scores of an appraisal into one score. */
export type ScoringFunction = (scores: readonly number[]) => number;

/** Transforms a raw consideration score, usually in the 0–1 range. */
export type CurveFunction = (score: number) => number;

/** Evaluates one aspect of the context. */
export interface IConsideration<TContext, TParams = undefined> {
  /** Optional label, surfaced in `Reasoner.evaluate()` results and logs. */
  name?: string;
  /** Returns a raw score, normally normalised to 0–1. */
  evaluate: (context: TContext, params?: TParams) => number;
  /** Applied to the raw score before weighting. */
  curveFunction?: CurveFunction;
  /** Default weight; overridden by `ConsiderationEntry.weight`. Defaults to 1. */
  weight?: number;
}

/** A consideration as used by a specific appraisal. */
export interface ConsiderationEntry<TContext> {
  consideration: IConsideration<TContext, any>;
  params?: any;
  /** Overrides `consideration.weight` for this appraisal only. */
  weight?: number;
}

/** Pairs an action with the considerations that score it. */
export interface IAppraisal<TContext, TAction extends Action = Action> {
  id: string;
  action: TAction;
  /**
   * Scored and combined by `scoringFunction`. An appraisal with no considerations
   * scores a constant 1 × weight, which is handy for fallback actions.
   */
  considerations: ConsiderationEntry<TContext>[];
  /** Multiplies the combined score. Defaults to the Reasoner's `defaultWeight`. */
  weight?: number;
  /** Defaults to the Reasoner's `defaultScoringFunction`. */
  scoringFunction?: ScoringFunction;
}

/** Score breakdown of one consideration, returned by `Reasoner.evaluate()`. */
export interface ConsiderationResult {
  name?: string;
  /** Value returned by `evaluate`. */
  raw: number;
  /** Value after `curveFunction` (equal to `raw` when there is no curve). */
  curved: number;
  weight: number;
  /** `curved × weight`, the value passed to the scoring function. */
  score: number;
}

/** Score breakdown of one appraisal, returned by `Reasoner.evaluate()`. */
export interface AppraisalResult<TAction extends Action = Action> {
  id: string;
  action: TAction;
  considerations: ConsiderationResult[];
  /** Output of the scoring function. */
  combined: number;
  weight: number;
  /** `combined × weight`, the value compared between appraisals. */
  score: number;
}

/**
 * Builds a consideration entry with type-checked `params`.
 *
 * @example
 * considerations: [consider(distanceTo, { target: "food" }, 2)]
 */
export function consider<TContext, TParams>(
  consideration: IConsideration<TContext, TParams>,
  params?: TParams,
  weight?: number,
): ConsiderationEntry<TContext> {
  return { consideration, params, weight };
}
