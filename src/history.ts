import type { Decision, DecisionHistory, HistoryEntry } from "./types.js";

interface Record {
  entry: HistoryEntry;
  targets?: Map<unknown, HistoryEntry>;
}

/** Tracks the current decision and when each appraisal (and appraisal + target) was selected. */
export class History implements DecisionHistory {
  current: Decision<any> | null = null;
  private records = new Map<string, Record>();

  constructor(private readonly now: () => number) {}

  get(appraisalId: string, target?: unknown): HistoryEntry | undefined {
    const record = this.records.get(appraisalId);
    return target === undefined ? record?.entry : record?.targets?.get(target);
  }

  timeSince(appraisalId: string, target?: unknown): number {
    const entry = this.get(appraisalId, target);
    return entry ? this.now() - entry.lastActiveAt : Infinity;
  }

  isCurrent(appraisalId: string, target?: unknown): boolean {
    const current = this.current;
    return current !== null && current.appraisalId === appraisalId &&
      (target === undefined || Object.is(current.target, target));
  }

  /** Record `decision` as the current one. */
  record(decision: Decision<any>, now: number): void {
    const sameAppraisal = this.current?.appraisalId === decision.appraisalId;
    const sameTarget = sameAppraisal && Object.is(this.current!.target, decision.target);

    let record = this.records.get(decision.appraisalId);
    if (!record) {
      record = { entry: newEntry(now) };
      this.records.set(decision.appraisalId, record);
    } else {
      touch(record.entry, !sameAppraisal, now);
    }

    if (decision.target !== undefined) {
      record.targets ??= new Map();
      const entry = record.targets.get(decision.target);
      if (entry) touch(entry, !sameTarget, now);
      else record.targets.set(decision.target, newEntry(now));
    }

    this.current = decision;
  }

  /** Mark the current decision as finished now. */
  endCurrent(now: number): void {
    const current = this.current;
    if (!current) return;
    const record = this.records.get(current.appraisalId);
    if (record) {
      record.entry.lastActiveAt = now;
      const targetEntry = current.target === undefined ? undefined : record.targets?.get(current.target);
      if (targetEntry) targetEntry.lastActiveAt = now;
    }
    this.current = null;
  }

  clear(): void {
    this.current = null;
    this.records.clear();
  }
}

const newEntry = (now: number): HistoryEntry => ({ startedAt: now, lastActiveAt: now, count: 1 });

function touch(entry: HistoryEntry, isNewRun: boolean, now: number): void {
  if (isNewRun) {
    entry.startedAt = now;
    entry.count++;
  }
  entry.lastActiveAt = now;
}
