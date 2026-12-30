import { z } from 'zod';
import {
  ErrorClassificationSchema,
  SeveritySchema,
  VerdictSchema,
  type ErrorClassification,
} from '../language/grading.js';
import {
  ConceptIdSchema,
  ExerciseTypeIdSchema,
  ItemIdSchema,
  type ItemId,
} from '../language/ids.js';

export const ANSWER_CONTEXTS = [
  'minigame',
  'command',
  'academy',
  'event',
  'activity',
  'cards',
] as const;
export const AnswerContextSchema = z.enum(ANSWER_CONTEXTS);
export type AnswerContext = z.infer<typeof AnswerContextSchema>;

/** One language interaction. The answer log of these is the source of truth for the learner model. */
export const AnswerRecordSchema = z.strictObject({
  id: z.string().min(1),
  /** Epoch milliseconds. */
  timestamp: z.number().int().nonnegative(),
  exerciseTypeId: ExerciseTypeIdSchema,
  /** Empty for exercises about grammar alone (form tables): they count only for concepts. */
  itemIds: z.array(ItemIdSchema),
  context: AnswerContextSchema,
  responseTimeMs: z.number().nonnegative(),
  hintsUsed: z.number().int().nonnegative(),
  result: z.strictObject({
    verdict: VerdictSchema,
    score: z.number().min(0).max(1),
    severity: SeveritySchema,
  }),
  errors: z.array(ErrorClassificationSchema),
  assessedConcepts: z.array(ConceptIdSchema),
  /**
   * The learner said they know these items instead of answering ("mark as
   * mastered"). Such a record consolidates the items' memory and leaves the
   * error statistics alone.
   */
  declared: z.boolean().optional(),
  /**
   * The game the answer was given in (e.g. `zoo`, `castle`). Knowledge is
   * shared between games; unlocks count only their own game's answers.
   * Missing on records from before there were two games: those are the zoo's.
   */
  game: z.string().min(1).optional(),
});
export type AnswerRecord = z.infer<typeof AnswerRecordSchema>;

/** Errors attributed to one item (errors with no item ids apply to all items). */
export function errorsForItem(record: AnswerRecord, id: ItemId): ErrorClassification[] {
  return record.errors.filter((e) => e.itemIds.length === 0 || e.itemIds.includes(id));
}
