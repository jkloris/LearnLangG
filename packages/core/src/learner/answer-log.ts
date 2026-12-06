import type { ItemId } from '../language/ids.js';
import type { AnswerContext, AnswerRecord } from './answer-record.js';

export interface AnswerQuery {
  /** Inclusive lower bound (epoch ms). */
  readonly since?: number;
  /** Exclusive upper bound (epoch ms). */
  readonly until?: number;
  readonly itemId?: ItemId;
  readonly context?: AnswerContext;
  /** Keep only the most recent N matches. */
  readonly limit?: number;
}

/**
 * Persistence boundary for answer records. Async so IndexedDB (Dexie) or a
 * backend can implement it. Results are ordered by timestamp, oldest first.
 */
export interface AnswerLog {
  append(record: AnswerRecord): Promise<void>;
  query(query?: AnswerQuery): Promise<readonly AnswerRecord[]>;
}

export class InMemoryAnswerLog implements AnswerLog {
  private readonly records: AnswerRecord[] = [];
  private readonly ids = new Set<string>();

  append(record: AnswerRecord): Promise<void> {
    if (this.ids.has(record.id)) {
      return Promise.reject(new Error(`duplicate answer record id "${record.id}"`));
    }
    this.ids.add(record.id);
    // Keep sorted; appends are almost always in order, so search from the end.
    let i = this.records.length;
    while (i > 0 && (this.records[i - 1]?.timestamp ?? 0) > record.timestamp) i--;
    this.records.splice(i, 0, record);
    return Promise.resolve();
  }

  query(query: AnswerQuery = {}): Promise<readonly AnswerRecord[]> {
    return Promise.resolve(applyAnswerQuery(this.records, query));
  }
}

/** Reference query semantics for `AnswerLog` implementations; `sorted` must be oldest first. */
export function applyAnswerQuery(
  sorted: readonly AnswerRecord[],
  query: AnswerQuery = {},
): AnswerRecord[] {
  const { since, until, itemId, context, limit } = query;
  const matches = sorted.filter(
    (r) =>
      (since === undefined || r.timestamp >= since) &&
      (until === undefined || r.timestamp < until) &&
      (itemId === undefined || r.itemIds.includes(itemId)) &&
      (context === undefined || r.context === context),
  );
  return limit === undefined ? matches : matches.slice(-limit);
}
