import type { Exercise, ExerciseType } from '../language/exercise.js';
import { exerciseTypeId } from '../language/ids.js';
import { localText, sameStrict } from '../language/profile.js';
import {
  createGapFill,
  type GapDistractor,
  type GapFillPrompt,
  type GapFillSolution,
} from './gap-fill.js';

export const WORD_FORM = exerciseTypeId('word-form');

export interface WordFormPrompt extends GapFillPrompt {
  /** What to do: "The plural of der Löwe (the lion)". */
  readonly cue: string;
}

export type WordFormExercise = Exercise<WordFormPrompt, GapFillSolution>;

/**
 * One form of a known word in a short phrase with a gap ("mit [dem Löwen]",
 * "du [schläfst]"). The questions come from the language profile
 * (`formQuestions`); grading is the gap-fill's: a typed or picked answer,
 * a known wrong form names its mistake.
 */
export function createWordForm(): ExerciseType<WordFormPrompt, GapFillSolution, string> {
  const gap = createGapFill();
  return {
    id: WORD_FORM,

    supports: (item, env) =>
      item.kind === 'word' && (env.target.formQuestions?.(item).length ?? 0) > 0,

    generate(focus, ctx) {
      const { env, rng, difficulty } = ctx;
      const questions = focus.kind === 'word' ? (env.target.formQuestions?.(focus) ?? []) : [];
      if (focus.kind !== 'word' || questions.length === 0) {
        throw new Error(`word-form has no questions for "${focus.id}"`);
      }
      const q = rng.pick(questions);
      const count = 2 + Math.round(difficulty);
      const distractors: GapDistractor[] = [];
      // The most instructive wrong answer always, the others for variety.
      const [head, ...tail] = q.distractors;
      for (const d of [...(head ? [head] : []), ...rng.shuffle(tail)]) {
        if (distractors.length >= count) break;
        if (sameStrict(env.target, d.text, q.answer)) continue;
        if (distractors.some((x) => sameStrict(env.target, x.text, d.text))) continue;
        const why = localText(d.why, env.baseLang);
        distractors.push({
          text: d.text,
          code: d.code,
          concept: d.concept,
          ...(why !== undefined ? { why } : {}),
        });
      }
      const note = localText(q.note, env.baseLang);
      return {
        id: ctx.newId(),
        typeId: WORD_FORM,
        itemIds: [focus.id],
        prompt: {
          cue: localText(q.cue, env.baseLang) ?? q.key,
          before: q.before,
          after: q.after,
          options: rng.shuffle([q.answer, ...distractors.map((d) => d.text)]),
          translation: '',
        },
        solution: {
          answer: q.answer,
          sentence: `${q.before}${q.answer}${q.after}`.trim(),
          distractors,
          concept: q.concept,
          gapItemIds: [focus.id],
          ...(note !== undefined ? { note } : {}),
        },
        hints: [],
        difficulty,
      };
    },

    grade: (exercise, response, env) => gap.grade(exercise, response, env),
  };
}
