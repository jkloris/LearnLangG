import { cleanInput } from '../shared/text.js';
import type { Exercise, ExerciseType } from '../language/exercise.js';
import {
  classify,
  DEFAULT_SCORING,
  finalizeGrade,
  type ErrorCode,
  type Finding,
  type ScoringPolicy,
  type Severity,
  type SeverityPolicy,
} from '../language/grading.js';
import { exerciseTypeId, type ItemId } from '../language/ids.js';
import { articleFor, sameStrict } from '../language/profile.js';

export const ARTICLE_PICKER = exerciseTypeId('article-picker');

export interface ArticlePickerPrompt {
  /** The noun without article, e.g. "Löwe". */
  readonly word: string;
  /** Articles in the language's fixed display order (muscle memory beats shuffling). */
  readonly options: readonly string[];
}

export interface ArticlePickerSolution {
  readonly itemId: ItemId;
  readonly article: string;
}

export type ArticlePickerExercise = Exercise<ArticlePickerPrompt, ArticlePickerSolution>;

/** Gender is the only thing tested here, so a wrong pick is major. */
export const ARTICLE_PICKER_SEVERITY: SeverityPolicy = {
  WRONG_ARTICLE: 'major',
  MISSING_ARTICLE: 'major',
  WRONG_CASE_ENDING: 'major',
  WRONG_PLURAL: 'major',
  WORD_ORDER: 'major',
  UNKNOWN_WORD: 'major',
  SPELLING_MINOR: 'minor',
  CAPITALISATION: 'minor',
  WRONG_CONJUGATION: 'major',
  WRONG_FORM: 'major',
  COMPREHENSION: 'major',
};

export interface ArticlePickerOptions {
  readonly severity?: Partial<Record<ErrorCode, Severity>>;
  readonly scoring?: ScoringPolicy;
}

export function createArticlePicker(
  options: ArticlePickerOptions = {},
): ExerciseType<ArticlePickerPrompt, ArticlePickerSolution, string> {
  const severity: SeverityPolicy = { ...ARTICLE_PICKER_SEVERITY, ...options.severity };
  const scoring = options.scoring ?? DEFAULT_SCORING;

  return {
    id: ARTICLE_PICKER,

    supports: (item, env) => item.kind === 'word' && articleFor(item, env.target) !== undefined,

    generate(focus, ctx) {
      const profile = ctx.env.target;
      const article = focus.kind === 'word' ? articleFor(focus, profile) : undefined;
      if (focus.kind !== 'word' || article === undefined || !profile.gender) {
        throw new Error(`article-picker needs a gendered noun, got "${focus.id}"`);
      }
      return {
        id: ctx.newId(),
        typeId: ARTICLE_PICKER,
        itemIds: [focus.id],
        prompt: {
          word: focus.lemma,
          options: [...new Set(Object.values(profile.gender.articles))],
        },
        solution: { itemId: focus.id, article },
        hints: [],
        difficulty: ctx.difficulty,
      };
    },

    grade(exercise, response, env) {
      const profile = env.target;
      const cleaned = cleanInput(response);
      const { article } = exercise.solution;
      const findings: Finding[] = sameStrict(profile, cleaned, article)
        ? []
        : [
            {
              code: 'WRONG_ARTICLE',
              concepts: [profile.concepts.gender],
              expected: article,
              actual: cleaned,
            },
          ];
      return finalizeGrade(
        {
          errors: classify(findings, exercise.itemIds, severity),
          expected: `${article} ${exercise.prompt.word}`,
          normalizedResponse: cleaned,
          assessedConcepts: [profile.concepts.gender],
        },
        scoring,
      );
    },
  };
}
