import { exerciseTypeId, itemId, type ConceptId } from '../language/ids.js';
import type { ErrorClassification, ErrorCode, Severity } from '../language/grading.js';
import type { AnswerContext, AnswerRecord } from '../learner/answer-record.js';

/** 2026-01-01T00:00:00Z */
export const T0 = Date.UTC(2026, 0, 1);

export interface RecordSpec {
  readonly id: string;
  readonly at: number;
  readonly items: readonly string[];
  readonly errors?: readonly ErrorClassification[];
  readonly type?: string;
  readonly context?: AnswerContext;
  readonly responseTimeMs?: number;
  readonly hintsUsed?: number;
  readonly assessed?: readonly ConceptId[];
}

export function error(
  code: ErrorCode,
  severity: Severity,
  items: readonly string[],
  concepts: readonly ConceptId[] = [],
): ErrorClassification {
  return { code, severity, itemIds: items.map(itemId), concepts: [...concepts] };
}

export function record(spec: RecordSpec): AnswerRecord {
  const errors = [...(spec.errors ?? [])];
  const severity: Severity = errors.some((e) => e.severity === 'major')
    ? 'major'
    : errors.length > 0
      ? 'minor'
      : 'none';
  return {
    id: spec.id,
    timestamp: spec.at,
    exerciseTypeId: exerciseTypeId(spec.type ?? 'translate-word'),
    itemIds: spec.items.map(itemId),
    context: spec.context ?? 'academy',
    responseTimeMs: spec.responseTimeMs ?? 6000,
    hintsUsed: spec.hintsUsed ?? 0,
    result: {
      verdict: severity === 'none' ? 'correct' : severity === 'minor' ? 'partial' : 'incorrect',
      score: severity === 'none' ? 1 : severity === 'minor' ? 0.75 : 0,
      severity,
    },
    errors,
    assessedConcepts: [...(spec.assessed ?? [])],
  };
}
