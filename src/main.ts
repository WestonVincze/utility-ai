import { getRandomAction } from "./utils";

export type Action = { type: string; parameters?: Record<string, any> };

export type IContext = Record<string, any>;

export type ScoringFunction = (score: number[]) => number;

export type CurveFunction = (score: number) => number;

export interface IConsideration<TContext, TParams = undefined> {
  evaluate: (context: TContext, params?: TParams) => number;
  curveFunction?: CurveFunction;
  weight?: number;
} 

export interface IAppraisal<TContext> {
  id: string;
  action: Action;
  considerations: {
    consideration: IConsideration<TContext, any>,
    params?: any,
    weight?: number
  }[],
  weight?: number;
  scoringFunction?: ScoringFunction;
}

/**
 * Reasoner is the main brain of the Utility AI process
 */
export class Reasoner<TContext extends IContext> {
  private appraisals: IAppraisal<TContext>[] = [];
  private lastAction: Action | null = null;
  private decisionLock: { isLocked: boolean; unlockTime: number } = { isLocked: false, unlockTime: 0 };

  private defaultScoringFunction: ScoringFunction;
  private defaultWeight: number;

  private logEnabled = false;
  private onEndHooks: Array<(action: { type: string; parameters?: Record<string, any> }) => void> = []; // Hooks to execute after evaluation

  /**
   * Enable or disable logging
   */
  enableLogging(enable: boolean): void {
    this.logEnabled = enable;
  }

  private log(...args: any[]) {
    if (this.logEnabled) {
      console.log("[Reasoner]", ...args);
    }
  }

  /**
   * Add a hook to be executed after evaluation
   */
  addOnEndHook(hook: (action: { type: string; parameters?: Record<string, any> }) => void): void {
    this.onEndHooks.push(hook);
  }

  /**
   * Remove all hooks
   */
  clearOnEndHooks(): void {
    this.onEndHooks = [];
  }

  /**
   * @param appraisals initial appraisals - usually static and will always be checked
   * @param defaultScoringFunction the default scoring function that will be used if none is provided
   */
  constructor(appraisals?: IAppraisal<TContext>[], options?: { defaultScoringFunction?: ScoringFunction; defaultWeight?: number }) {
    if (appraisals) this.appraisals = appraisals;

    this.defaultScoringFunction = options?.defaultScoringFunction ?? ((scores: number[]) =>
      scores.reduce((prev, curr) => prev += curr, 0) / scores.length);

    this.defaultWeight = options?.defaultWeight ?? 1;
  }

  /**
   * Add a consideration to the reasoner
   */
  addAppraisal(appraisal: IAppraisal<TContext>): void {
    this.appraisals.push(appraisal);
  }
  
  /**
   * Remove a consideration to the reasoner
   */
  removeAppraisalById(id: string) {
    this.appraisals = this.appraisals.filter(
      appraisal => appraisal.id !== id
    );
  }

  /**
   * Remove all considerations of a specific action type
   */
  removeAppraisalsByActionType(actionType: string) {
    this.appraisals = this.appraisals.filter(appraisal => appraisal.action.type !== actionType);
  }

  /**
   * Lock decisions for a specified duration (in seconds).
   * While locked, getBestAction returns the last action without re-evaluating.
   */
  lockDecision(duration: number) {
    this.decisionLock.isLocked = true;
    this.decisionLock.unlockTime = Date.now() + duration * 1000;
  }

  /**
   * Unlock decisions immediately, allowing re-evaluation on the next getBestAction call.
   */
  unlockDecision() {
    this.decisionLock.isLocked = false;
  }

  /**
   * Check if the decision lock is active
   */
  private isDecisionLocked(): boolean {
    if (this.decisionLock.isLocked && Date.now() < this.decisionLock.unlockTime) {
      return true;
    }

    this.decisionLock.isLocked = false;
    return false;
  }

  /**
   * @param context The context used by appraisals
   * @param dynamicAppraisals Optional additional appraisals
   * @returns 
   */
  getBestAction(
    context: TContext,
    dynamicAppraisals: IAppraisal<TContext>[] = []
  ): { type: string; parameters?: Record<string, any> } | null {
    if (this.isDecisionLocked()) {
      return this.lastAction;
    }

    let bestScore = -Infinity;
    let bestAction: Action | null = null;
    let tiedActions : Action[] = []

    const allAppraisals = [...this.appraisals, ...dynamicAppraisals];

    for (const appraisal of allAppraisals) {
      const score = this.evaluateAppraisal(appraisal, context);
      this.log(`  "${appraisal.id}" (${appraisal.action.type}): ${score}`);

      if (score === bestScore && bestAction) {
        tiedActions.push(appraisal.action);
      } else if (score > bestScore) {
        bestScore = score;
        bestAction = appraisal.action;
        tiedActions = [bestAction];
      }
    }

    if (tiedActions.length > 1) {
      this.log(`Tie between ${tiedActions.length} actions, picking randomly`);
      bestAction = getRandomAction(tiedActions);
    }

    if (bestAction && bestAction === this.lastAction) {
      this.log(`Locking decision on "${bestAction.type}" for 0.3s`);
      this.lockDecision(0.3);
      return bestAction;
    }

    if (bestAction) {
      this.lastAction = bestAction;
      this.log(`Selected: "${bestAction.type}" (score: ${bestScore})`);
      return bestAction;
    }

    this.log("No action selected");
    return null;
  }

  private evaluateAppraisal(
    appraisal: IAppraisal<TContext>,
    context: TContext
  ): number {
    const scores = appraisal.considerations.map(({ consideration, params, weight: entryWeight }) => {
      let score = consideration.evaluate(context, params);
      this.log(`    consideration raw: ${score}`);
      if (consideration.curveFunction) {
        score = consideration.curveFunction(score);
        this.log(`    after curve: ${score}`);
      }
      const effectiveWeight = entryWeight ?? consideration.weight ?? 1;
      const weighted = score * effectiveWeight;
      this.log(`    weighted: ${weighted}`);
      return weighted;
    });

    const scoringFunction = appraisal.scoringFunction ?? this.defaultScoringFunction;
    const weight = appraisal.weight ?? this.defaultWeight;

    const totalScore = scoringFunction(scores);
    this.log(`    combined: ${totalScore} × weight ${weight} = ${totalScore * weight}`);
    return totalScore * weight;
  }
}
