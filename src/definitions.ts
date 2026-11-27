/**
 * Load appraisals from plain data (e.g. JSON), so behaviour can be tuned
 * without recompiling. Considerations, target providers and any custom curves
 * or scoring functions are registered in code and referenced by name.
 */
import * as curves from "./curves.js";
import * as scoringFunctions from "./scoring.js";
import type {
  Action,
  ConsiderationEntry,
  CurveFunction,
  IAppraisal,
  IConsideration,
  ScoringFunction,
} from "./types.js";

export type CurveDefinition =
  | string
  | { type: "linear"; slope?: number; intercept?: number; invert?: boolean }
  | { type: "power"; exponent: number; invert?: boolean }
  | { type: "logistic"; steepness?: number; midpoint?: number; invert?: boolean }
  | { type: "step"; threshold?: number; invert?: boolean };

export interface ConsiderationDefinition {
  /** Name of a registered consideration. */
  use: string;
  params?: unknown;
  weight?: number;
  /** Replaces the consideration's own curve. */
  curve?: CurveDefinition;
}

export interface AppraisalDefinition<TAction extends Action = Action> {
  id: string;
  action: TAction;
  /** Name of a registered target provider. */
  targets?: string;
  considerations: ConsiderationDefinition[];
  /** A built-in (`average`, `product`, `compensatedProduct`, `min`, `max`) or registered scoring function. */
  scoring?: string;
  weight?: number;
  priority?: number;
  cooldown?: number;
  inertia?: number;
}

export interface Registry<TContext> {
  considerations: Record<string, IConsideration<TContext, any, any>>;
  targets?: Record<string, (context: TContext) => Iterable<unknown>>;
  /** Extra named curves, added to the built-in `linear`, `quadratic` and `inverse`. */
  curves?: Record<string, CurveFunction>;
  /** Extra named scoring functions, added to the built-ins. */
  scoring?: Record<string, ScoringFunction>;
}

const BUILT_IN_CURVES: Record<string, CurveFunction> = {
  linear: curves.linear(),
  quadratic: curves.quadratic,
  inverse: curves.inverse(),
};

const BUILT_IN_SCORING: Record<string, ScoringFunction> = {
  average: scoringFunctions.average,
  product: scoringFunctions.product,
  compensatedProduct: scoringFunctions.compensatedProduct,
  min: scoringFunctions.min,
  max: scoringFunctions.max,
};

/**
 * Turn appraisal definitions into appraisals. Throws a descriptive error for
 * unknown names or invalid numbers.
 */
export function loadAppraisals<TContext, TAction extends Action = Action>(
  definitions: readonly AppraisalDefinition<TAction>[],
  registry: Registry<TContext>,
): IAppraisal<TContext, TAction>[] {
  const ids = new Set<string>();
  return definitions.map((def, index) => {
    const where = `Appraisal ${typeof def?.id === "string" ? `"${def.id}"` : `#${index}`}`;
    const fail = (message: string): never => {
      throw new Error(`${where}: ${message}`);
    };

    if (typeof def?.id !== "string" || def.id === "") fail("`id` must be a non-empty string");
    if (ids.has(def.id)) fail("duplicate id");
    ids.add(def.id);
    if (typeof def.action?.type !== "string") fail("`action.type` must be a string");
    if (!Array.isArray(def.considerations)) fail("`considerations` must be an array");
    for (const key of ["weight", "priority", "cooldown", "inertia"] as const) {
      if (def[key] !== undefined && !Number.isFinite(def[key])) fail(`\`${key}\` must be a finite number`);
    }

    const considerations = def.considerations.map((c, i): ConsiderationEntry<TContext> => {
      const consideration = lookup(registry.considerations, c?.use, `considerations[${i}]: unknown consideration`, fail);
      if (c.weight !== undefined && !(Number.isFinite(c.weight) && c.weight >= 0)) {
        fail(`considerations[${i}]: \`weight\` must be a number >= 0`);
      }
      const entry: ConsiderationEntry<TContext> = { consideration, params: c.params, weight: c.weight };
      if (c.curve !== undefined) entry.curve = buildCurve(c.curve, registry, (m) => fail(`considerations[${i}]: ${m}`));
      return entry;
    });

    const appraisal: IAppraisal<TContext, TAction> = {
      id: def.id,
      action: def.action,
      considerations,
      weight: def.weight,
      priority: def.priority,
      cooldown: def.cooldown,
      inertia: def.inertia,
    };
    if (def.targets !== undefined) {
      appraisal.targets = lookup(registry.targets ?? {}, def.targets, "unknown target provider", fail);
    }
    if (def.scoring !== undefined) {
      appraisal.scoring = lookup({ ...BUILT_IN_SCORING, ...registry.scoring }, def.scoring, "unknown scoring function", fail);
    }
    return appraisal;
  });
}

function buildCurve<TContext>(def: CurveDefinition, registry: Registry<TContext>, fail: (m: string) => never): CurveFunction {
  if (typeof def === "string") return lookup({ ...BUILT_IN_CURVES, ...registry.curves }, def, "unknown curve", fail);

  const num = (value: number | undefined, name: string) => {
    if (value !== undefined && !Number.isFinite(value)) fail(`curve \`${name}\` must be a finite number`);
    return value;
  };

  let curve: CurveFunction;
  switch (def?.type) {
    case "linear": curve = curves.linear(num(def.slope, "slope"), num(def.intercept, "intercept")); break;
    case "power": curve = curves.power(num(def.exponent, "exponent") ?? fail("curve `exponent` is required")); break;
    case "logistic": curve = curves.logistic(num(def.steepness, "steepness"), num(def.midpoint, "midpoint")); break;
    case "step": curve = curves.step(num(def.threshold, "threshold")); break;
    default: return fail(`unknown curve type "${(def as { type?: unknown })?.type}"`);
  }
  return def.invert ? curves.inverse(curve) : curve;
}

function lookup<T>(table: Record<string, T>, name: unknown, message: string, fail: (m: string) => never): T {
  if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(table, name)) {
    const known = Object.keys(table);
    return fail(`${message} "${String(name)}"${known.length ? ` (known: ${known.join(", ")})` : ""}`);
  }
  return table[name];
}
