import type { Rng } from '../shared/rng.js';
import type { Exercise, ExerciseRegistry, LanguageEnv } from '../language/exercise.js';
import type { GradeResult } from '../language/grading.js';
import type { ExerciseTypeId, ItemId } from '../language/ids.js';
import type { LanguageOutcome } from './state.js';

export interface MinigameConfig {
  /** Difficulty = base + span × mastery of the item. */
  readonly difficultyBase: number;
  readonly difficultySpan: number;
  /** Time limit = maxMs − (maxMs − minMs) × difficulty. */
  readonly maxMs: number;
  readonly minMs: number;
  /** Relative weights of the single-word exercise types (unsupported ones are left out). */
  readonly typeWeights: Readonly<Record<string, number>>;
  /** Chance that a placement quiz is a grammar sentence featuring the word, if one exists. */
  readonly drillShare: number;
  /** From this mastery on, placing something needs no quiz (the word is known). */
  readonly skipMastery: number;
  /** Chance of a preposition quiz when furnishing with a well-known word. */
  readonly placementShare: number;
  /**
   * Multiple choice (recognising a word) only below this mastery: once a word
   * has been seen, the player types it instead of picking it.
   */
  readonly recognitionBelow: number;
}

export const DEFAULT_MINIGAME: MinigameConfig = {
  // Start at A2/B1: even new words get a mid-level exercise.
  difficultyBase: 0.45,
  difficultySpan: 0.5,
  maxMs: 45_000,
  minMs: 20_000,
  typeWeights: { 'word-choice': 1, 'article-picker': 0.6, 'translate-word': 1.2, 'word-form': 1.2 },
  drillShare: 0.4,
  skipMastery: 0.5,
  placementShare: 0.35,
  recognitionBelow: 0.2,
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

/**
 * Exercise type for an item, weighted by `config.typeWeights` and never the
 * one used last time for this item (`avoid`) unless nothing else fits.
 * Undefined if no single-word exercise fits.
 */
export function chooseExerciseType(
  itemId: ItemId,
  env: LanguageEnv,
  registry: ExerciseRegistry,
  rng: Rng,
  config = DEFAULT_MINIGAME,
  avoid?: ExerciseTypeId,
): ExerciseTypeId | undefined {
  const item = env.items.get(itemId);
  if (!item) return undefined;
  const supported = registry
    .supporting(item, env)
    .map((t) => t.id)
    .filter((id) => (config.typeWeights[id] ?? 0) > 0);
  const pool = supported.length > 1 ? supported.filter((id) => id !== avoid) : supported;
  const total = pool.reduce((s, id) => s + (config.typeWeights[id] ?? 0), 0);
  let roll = rng.next() * total;
  return pool.find((id) => (roll -= config.typeWeights[id] ?? 0) < 0) ?? pool.at(-1);
}

/** What the simulation needs to know about a graded answer. */
export function languageOutcome(grade: Pick<GradeResult, 'score' | 'severity'>): LanguageOutcome {
  return { score: grade.score, severity: grade.severity };
}

/** A timed-out or skipped minigame counts as a wrong answer. */
export const FAILED_OUTCOME: LanguageOutcome = { score: 0, severity: 'major' };
