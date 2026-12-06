import {
  createEmptyCard,
  fsrs,
  Rating,
  State,
  type Card,
  type FSRSParameters,
  type Grade,
} from 'ts-fsrs';
import { z } from 'zod';

export const ITEM_RATINGS = ['again', 'hard', 'good', 'easy'] as const;
export const ItemRatingSchema = z.enum(ITEM_RATINGS);
export type ItemRating = z.infer<typeof ItemRatingSchema>;

export const CARD_STATES = ['new', 'learning', 'review', 'relearning'] as const;

/** Serializable spaced-repetition card (epoch ms instead of Date). */
export const CardStateSchema = z.strictObject({
  due: z.number(),
  stability: z.number().nonnegative(),
  difficulty: z.number().nonnegative(),
  scheduledDays: z.number().nonnegative(),
  learningSteps: z.number().int().nonnegative(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  state: z.enum(CARD_STATES),
  lastReview: z.number().optional(),
});
export type CardState = z.infer<typeof CardStateSchema>;

/** Scheduling algorithm boundary; the only place that knows about ts-fsrs. */
export interface Scheduler {
  newCard(now: number): CardState;
  review(card: CardState, rating: ItemRating, now: number): CardState;
  /** Probability of recall at `now` (0 for never-reviewed cards). */
  retrievability(card: CardState, now: number): number;
}

export interface FsrsOptions {
  readonly requestRetention?: number;
  readonly maximumIntervalDays?: number;
  /** Off by default so schedules are reproducible. */
  readonly enableFuzz?: boolean;
  readonly enableShortTerm?: boolean;
}

const TO_FSRS_STATE: Readonly<Record<CardState['state'], State>> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};

const FROM_FSRS_STATE: Readonly<Record<State, CardState['state']>> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
};

const TO_FSRS_RATING: Readonly<Record<ItemRating, Grade>> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

function toFsrs(card: CardState): Card {
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    // Deprecated in ts-fsrs 5 and unused by the algorithm (derived from last_review),
    // but still required by the Card type. Not persisted in CardState.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    elapsed_days: 0,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: TO_FSRS_STATE[card.state],
    ...(card.lastReview !== undefined ? { last_review: new Date(card.lastReview) } : {}),
  };
}

function fromFsrs(card: Card): CardState {
  return {
    due: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: FROM_FSRS_STATE[card.state],
    ...(card.last_review !== undefined ? { lastReview: card.last_review.getTime() } : {}),
  };
}

export function createFsrsScheduler(options: FsrsOptions = {}): Scheduler {
  const params: Partial<FSRSParameters> = {
    enable_fuzz: options.enableFuzz ?? false,
    enable_short_term: options.enableShortTerm ?? true,
  };
  if (options.requestRetention !== undefined) params.request_retention = options.requestRetention;
  if (options.maximumIntervalDays !== undefined) {
    params.maximum_interval = options.maximumIntervalDays;
  }
  const f = fsrs(params);

  return {
    newCard: (now) => fromFsrs(createEmptyCard(new Date(now))),
    review: (card, rating, now) =>
      fromFsrs(f.next(toFsrs(card), new Date(now), TO_FSRS_RATING[rating]).card),
    retrievability: (card, now) =>
      card.state === 'new' ? 0 : f.get_retrievability(toFsrs(card), new Date(now), false),
  };
}
