import type { Clock } from '../shared/clock.js';
import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import type { Exercise, ExerciseRegistry, LanguageEnv } from '../language/exercise.js';
import type { GradeResult } from '../language/grading.js';
import type { ExerciseTypeId, ItemId } from '../language/ids.js';
import type { AnswerLog } from '../learner/answer-log.js';
import type { AnswerContext, AnswerRecord } from '../learner/answer-record.js';
import type { LearnerModel } from '../learner/learner-model.js';

export interface LanguageEngineDeps {
  readonly env: LanguageEnv;
  readonly registry: ExerciseRegistry;
  readonly log: AnswerLog;
  readonly model: LearnerModel;
  readonly clock: Clock;
  readonly rng: Rng;
  readonly exerciseIds: IdGenerator;
  readonly recordIds: IdGenerator;
  /** Tag for every record: the game the answers are given in. */
  readonly game?: string;
}

export interface Submission {
  readonly exercise: Exercise;
  readonly response: unknown;
  readonly context: AnswerContext;
  readonly responseTimeMs: number;
  readonly hintsUsed?: number;
}

export interface SubmissionResult {
  readonly grade: GradeResult;
  readonly record: AnswerRecord;
}

/**
 * Facade over the language side of core: create an exercise, grade the answer,
 * log it, update the learner model. The UI and the simulation talk to this.
 */
export class LanguageEngine {
  constructor(private readonly deps: LanguageEngineDeps) {}

  createExercise(typeId: ExerciseTypeId, itemId: ItemId, difficulty: number): Exercise {
    const { env, registry, rng, exerciseIds } = this.deps;
    const type = registry.require(typeId);
    const item = env.items.require(itemId);
    if (!type.supports(item, env)) {
      throw new Error(`exercise type "${typeId}" does not support item "${itemId}"`);
    }
    return type.generate(item, { env, rng, difficulty, newId: exerciseIds });
  }

  /** Grades only: nothing is logged and the learner model stays as it is (free training). */
  grade(exercise: Exercise, response: unknown): GradeResult {
    const { env, registry } = this.deps;
    return registry.require(exercise.typeId).grade(exercise, response, env);
  }

  /** Grades, appends to the log, then applies to the model (log first, so the model never gets ahead of it). */
  async submit(submission: Submission): Promise<SubmissionResult> {
    const { log, model, clock, recordIds } = this.deps;
    const { exercise } = submission;
    const grade = this.grade(exercise, submission.response);
    const record: AnswerRecord = {
      id: recordIds(),
      timestamp: clock.now(),
      exerciseTypeId: exercise.typeId,
      itemIds: [...exercise.itemIds],
      context: submission.context,
      responseTimeMs: submission.responseTimeMs,
      hintsUsed: submission.hintsUsed ?? 0,
      result: { verdict: grade.verdict, score: grade.score, severity: grade.severity },
      errors: [...grade.errors],
      assessedConcepts: [...grade.assessedConcepts],
      ...(this.deps.game !== undefined ? { game: this.deps.game } : {}),
    };
    await log.append(record);
    model.apply(record);
    return { grade, record };
  }

  /**
   * The learner says they already know the exercise's items: logged as a
   * `declared` record (so replaying the log keeps it), which marks them mastered.
   */
  async declareKnown(exercise: Exercise, context: AnswerContext): Promise<AnswerRecord> {
    const { log, model, clock, recordIds } = this.deps;
    const record: AnswerRecord = {
      id: recordIds(),
      timestamp: clock.now(),
      exerciseTypeId: exercise.typeId,
      itemIds: [...exercise.itemIds],
      context,
      responseTimeMs: 0,
      hintsUsed: 0,
      result: { verdict: 'correct', score: 1, severity: 'none' },
      errors: [],
      assessedConcepts: [],
      declared: true,
      ...(this.deps.game !== undefined ? { game: this.deps.game } : {}),
    };
    await log.append(record);
    model.apply(record);
    return record;
  }
}
