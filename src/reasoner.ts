import { clamp } from "./curves.js";
import { History } from "./history.js";
import { compensatedProduct } from "./scoring.js";
import { best } from "./selection.js";
import type {
  Action,
  Candidate,
  CandidateResult,
  Decision,
  DecisionHistory,
  EvaluationInput,
  IAppraisal,
  ScoringFunction,
  SelectionFunction,
} from "./types.js";

export interface ReasonerOptions {
  /** Used by appraisals without `scoring`. Default: `scoring.compensatedProduct`. */
  defaultScoring?: ScoringFunction;
  /** Picks a candidate from the winning priority tier. Default: `selection.best`. */
  selection?: SelectionFunction;
  /**
   * Score bonus for the current decision, e.g. 0.2 = +20%. Stops agents
   * flip-flopping between close options. Default 0.
   */
  inertia?: number;
  /**
   * Current time, used for history and cooldowns. Any unit works as long as
   * cooldowns use the same one: pass a tick or turn counter for simulations.
   * Default: `Date.now` (milliseconds).
   */
  now?: () => number;
  /** Random source in [0, 1) for selection. Default: `Math.random`. */
  random?: () => number;
}

export type DecisionListener<TAction extends Action = Action> = (
  decision: Decision<TAction>,
  previous: Decision<TAction> | null,
) => void;

const NO_APPRAISALS: readonly never[] = [];
const NO_TARGET: readonly undefined[] = [undefined];

/**
 * Scores appraisals against a context and picks an action. Keeps a decision
 * history, so use one Reasoner per agent (appraisals can be shared).
 */
export class Reasoner<TContext, TAction extends Action = Action> {
  private appraisals: IAppraisal<TContext, TAction>[] = [];
  /** `appraisals` sorted by priority, highest first (stable). */
  private byPriority: IAppraisal<TContext, TAction>[] = [];
  private listeners: DecisionListener<TAction>[] = [];
  private readonly historyStore: History;

  private readonly defaultScoring: ScoringFunction;
  private readonly selection: SelectionFunction;
  private readonly inertia: number;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(appraisals: readonly IAppraisal<TContext, TAction>[] = [], options: ReasonerOptions = {}) {
    this.defaultScoring = options.defaultScoring ?? compensatedProduct;
    this.selection = options.selection ?? best;
    this.inertia = options.inertia ?? 0;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.historyStore = new History(this.now);
    for (const appraisal of appraisals) this.addAppraisal(appraisal);
  }

  /** What has been decided before. Also passed to every consideration. */
  get history(): DecisionHistory {
    return this.historyStore;
  }

  getAppraisals(): readonly IAppraisal<TContext, TAction>[] {
    return this.appraisals;
  }

  /** Add an appraisal. Throws if its id is already registered. */
  addAppraisal(appraisal: IAppraisal<TContext, TAction>): void {
    if (this.appraisals.some((a) => a.id === appraisal.id)) {
      throw new Error(`Appraisal id "${appraisal.id}" is already registered`);
    }
    this.appraisals.push(appraisal);
    this.byPriority = sortByPriority(this.appraisals);
  }

  removeAppraisal(id: string): void {
    this.appraisals = this.appraisals.filter((a) => a.id !== id);
    this.byPriority = sortByPriority(this.appraisals);
  }

  removeAppraisalsByActionType(actionType: string): void {
    this.appraisals = this.appraisals.filter((a) => a.action.type !== actionType);
    this.byPriority = sortByPriority(this.appraisals);
  }

  /**
   * Pick the best action for `context` and record it in the history.
   * Returns null (and ends the current decision) when nothing scores above 0.
   *
   * @param extraAppraisals appraisals considered for this call only, e.g. one-off events
   */
  decide(
    context: TContext,
    extraAppraisals: readonly IAppraisal<TContext, TAction>[] = NO_APPRAISALS,
  ): Decision<TAction> | null {
    const now = this.now();
    const ordered = extraAppraisals.length ? sortByPriority([...this.appraisals, ...extraAppraisals]) : this.byPriority;

    let candidates: Candidate<TAction>[] = [];
    let tier = -Infinity;

    for (const appraisal of ordered) {
      const priority = appraisal.priority ?? 0;
      // Lower tiers only matter when nothing in a higher tier scored above 0.
      if (priority < tier && candidates.length > 0) break;
      tier = priority;

      for (const target of appraisal.targets ? appraisal.targets(context) : NO_TARGET) {
        const score = this.scoreCandidate(appraisal, context, target, now);
        if (score > 0) candidates.push({ appraisalId: appraisal.id, action: appraisal.action, target, score, priority });
      }
    }

    const previous = this.historyStore.current as Decision<TAction> | null;
    if (candidates.length === 0) {
      this.historyStore.endCurrent(now);
      return null;
    }

    const chosen = candidates.length === 1 ? candidates[0] : this.selection(candidates, this.random);
    const decision: Decision<TAction> = { ...chosen };
    this.historyStore.record(decision, now);
    for (const listener of this.listeners) listener(decision, previous);
    return decision;
  }

  /**
   * Score every appraisal/target pair without changing the history. Sorted by
   * priority, then score (highest first). For debugging and visualisers.
   */
  evaluate(
    context: TContext,
    extraAppraisals: readonly IAppraisal<TContext, TAction>[] = NO_APPRAISALS,
  ): CandidateResult<TAction>[] {
    const now = this.now();
    const results: CandidateResult<TAction>[] = [];
    for (const appraisal of [...this.appraisals, ...extraAppraisals]) {
      for (const target of appraisal.targets ? appraisal.targets(context) : NO_TARGET) {
        const result: CandidateResult<TAction> = {
          appraisalId: appraisal.id, action: appraisal.action, target, priority: appraisal.priority ?? 0,
          score: 0, combined: 0, weight: 0, inertia: 1, onCooldown: false, considerations: [],
        };
        this.scoreCandidate(appraisal, context, target, now, result);
        results.push(result);
      }
    }
    return results.sort((a, b) => b.priority - a.priority || b.score - a.score);
  }

  /** Mark the current decision as finished (e.g. its animation completed). Starts its cooldown. */
  endCurrent(): void {
    this.historyStore.endCurrent(this.now());
  }

  /** Forget all history. */
  reset(): void {
    this.historyStore.clear();
  }

  /**
   * Call `listener` after every decision, with the previous decision.
   * Compare `appraisalId`/`target` to detect a change.
   * @returns a function that removes the listener
   */
  onDecision(listener: DecisionListener<TAction>): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private scoreCandidate(
    appraisal: IAppraisal<TContext, TAction>,
    context: TContext,
    target: unknown,
    now: number,
    trace?: CandidateResult<TAction>,
  ): number {
    const history = this.historyStore;
    const cooldown = appraisal.cooldown ?? 0;
    const onCooldown = cooldown > 0 && !history.isCurrent(appraisal.id) && history.timeSince(appraisal.id) < cooldown;
    if (onCooldown && !trace) return 0;

    const entries = appraisal.considerations;
    let combined = 1;

    if (entries.length > 0) {
      const scoring = appraisal.scoring ?? this.defaultScoring;
      const scores = new Array<number>(entries.length);
      const weights = new Array<number>(entries.length);
      const input: EvaluationInput = { target, params: undefined, history, now };
      let vetoed = false;

      for (let i = 0; i < entries.length; i++) {
        const item = entries[i];
        const isEntry = "consideration" in item;
        const consideration = isEntry ? item.consideration : item;
        const curve = (isEntry && item.curve) || consideration.curve;
        const weight = (isEntry ? item.weight : undefined) ?? consideration.weight ?? 1;

        input.params = isEntry ? item.params : undefined;
        const raw = consideration.evaluate(context, input);
        const score = clamp(curve ? curve(raw) : raw);
        scores[i] = score;
        weights[i] = weight;
        trace?.considerations.push({ name: consideration.name, raw, score, weight });

        // Skip the remaining considerations once the result is known to be 0.
        if (score === 0 && weight > 0 && scoring.vetoOnZero && !trace) {
          vetoed = true;
          break;
        }
      }
      combined = vetoed ? 0 : clamp(scoring(scores, weights));
    }

    const weight = appraisal.weight ?? 1;
    const inertia = history.isCurrent(appraisal.id, target) ? 1 + (appraisal.inertia ?? this.inertia) : 1;
    const score = onCooldown ? 0 : combined * weight * inertia;

    if (trace) Object.assign(trace, { combined, weight, inertia, onCooldown, score });
    return score;
  }
}

function sortByPriority<T extends { priority?: number }>(appraisals: readonly T[]): T[] {
  return [...appraisals].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
}
