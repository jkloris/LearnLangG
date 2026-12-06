import type { ItemId } from '../language/ids.js';
import { errorsForItem, type AnswerRecord } from './answer-record.js';
import type { ItemRating } from './scheduler.js';

export interface RatingPolicy {
  /**
   * Per exercise type: a clean answer at or under this response time is rated
   * "easy". Types not listed never produce "easy" (e.g. a 3-way article pick
   * is too guessable to justify a long interval).
   */
  readonly easyMaxResponseMs: Readonly<Record<string, number>>;
}

export const DEFAULT_RATING_POLICY: RatingPolicy = {
  easyMaxResponseMs: { 'translate-word': 4000 },
};

/**
 * Maps one answer to a spaced-repetition rating for one item:
 * major error → again; minor error or any hint → hard; otherwise good,
 * or easy if fast enough for that exercise type.
 */
export function rateItem(
  record: AnswerRecord,
  id: ItemId,
  policy: RatingPolicy = DEFAULT_RATING_POLICY,
): ItemRating {
  const errors = errorsForItem(record, id);
  if (errors.some((e) => e.severity === 'major')) return 'again';
  if (errors.some((e) => e.severity === 'minor') || record.hintsUsed > 0) return 'hard';
  const easyMs = policy.easyMaxResponseMs[record.exerciseTypeId];
  return easyMs !== undefined && record.responseTimeMs <= easyMs ? 'easy' : 'good';
}
