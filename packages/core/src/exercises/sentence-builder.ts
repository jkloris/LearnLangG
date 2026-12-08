import type { Exercise, ExerciseType, LanguageEnv } from '../language/exercise.js';
import {
  DEFAULT_SCORING,
  finalizeGrade,
  type ErrorClassification,
  type ErrorCode,
  type ScoringPolicy,
  type Severity,
  type SeverityPolicy,
} from '../language/grading.js';
import { exerciseTypeId, type ConceptId, type ItemId } from '../language/ids.js';

export const SENTENCE_BUILDER = exerciseTypeId('sentence-builder');

/** A word tile; `itemId` says which learning item it comes from, if any. */
export interface SentenceTile {
  readonly text: string;
  readonly itemId?: ItemId;
}

/** A wrong tile offered alongside the right ones, and what picking it means. */
export interface Distractor extends SentenceTile {
  /**
   * - `form`: another form of the item at that position (wrong case/number)
   * - `conjugation`: a wrong verb form
   * - `other`: a different word altogether
   */
  readonly kind: 'form' | 'conjugation' | 'other';
}

export interface SentenceBuilderPrompt {
  /** What to say, in the base language. */
  readonly instruction: string;
  /** Shuffled tiles: the sentence's words plus distractors. */
  readonly tiles: readonly string[];
}

export interface SentenceBuilderSolution {
  readonly tokens: readonly SentenceTile[];
  readonly sentence: string;
  readonly distractors: readonly Distractor[];
  /** Further concepts the sentence practises (e.g. verb-final word order); always assessed. */
  readonly concepts?: readonly ConceptId[];
}

export type SentenceBuilderExercise = Exercise<SentenceBuilderPrompt, SentenceBuilderSolution>;

/**
 * A command is understood despite order and ending slips (minor: carried out
 * late), but not with the wrong word or missing words (major: misunderstood).
 */
export const SENTENCE_BUILDER_SEVERITY: SeverityPolicy = {
  WRONG_ARTICLE: 'minor',
  MISSING_ARTICLE: 'minor',
  WRONG_CASE_ENDING: 'minor',
  WRONG_PLURAL: 'minor',
  WORD_ORDER: 'minor',
  UNKNOWN_WORD: 'major',
  SPELLING_MINOR: 'minor',
  CAPITALISATION: 'minor',
  WRONG_CONJUGATION: 'minor',
  WRONG_FORM: 'minor',
  COMPREHENSION: 'major',
};

export interface SentenceBuilderOptions {
  readonly severity?: Partial<Record<ErrorCode, Severity>>;
  readonly scoring?: ScoringPolicy;
}

/**
 * Response = the tiles in the order the player placed them. Exercises are built
 * from rendered command templates (`game/commands.ts`), not from single items,
 * so `generate` is not supported.
 */
export function createSentenceBuilder(
  options: SentenceBuilderOptions = {},
): ExerciseType<SentenceBuilderPrompt, SentenceBuilderSolution, readonly string[]> {
  const severity: SeverityPolicy = { ...SENTENCE_BUILDER_SEVERITY, ...options.severity };
  const scoring = options.scoring ?? DEFAULT_SCORING;
  return {
    id: SENTENCE_BUILDER,
    supports: () => false,
    generate: () => {
      throw new Error('sentence-builder exercises are built from command templates');
    },
    grade(exercise, response, env) {
      // Order mistakes also count against the sentence's own concepts (e.g. verb-final).
      const extra = exercise.solution.concepts ?? [];
      const errors = gradeSentence(exercise, response, env, severity).map((e) =>
        e.code === 'WORD_ORDER' && extra.length > 0
          ? { ...e, concepts: [...new Set([...e.concepts, ...extra])] }
          : e,
      );
      const c = env.target.concepts;
      return finalizeGrade(
        {
          errors,
          expected: exercise.solution.sentence,
          normalizedResponse: response.join(' '),
          assessedConcepts: [
            c.vocabulary,
            c.wordOrder,
            c.inflection,
            ...(exercise.solution.concepts ?? []),
          ],
        },
        scoring,
      );
    },
  };
}

function gradeSentence(
  exercise: SentenceBuilderExercise,
  response: readonly string[],
  env: LanguageEnv,
  severity: SeverityPolicy,
): ErrorClassification[] {
  const key = (s: string): string => env.target.normalize(s).strict;
  const c = env.target.concepts;
  const { tokens, distractors } = exercise.solution;
  const expected = tokens.map((t) => key(t.text));
  const got = response.map(key);
  const allItems = [...new Set(tokens.flatMap((t) => (t.itemId ? [t.itemId] : [])))];

  const error = (
    code: ErrorCode,
    concept: ConceptId,
    itemIds: readonly ItemId[],
    extra: Partial<Pick<ErrorClassification, 'expected' | 'actual' | 'confusedWith'>> = {},
  ): ErrorClassification => ({
    code,
    severity: severity[code],
    itemIds: [...itemIds],
    concepts: [concept],
    ...extra,
  });

  if (got.length === expected.length && got.every((g, i) => g === expected[i])) return [];

  const sorted = (xs: readonly string[]): string => [...xs].sort().join('\u0000');
  if (sorted(got) === sorted(expected)) {
    return [error('WORD_ORDER', c.wordOrder, [], { expected: exercise.solution.sentence })];
  }
  if (got.length !== expected.length) {
    return [
      error('UNKNOWN_WORD', c.vocabulary, allItems, {
        expected: exercise.solution.sentence,
        actual: response.join(' '),
      }),
    ];
  }

  // Same length, different words: look at each tile that's out of place.
  const errors: ErrorClassification[] = [];
  const byKey = new Map(distractors.map((d) => [key(d.text), d]));
  let misplaced = false;
  for (const [i, g] of got.entries()) {
    const want = tokens[i];
    if (!want || g === expected[i]) continue;
    const owner = want.itemId ? [want.itemId] : [];
    const actual = response[i] ?? '';
    const d = byKey.get(g);
    if (d?.kind === 'form') {
      errors.push(error('WRONG_CASE_ENDING', c.inflection, owner, { expected: want.text, actual }));
    } else if (d?.kind === 'conjugation') {
      errors.push(
        error('WRONG_CONJUGATION', c.conjugation, owner, { expected: want.text, actual }),
      );
    } else if (d) {
      errors.push(
        error('UNKNOWN_WORD', c.vocabulary, owner, {
          expected: want.text,
          actual,
          ...(d.itemId ? { confusedWith: d.itemId } : {}),
        }),
      );
    } else if (expected.includes(g)) {
      misplaced = true;
    } else {
      errors.push(error('UNKNOWN_WORD', c.vocabulary, owner, { expected: want.text, actual }));
    }
  }
  if (misplaced) errors.push(error('WORD_ORDER', c.wordOrder, []));
  return errors;
}
