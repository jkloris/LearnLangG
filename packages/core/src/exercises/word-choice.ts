import { cleanInput } from '../shared/text.js';
import type { Exercise, ExerciseType, LanguageEnv } from '../language/exercise.js';
import { classify, DEFAULT_SCORING, finalizeGrade, type Finding } from '../language/grading.js';
import { exerciseTypeId, type ItemId } from '../language/ids.js';
import type { LearningItem, WordItem } from '../language/items.js';
import { ARTICLE_PICKER_SEVERITY } from './article-picker.js';

export const WORD_CHOICE = exerciseTypeId('word-choice');

export interface WordChoiceOption {
  readonly itemId: ItemId;
  readonly text: string;
}

export interface WordChoicePrompt {
  /** The word to recognise, in `from`. */
  readonly word: string;
  /** `target`: pick the meaning of a target-language word; `base`: pick the target-language word. */
  readonly direction: 'target' | 'base';
  readonly options: readonly WordChoiceOption[];
}

export interface WordChoiceSolution {
  readonly itemId: ItemId;
  readonly answer: string;
}

export type WordChoiceExercise = Exercise<WordChoicePrompt, WordChoiceSolution>;

function citation(item: WordItem, env: LanguageEnv): string {
  return env.target.citationForm(item);
}

function meaning(item: LearningItem, env: LanguageEnv): string | undefined {
  return item.kind === 'grammar' ? undefined : item.translations[env.baseLang]?.[0];
}

/** Words sharing the part of speech (and preferably a topic) make the best distractors. */
function similarWords(focus: WordItem, env: LanguageEnv): WordItem[] {
  const samePos = env.items
    .words()
    .filter(
      (w) => w.id !== focus.id && w.tags.pos === focus.tags.pos && meaning(w, env) !== undefined,
    );
  const sameTopic = samePos.filter((w) => w.tags.topics.some((t) => focus.tags.topics.includes(t)));
  return sameTopic.length >= 3 ? sameTopic : samePos;
}

/**
 * Multiple choice, both directions: recognising a word is quicker than
 * spelling it, so placement quizzes can mix it in. Response = the chosen
 * option's item id. A wrong pick is a major vocabulary error (with the
 * confused item recorded).
 */
export function createWordChoice(): ExerciseType<WordChoicePrompt, WordChoiceSolution, string> {
  return {
    id: WORD_CHOICE,

    supports: (item, env) =>
      item.kind === 'word' &&
      meaning(item, env) !== undefined &&
      similarWords(item, env).length >= 2,

    generate(focus, ctx) {
      const { env, rng, difficulty } = ctx;
      if (focus.kind !== 'word') throw new Error(`word-choice needs a word, got "${focus.id}"`);
      const direction = rng.next() < 0.5 ? 'target' : 'base';
      const count = difficulty >= 0.6 ? 4 : 3;
      const others = rng.shuffle(similarWords(focus, env)).slice(0, count - 1);
      const label = (w: WordItem): string =>
        direction === 'target' ? (meaning(w, env) ?? w.id) : citation(w, env);
      const options = rng
        .shuffle([focus, ...others])
        .map((w) => ({ itemId: w.id, text: label(w) }));
      return {
        id: ctx.newId(),
        typeId: WORD_CHOICE,
        itemIds: [focus.id],
        prompt: {
          word: direction === 'target' ? citation(focus, env) : (meaning(focus, env) ?? focus.id),
          direction,
          options,
        },
        solution: { itemId: focus.id, answer: label(focus) },
        hints: [],
        difficulty,
      };
    },

    grade(exercise, response, env) {
      const chosen = cleanInput(response);
      const ok = chosen === exercise.solution.itemId;
      const picked = exercise.prompt.options.find((o) => o.itemId === chosen);
      const findings: Finding[] = ok
        ? []
        : [
            {
              code: 'UNKNOWN_WORD',
              concepts: [env.target.concepts.vocabulary],
              expected: exercise.solution.answer,
              actual: picked?.text ?? chosen,
              ...(picked ? { confusedWith: picked.itemId } : {}),
            },
          ];
      return finalizeGrade(
        {
          errors: classify(findings, exercise.itemIds, ARTICLE_PICKER_SEVERITY),
          expected: exercise.solution.answer,
          normalizedResponse: picked?.text ?? chosen,
          assessedConcepts: [env.target.concepts.vocabulary],
        },
        DEFAULT_SCORING,
      );
    },
  };
}
