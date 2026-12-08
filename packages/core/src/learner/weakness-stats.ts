import type { ConceptId } from '../language/ids.js';
import type { LearningItem } from '../language/items.js';
import { errorsForItem, type AnswerRecord } from './answer-record.js';

/**
 * Weakness statistics are kept per key:
 * - `concept:<id>`              e.g. concept:grammar.gender
 * - `topic:<name>`              e.g. topic:food
 * - `concept:<id>|topic:<name>` e.g. "gender of food nouns"
 */
export type WeaknessKind = 'concept' | 'topic' | 'combo';

export const conceptKey = (concept: ConceptId): string => `concept:${concept}`;
export const topicKey = (topic: string): string => `topic:${topic}`;
export const comboKey = (concept: ConceptId, topic: string): string =>
  `concept:${concept}|topic:${topic}`;

export interface ParsedWeaknessKey {
  readonly kind: WeaknessKind;
  readonly concept?: ConceptId;
  readonly topic?: string;
}

export function parseWeaknessKey(key: string): ParsedWeaknessKey {
  let concept: ConceptId | undefined;
  let topic: string | undefined;
  for (const part of key.split('|')) {
    if (part.startsWith('concept:')) concept = part.slice('concept:'.length) as ConceptId;
    else if (part.startsWith('topic:')) topic = part.slice('topic:'.length);
  }
  const kind: WeaknessKind =
    concept !== undefined && topic !== undefined
      ? 'combo'
      : concept !== undefined
        ? 'concept'
        : 'topic';
  return {
    kind,
    ...(concept !== undefined ? { concept } : {}),
    ...(topic !== undefined ? { topic } : {}),
  };
}

export interface Observation {
  readonly key: string;
  readonly failed: boolean;
}

/**
 * What one answer says about one item, per weakness key.
 * - topic keys fail on any error for the item;
 * - a concept fails if an error names it, or if it's intrinsic to the item
 *   (a grammar item's own concept) and the item had any error.
 */
export function observe(record: AnswerRecord, item: LearningItem): Observation[] {
  const errors = errorsForItem(record, item.id);
  const anyError = errors.length > 0;
  const errorConcepts = new Set(errors.flatMap((e) => e.concepts));
  const intrinsic = new Set(item.tags.concepts);
  const concepts = new Set<ConceptId>([...record.assessedConcepts, ...intrinsic, ...errorConcepts]);

  const out = new Map<string, boolean>();
  for (const topic of item.tags.topics) out.set(topicKey(topic), anyError);
  for (const concept of concepts) {
    const failed = errorConcepts.has(concept) || (intrinsic.has(concept) && anyError);
    out.set(conceptKey(concept), failed);
    for (const topic of item.tags.topics) out.set(comboKey(concept, topic), failed);
  }
  return [...out].map(([key, failed]) => ({ key, failed }));
}

/**
 * What an answer without items (a grammar table, a fixed-choice sentence)
 * says: each assessed or erred concept, failed if an error names it.
 */
export function observeConcepts(record: AnswerRecord): Observation[] {
  const errorConcepts = new Set(record.errors.flatMap((e) => e.concepts));
  const concepts = new Set<ConceptId>([...record.assessedConcepts, ...errorConcepts]);
  return [...concepts].map((c) => ({ key: conceptKey(c), failed: errorConcepts.has(c) }));
}

/** day index → [attempts, errors] */
export type DayBuckets = ReadonlyMap<number, readonly [number, number]>;

export interface WeaknessStatsConfig {
  /** Observations lose half their weight after this many days. */
  readonly halfLifeDays: number;
  /** Bayesian prior: assumed error rate before any evidence... */
  readonly priorErrorRate: number;
  /** ...worth this many attempts. */
  readonly priorWeight: number;
  /** Trend compares the last `recentDays` against the days before, back to `baselineDays`. */
  readonly recentDays: number;
  readonly baselineDays: number;
  /** Both trend windows need at least this many attempts, else trend is null. */
  readonly minTrendAttempts: number;
}

export const DEFAULT_WEAKNESS_STATS: WeaknessStatsConfig = {
  halfLifeDays: 14,
  priorErrorRate: 0.2,
  priorWeight: 2,
  recentDays: 7,
  baselineDays: 28,
  minTrendAttempts: 3,
};

export interface ConceptWeakness extends ParsedWeaknessKey {
  readonly key: string;
  /** Raw (undecayed) counts. */
  readonly attempts: number;
  readonly errors: number;
  /** Decay-weighted, prior-smoothed error rate (0..1). */
  readonly errorRate: number;
  /** Recent minus baseline raw error rate; negative = improving. Null if too little data. */
  readonly trend: number | null;
}

export function summarize(
  key: string,
  buckets: DayBuckets,
  nowDay: number,
  config: WeaknessStatsConfig = DEFAULT_WEAKNESS_STATS,
): ConceptWeakness {
  let attempts = 0;
  let errors = 0;
  let weightedAttempts = 0;
  let weightedErrors = 0;
  let recentA = 0;
  let recentE = 0;
  let baseA = 0;
  let baseE = 0;

  for (const [day, [a, e]] of buckets) {
    const age = Math.max(0, nowDay - day);
    const w = 0.5 ** (age / config.halfLifeDays);
    attempts += a;
    errors += e;
    weightedAttempts += w * a;
    weightedErrors += w * e;
    if (age < config.recentDays) {
      recentA += a;
      recentE += e;
    } else if (age < config.baselineDays) {
      baseA += a;
      baseE += e;
    }
  }

  const errorRate =
    (weightedErrors + config.priorErrorRate * config.priorWeight) /
    (weightedAttempts + config.priorWeight);
  const trend =
    recentA >= config.minTrendAttempts && baseA >= config.minTrendAttempts
      ? recentE / recentA - baseE / baseA
      : null;

  return { key, ...parseWeaknessKey(key), attempts, errors, errorRate, trend };
}
