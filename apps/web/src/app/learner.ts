import { inject, InjectionToken } from '@angular/core';
import type {
  AnswerContext,
  Exercise,
  GradeResult,
  LoadedTheme,
  SubmissionResult,
} from '@sprachzoo/core';
import { GameService } from './game.service';

/**
 * The language side a shared exercise view talks to: which theme it shows
 * and where answers go. The zoo is the default; the castle provides its own
 * for everything inside it, so its answers are tagged as the castle's.
 */
export interface Learner {
  readonly theme: LoadedTheme;
  answer(
    exercise: Exercise,
    response: unknown,
    context: AnswerContext,
    responseTimeMs: number,
    hintsUsed: number,
  ): Promise<SubmissionResult>;
  /** Free training: graded, but nothing is recorded. */
  rehearse(exercise: Exercise, response: unknown): GradeResult;
  markMastered(exercise: Exercise, context: AnswerContext): Promise<void>;
  note(text: string, tone: 'good' | 'bad' | 'info'): void;
}

export const LEARNER = new InjectionToken<Learner>('learner', {
  providedIn: 'root',
  factory: (): Learner => {
    const game = inject(GameService);
    return {
      get theme() {
        return game.theme;
      },
      async answer(exercise, response, context, ms, hints) {
        const result = await game.core.answer(exercise, response, context, ms, hints);
        game.answered();
        return result;
      },
      rehearse: (exercise, response) => game.core.tutor.rehearse(exercise, response),
      async markMastered(exercise, context) {
        await game.core.markMastered(exercise, context);
        game.answered();
      },
      note: (text, tone) => {
        game.note(text, tone);
      },
    };
  },
});
