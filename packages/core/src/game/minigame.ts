import type { Rng } from '../shared/rng.js';
import type { Exercise, ExerciseRegistry, LanguageEnv } from '../language/exercise.js';
import type { GradeResult } from '../language/grading.js';
import type { ExerciseTypeId, ItemId } from '../language/ids.js';
import { ARTICLE_PICKER } from '../exercises/article-picker.js';
import { TRANSLATE_WORD } from '../exercises/translate-word.js';
import type { LanguageOutcome } from './state.js';

export interface MinigameConfig {
  /** Difficulty = base + span × mastery of the item. */
  readonly difficultyBase: number;
  readonly difficultySpan: number;
  /** Time limit = maxMs − (maxMs − minMs) × difficulty. */
  readonly maxMs: number;
  readonly minMs: number;
  /** Share of gendered nouns tested with the article picker instead of a translation. */
  readonly articleShare: number;
}

export const DEFAULT_MINIGAME: MinigameConfig = {
  difficultyBase: 0.25,
  difficultySpan: 0.6,
  maxMs: 45_000,
  minMs: 20_000,
  articleShare: 0.35,
};

export interface MinigamePlan {
  readonly exercise: Exercise;
  readonly difficulty: number;
  readonly timeLimitMs: number;
}

/** Adaptive difficulty: well-known items get harder exercises (fewer hints, less time). */
export function minigameDifficulty(mastery: number, config = DEFAULT_MINIGAME): number {
  const m = Math.min(1, Math.max(0, mastery));
  return config.difficultyBase + config.difficultySpan * m;
}

export function minigameTimeLimit(difficulty: number, config = DEFAULT_MINIGAME): number {
  return Math.round(config.maxMs - (config.maxMs - config.minMs) * difficulty);
}

/** Exercise type for an item, or undefined if no minigame fits it. */
export function chooseExerciseType(
  itemId: ItemId,
  env: LanguageEnv,
  registry: ExerciseRegistry,
  rng: Rng,
  config = DEFAULT_MINIGAME,
): ExerciseTypeId | undefined {
  const item = env.items.get(itemId);
  if (!item) return undefined;
  const supported = new Set(registry.supporting(item, env).map((t) => t.id));
  if (supported.has(ARTICLE_PICKER) && rng.next() < config.articleShare) return ARTICLE_PICKER;
  if (supported.has(TRANSLATE_WORD)) return TRANSLATE_WORD;
  return supported.has(ARTICLE_PICKER) ? ARTICLE_PICKER : undefined;
}

/** What the simulation needs to know about a graded answer. */
export function languageOutcome(grade: Pick<GradeResult, 'score' | 'severity'>): LanguageOutcome {
  return { score: grade.score, severity: grade.severity };
}

/** A timed-out or skipped minigame counts as a wrong answer. */
export const FAILED_OUTCOME: LanguageOutcome = { score: 0, severity: 'major' };
