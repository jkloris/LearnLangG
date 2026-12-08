import { z } from 'zod';
import { ConceptIdSchema, ItemIdSchema, type ConceptId, type ItemId } from './ids.js';

export const ERROR_CODES = [
  'WRONG_ARTICLE',
  'MISSING_ARTICLE',
  'WRONG_CASE_ENDING',
  'WRONG_PLURAL',
  'WORD_ORDER',
  'UNKNOWN_WORD',
  'SPELLING_MINOR',
  'CAPITALISATION',
  'WRONG_CONJUGATION',
  /** Another wrong form of the word: comparative, tense, pronoun form. */
  'WRONG_FORM',
  /** Misunderstood a text (reading comprehension). */
  'COMPREHENSION',
] as const;
export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const SEVERITIES = ['none', 'minor', 'major'] as const;
export const SeveritySchema = z.enum(SEVERITIES);
export type Severity = z.infer<typeof SeveritySchema>;

export const VerdictSchema = z.enum(['correct', 'partial', 'incorrect']);
export type Verdict = z.infer<typeof VerdictSchema>;

export const ErrorClassificationSchema = z.strictObject({
  code: ErrorCodeSchema,
  severity: SeveritySchema,
  /** Items responsible for the error. Empty means "all items of the exercise". */
  itemIds: z.array(ItemIdSchema),
  concepts: z.array(ConceptIdSchema),
  expected: z.string().optional(),
  actual: z.string().optional(),
  /** The answer matched this other item instead (confusion pair). */
  confusedWith: ItemIdSchema.optional(),
});
export type ErrorClassification = z.infer<typeof ErrorClassificationSchema>;

export interface GradeResult {
  readonly verdict: Verdict;
  /** 0..1 */
  readonly score: number;
  /** Worst severity among errors; the game maps it to instant / delayed / misunderstood. */
  readonly severity: Severity;
  readonly errors: readonly ErrorClassification[];
  /** Canonical correct answer, for display. */
  readonly expected: string;
  readonly normalizedResponse: string;
  /** Concepts this exercise actually tested (denominator for weakness statistics). */
  readonly assessedConcepts: readonly ConceptId[];
}

/** An error found by a grader before the exercise type assigns its severity. */
export interface Finding {
  readonly code: ErrorCode;
  readonly concepts: readonly ConceptId[];
  readonly expected?: string;
  readonly actual?: string;
  readonly confusedWith?: ItemId;
}

export type SeverityPolicy = Readonly<Record<ErrorCode, Severity>>;

export interface ScoringPolicy {
  /** Score deducted per minor error. */
  readonly minorPenalty: number;
}

export const DEFAULT_SCORING: ScoringPolicy = { minorPenalty: 0.25 };

const SEVERITY_RANK: Readonly<Record<Severity, number>> = { none: 0, minor: 1, major: 2 };

export function maxSeverity(severities: Iterable<Severity>): Severity {
  let worst: Severity = 'none';
  for (const s of severities) if (SEVERITY_RANK[s] > SEVERITY_RANK[worst]) worst = s;
  return worst;
}

export function classify(
  findings: readonly Finding[],
  itemIds: readonly ItemId[],
  policy: SeverityPolicy,
): ErrorClassification[] {
  return findings.map((f) => ({
    code: f.code,
    severity: policy[f.code],
    itemIds: [...itemIds],
    concepts: [...f.concepts],
    ...(f.expected !== undefined ? { expected: f.expected } : {}),
    ...(f.actual !== undefined ? { actual: f.actual } : {}),
    ...(f.confusedWith !== undefined ? { confusedWith: f.confusedWith } : {}),
  }));
}

export interface GradeInput {
  readonly errors: readonly ErrorClassification[];
  readonly expected: string;
  readonly normalizedResponse: string;
  readonly assessedConcepts: Iterable<ConceptId>;
}

/**
 * Derives verdict, score and severity from classified errors.
 * Invariant: every concept named by an error is part of `assessedConcepts`.
 */
export function finalizeGrade(
  input: GradeInput,
  scoring: ScoringPolicy = DEFAULT_SCORING,
): GradeResult {
  const severity = maxSeverity(input.errors.map((e) => e.severity));
  const minorCount = input.errors.filter((e) => e.severity === 'minor').length;
  const score = severity === 'major' ? 0 : Math.max(0, 1 - minorCount * scoring.minorPenalty);
  const verdict: Verdict =
    severity === 'none' ? 'correct' : severity === 'minor' ? 'partial' : 'incorrect';
  const assessed = new Set<ConceptId>(input.assessedConcepts);
  for (const e of input.errors) for (const c of e.concepts) assessed.add(c);
  return {
    verdict,
    score,
    severity,
    errors: input.errors,
    expected: input.expected,
    normalizedResponse: input.normalizedResponse,
    assessedConcepts: [...assessed],
  };
}
