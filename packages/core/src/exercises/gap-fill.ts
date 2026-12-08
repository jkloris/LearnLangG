import { cleanInput, tokenize } from '../shared/text.js';
import type { LanguageProfile } from '../language/profile.js';
import { matchText } from '../language/word-matcher.js';
import type { Exercise, ExerciseType } from '../language/exercise.js';
import {
  DEFAULT_SCORING,
  finalizeGrade,
  type ErrorClassification,
  type ErrorCode,
  type Severity,
  type SeverityPolicy,
} from '../language/grading.js';
import { exerciseTypeId, type ConceptId, type ItemId } from '../language/ids.js';
import { sameStrict } from '../language/profile.js';
import { ARTICLE_PICKER_SEVERITY } from './article-picker.js';

export const GAP_FILL = exerciseTypeId('gap-fill');

export interface GapFillPrompt {
  /** Target-language text before and after the gap. */
  readonly before: string;
  readonly after: string;
  /** Shuffled choices for the gap. */
  readonly options: readonly string[];
  /** The whole sentence in the base language. */
  readonly translation: string;
}

/** A wrong choice and the mistake picking it reveals. */
export interface GapDistractor {
  readonly text: string;
  readonly code: ErrorCode;
  readonly concept: ConceptId;
  /** Why this choice is wrong, in the base language (shown when it was picked or typed). */
  readonly why?: string;
}

export interface GapFillSolution {
  readonly answer: string;
  readonly sentence: string;
  readonly distractors: readonly GapDistractor[];
  /** What the drill practises (always assessed). */
  readonly concept: ConceptId;
  /** Items the gap's word belongs to (errors are attributed to them). */
  readonly gapItemIds: readonly ItemId[];
  /** Short explanation in the base language, shown after answering. */
  readonly note?: string;
}

export type GapFillExercise = Exercise<GapFillPrompt, GapFillSolution>;

/** One gap, one right answer: any wrong choice is a full mistake. */
export const GAP_FILL_SEVERITY: SeverityPolicy = ARTICLE_PICKER_SEVERITY;

/** Same words, each equal or differing only in diacritics. */
function nearMiss(profile: LanguageProfile, typed: string, expected: string): boolean {
  const a = tokenize(typed);
  const b = tokenize(expected);
  if (a.length !== b.length || a.length === 0) return false;
  return b.every((word, i) => {
    const q = matchText(profile, a[i] ?? '', word);
    return q === 'exact' || q === 'diacritics';
  });
}

/**
 * Response = the chosen (or typed) text for the gap. Exercises are built from
 * sentence templates (`game/sentences.ts`), so `generate` is not supported.
 */
export function createGapFill(
  severity: Partial<Record<ErrorCode, Severity>> = {},
): ExerciseType<GapFillPrompt, GapFillSolution, string> {
  const policy: SeverityPolicy = { ...GAP_FILL_SEVERITY, ...severity };
  return {
    id: GAP_FILL,
    supports: () => false,
    generate: () => {
      throw new Error('gap-fill exercises are built from sentence templates');
    },
    grade(exercise, response, env) {
      const profile = env.target;
      const chosen = cleanInput(response);
      const { answer, distractors, concept, gapItemIds, sentence } = exercise.solution;
      const errors: ErrorClassification[] = [];
      if (!sameStrict(profile, chosen, answer)) {
        const d = distractors.find((x) => sameStrict(profile, x.text, chosen));
        // Typed answers: a missing umlaut (Lowen, fur) is a slip; endings are the
        // point of the drill, so any other difference is a real mistake.
        const slip = !d && nearMiss(profile, chosen, answer);
        const code = d?.code ?? (slip ? 'SPELLING_MINOR' : 'UNKNOWN_WORD');
        errors.push({
          code,
          severity: slip ? 'minor' : policy[code],
          itemIds: [...gapItemIds],
          concepts: [d?.concept ?? concept],
          expected: answer,
          actual: chosen,
        });
      }
      return finalizeGrade(
        {
          errors,
          expected: sentence,
          normalizedResponse: chosen,
          assessedConcepts: [concept],
        },
        DEFAULT_SCORING,
      );
    },
  };
}
