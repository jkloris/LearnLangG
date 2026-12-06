import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import type { GradeResult } from './grading.js';
import type { ExerciseTypeId, ItemId, LangCode } from './ids.js';
import type { ItemIndex } from './item-index.js';
import type { LearningItem } from './items.js';
import type { LanguageProfile } from './profile.js';

/** What an exercise needs to know about the languages and content in play. */
export interface LanguageEnv {
  readonly target: LanguageProfile;
  readonly baseLang: LangCode;
  readonly items: ItemIndex;
}

export interface GenerateContext {
  readonly env: LanguageEnv;
  readonly rng: Rng;
  /** 0 (easiest) .. 1 (hardest); controls hints, distractors, timers. */
  readonly difficulty: number;
  readonly newId: IdGenerator;
}

export interface Exercise<P = unknown, S = unknown> {
  readonly id: string;
  readonly typeId: ExerciseTypeId;
  readonly itemIds: readonly ItemId[];
  readonly prompt: P;
  /** Needed for grading; the UI must not show it before the answer. */
  readonly solution: S;
  /** Progressive hints, cheapest first. */
  readonly hints: readonly string[];
  readonly difficulty: number;
}

/**
 * A pluggable exercise type. P = prompt shape, S = solution shape, R = response shape.
 * Method syntax (not arrow properties) keeps parameter bivariance so concrete
 * types can live in one registry.
 */
export interface ExerciseType<P, S, R> {
  readonly id: ExerciseTypeId;
  supports(item: LearningItem, env: LanguageEnv): boolean;
  generate(focus: LearningItem, ctx: GenerateContext): Exercise<P, S>;
  grade(exercise: Exercise<P, S>, response: R, env: LanguageEnv): GradeResult;
}

export type AnyExerciseType = ExerciseType<unknown, unknown, unknown>;

export class ExerciseRegistry {
  private readonly types = new Map<ExerciseTypeId, AnyExerciseType>();

  register(type: AnyExerciseType): this {
    if (this.types.has(type.id)) throw new Error(`exercise type "${type.id}" already registered`);
    this.types.set(type.id, type);
    return this;
  }

  get(id: ExerciseTypeId): AnyExerciseType | undefined {
    return this.types.get(id);
  }

  require(id: ExerciseTypeId): AnyExerciseType {
    const type = this.types.get(id);
    if (!type) throw new Error(`unknown exercise type "${id}"`);
    return type;
  }

  list(): readonly AnyExerciseType[] {
    return [...this.types.values()];
  }

  supporting(item: LearningItem, env: LanguageEnv): readonly AnyExerciseType[] {
    return this.list().filter((t) => t.supports(item, env));
  }
}
