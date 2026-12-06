import { cleanInput } from '../shared/text.js';
import type { Exercise, ExerciseType } from '../language/exercise.js';
import {
  classify,
  DEFAULT_SCORING,
  finalizeGrade,
  type SeverityPolicy,
} from '../language/grading.js';
import { exerciseTypeId, type ItemId } from '../language/ids.js';
import { ARTICLE_PICKER_SEVERITY } from './article-picker.js';

export const READING_COMPREHENSION = exerciseTypeId('reading-comprehension');

export interface ComprehensionOption {
  readonly id: string;
  /** In the base language. */
  readonly label: string;
}

export interface ReadingComprehensionPrompt {
  /** Target-language text, e.g. an in-game event. */
  readonly text: string;
  readonly options: readonly ComprehensionOption[];
}

export interface ReadingComprehensionSolution {
  /** Option ids that are a sensible reaction to the text. */
  readonly appropriate: readonly string[];
  /** Base-language translation, shown after answering. */
  readonly translation: string;
}

export type ReadingComprehensionExercise = Exercise<
  ReadingComprehensionPrompt,
  ReadingComprehensionSolution
>;

export interface ComprehensionSource {
  readonly text: string;
  readonly translation: string;
  readonly itemIds: readonly ItemId[];
  readonly reactions: readonly {
    readonly id: string;
    readonly label: string;
    readonly appropriate: boolean;
  }[];
}

/** Builds the exercise from a rendered text (e.g. an EventInstance). */
export function comprehensionExercise(
  source: ComprehensionSource,
  id: string,
  difficulty = 0.5,
): ReadingComprehensionExercise {
  return {
    id,
    typeId: READING_COMPREHENSION,
    itemIds: [...source.itemIds],
    prompt: {
      text: source.text,
      options: source.reactions.map((r) => ({ id: r.id, label: r.label })),
    },
    solution: {
      appropriate: source.reactions.filter((r) => r.appropriate).map((r) => r.id),
      translation: source.translation,
    },
    hints: [],
    difficulty,
  };
}

/**
 * Response = chosen option id. Picking an inappropriate reaction is a major
 * `COMPREHENSION` error on every item featured in the text. Built from texts,
 * not single items, so `generate` is not supported: use `comprehensionExercise`.
 */
export function createReadingComprehension(
  severity: SeverityPolicy = ARTICLE_PICKER_SEVERITY,
): ExerciseType<ReadingComprehensionPrompt, ReadingComprehensionSolution, string> {
  return {
    id: READING_COMPREHENSION,
    supports: () => false,
    generate: () => {
      throw new Error('reading-comprehension exercises are built with comprehensionExercise()');
    },
    grade(exercise, response, env) {
      const chosen = cleanInput(response);
      const correct = exercise.solution.appropriate.includes(chosen);
      const findings = correct
        ? []
        : [
            {
              code: 'COMPREHENSION' as const,
              concepts: [env.target.concepts.vocabulary],
              actual: chosen,
              expected: exercise.solution.appropriate.join(' | '),
            },
          ];
      return finalizeGrade(
        {
          errors: classify(findings, exercise.itemIds, severity),
          expected: exercise.solution.translation,
          normalizedResponse: chosen,
          assessedConcepts: [env.target.concepts.vocabulary],
        },
        DEFAULT_SCORING,
      );
    },
  };
}
