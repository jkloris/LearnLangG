import { z } from 'zod';
import { dayIndex, MS_PER_DAY } from '../shared/clock.js';
import { ErrorCodeSchema, type ErrorCode } from '../language/grading.js';
import type { ItemId } from '../language/ids.js';
import type { ItemIndex } from '../language/item-index.js';
import type { AnswerRecord } from './answer-record.js';
import { errorsForItem } from './answer-record.js';
import { DEFAULT_RATING_POLICY, rateItem, type RatingPolicy } from './rating.js';
import {
  CardStateSchema,
  ItemRatingSchema,
  type CardState,
  type ItemRating,
  type Scheduler,
} from './scheduler.js';
import { observe, observeConcepts, type DayBuckets } from './weakness-stats.js';

export const ItemProgressSchema = z.strictObject({
  card: CardStateSchema,
  reviews: z.number().int().nonnegative(),
  /** Number of answers with at least one error on this item. */
  errorCount: z.number().int().nonnegative(),
  errorsByCode: z.partialRecord(ErrorCodeSchema, z.number().int().nonnegative()),
  lastSeen: z.number(),
  lastRating: ItemRatingSchema,
  /** Short-term practice credit at `lastSeen` (fades; see `MasteryConfig`). */
  boost: z.number().nonnegative(),
  /**
   * What mastery a wrong answer left standing, from `floorAt` on (it fades;
   * see `MasteryConfig`), and the day of the last drop.
   */
  floor: z.number().min(0).max(1),
  floorAt: z.number(),
  dropDay: z.number().int().optional(),
});
export type ItemProgress = z.infer<typeof ItemProgressSchema>;

const CountsSchema = z.tuple([z.number().nonnegative(), z.number().nonnegative()]);

export const LearnerSnapshotSchema = z.strictObject({
  version: z.literal(1),
  items: z.record(z.string(), ItemProgressSchema),
  /** weakness key → day index → [attempts, errors] */
  stats: z.record(z.string(), z.record(z.string(), CountsSchema)),
  recordCount: z.number().int().nonnegative(),
  lastTimestamp: z.number(),
});
export type LearnerSnapshot = z.infer<typeof LearnerSnapshotSchema>;

export interface MasteryConfig {
  /** Stability (days) at which an item counts as fully consolidated. */
  readonly stabilityTargetDays: number;
  /**
   * Short-term credit per right answer ("hard" gives half), added to mastery.
   * FSRS doesn't raise stability for answers on the same day, so without it
   * practice in one sitting would not show.
   */
  readonly boostStep: number;
  /** The most short-term credit an item can hold. */
  readonly boostCap: number;
  /** Hours for the short-term credit to fade to half. */
  readonly boostHalfLifeHours: number;
  /**
   * The most a wrong answer takes off an item's mastery, once per day. Only the
   * shown mastery is spared: the card lapses as FSRS says, so the word still
   * comes back soon.
   */
  readonly maxDrop: number;
  /** Days for the mastery a drop left standing to fade to half without a right answer. */
  readonly floorHalfLifeDays: number;
}

export const DEFAULT_MASTERY: MasteryConfig = {
  stabilityTargetDays: 21,
  boostStep: 0.08,
  boostCap: 0.3,
  boostHalfLifeHours: 24,
  maxDrop: 0.15,
  floorHalfLifeDays: 7,
};

/**
 * Whether practising an item now raises its mastery: `grows` (its memory card
 * gains), `little` (only the short-term credit does), `later` (the credit is
 * full: it grows again at `growsAt`), or `full` (nothing left to gain).
 */
export interface GrowthOutlook {
  readonly kind: 'grows' | 'little' | 'later' | 'full';
  readonly growsAt: number;
}

/** From here on an item counts as fully learnt (`GrowthOutlook`). */
const FULL_MASTERY = 0.97;

const BOOST_SHARE: Readonly<Record<ItemRating, number>> = {
  again: 0,
  hard: 0.5,
  good: 1,
  easy: 1,
};

export interface LearnerModelDeps {
  readonly items: ItemIndex;
  readonly scheduler: Scheduler;
  readonly ratingPolicy?: RatingPolicy;
  readonly mastery?: MasteryConfig;
}

/**
 * Per-item spaced-repetition state plus weakness statistics, derived only from
 * answer records. `apply` is deterministic, so replaying the answer log always
 * rebuilds the same model; snapshots are a cache, not the source of truth.
 */
export class LearnerModel {
  private readonly progressById = new Map<ItemId, ItemProgress>();
  private readonly stats = new Map<string, Map<number, [number, number]>>();
  private recordCount = 0;
  private lastTimestamp = 0;

  constructor(
    private readonly deps: LearnerModelDeps,
    snapshot?: LearnerSnapshot,
  ) {
    if (snapshot) this.restore(snapshot);
  }

  static replay(records: Iterable<AnswerRecord>, deps: LearnerModelDeps): LearnerModel {
    const model = new LearnerModel(deps);
    const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
    for (const record of sorted) model.apply(record);
    return model;
  }

  apply(record: AnswerRecord): void {
    if (record.timestamp < this.lastTimestamp) {
      throw new Error(
        `answer record "${record.id}" is older than the last applied record; replay in order`,
      );
    }
    const policy = this.deps.ratingPolicy ?? DEFAULT_RATING_POLICY;
    const day = dayIndex(record.timestamp);

    let known = 0;
    for (const id of new Set(record.itemIds)) {
      const item = this.deps.items.get(id);
      // Another game's word, or content removed from the pack: no card here.
      if (!item) continue;
      known++;

      const prev = this.progressById.get(id);
      if (record.declared === true) {
        this.progressById.set(id, this.declaredKnown(prev, record.timestamp));
        continue;
      }
      const rating = rateItem(record, id, policy);
      const card = this.deps.scheduler.review(
        prev?.card ?? this.deps.scheduler.newCard(record.timestamp),
        rating,
        record.timestamp,
      );
      const errors = errorsForItem(record, id);
      const errorsByCode: Partial<Record<ErrorCode, number>> = { ...prev?.errorsByCode };
      for (const e of errors) errorsByCode[e.code] = (errorsByCode[e.code] ?? 0) + 1;

      this.progressById.set(id, {
        card,
        reviews: (prev?.reviews ?? 0) + 1,
        errorCount: (prev?.errorCount ?? 0) + (errors.length > 0 ? 1 : 0),
        errorsByCode,
        lastSeen: record.timestamp,
        lastRating: rating,
        boost: this.nextBoost(prev, rating, record.timestamp),
        ...this.nextFloor(prev, rating, record.timestamp),
      });

      for (const { key, failed } of observe(record, item)) this.bump(key, day, failed);
    }
    // Grammar-only answers (tables, fixed-choice sentences), and answers about
    // words this pack doesn't have (another game's), still count for their
    // concepts: grammar is shared between games.
    if (known === 0 && record.declared !== true) {
      for (const { key, failed } of observeConcepts(record)) this.bump(key, day, failed);
    }

    this.recordCount++;
    this.lastTimestamp = record.timestamp;
  }

  progress(id: ItemId): ItemProgress | undefined {
    return this.progressById.get(id);
  }

  isSeen(id: ItemId): boolean {
    return this.progressById.has(id);
  }

  seenItemIds(): ItemId[] {
    return [...this.progressById.keys()];
  }

  retrievability(id: ItemId, now: number): number {
    const card: CardState | undefined = this.progressById.get(id)?.card;
    return card ? this.deps.scheduler.retrievability(card, now) : 0;
  }

  /**
   * 0..1: recall probability now × how consolidated the memory is, plus a
   * fading short-term credit for recent right answers. Stability matters so a
   * word seen once an hour ago doesn't count as mastered; the credit lets
   * practice in one sitting show. After a wrong answer a fading floor keeps
   * one mistake from undoing weeks of practice.
   */
  mastery(id: ItemId, now: number): number {
    const p = this.progressById.get(id);
    return p ? this.masteryAt(p, now) : 0;
  }

  /** Whether practising the item now helps, and when it grows again. */
  outlook(id: ItemId, now: number): GrowthOutlook {
    const growsAt = (dayIndex(now) + 1) * MS_PER_DAY;
    const p = this.progressById.get(id);
    if (p && this.masteryAt(p, now) >= FULL_MASTERY) return { kind: 'full', growsAt };
    // FSRS raises stability once per (UTC) day.
    if (!p || dayIndex(p.lastSeen) < dayIndex(now)) return { kind: 'grows', growsAt: now };
    const room = this.config.boostCap - this.boostAt(p, now);
    return { kind: room > this.config.boostStep / 4 ? 'little' : 'later', growsAt };
  }

  /**
   * How many days of practice (one right answer a day for each item, from
   * today) until the items average `min`: 0 if they do now or after today's
   * answer, undefined if not within `limit` days.
   */
  daysToReach(ids: readonly ItemId[], min: number, now: number, limit = 60): number | undefined {
    if (ids.length === 0 || this.masteryOf(ids, now) >= min) return 0;
    let items = ids.map((id) => this.progressById.get(id));
    for (let day = 0; day <= limit; day++) {
      const at = now + day * MS_PER_DAY;
      items = items.map((p) => this.afterRightAnswer(p, at));
      const mean = items.reduce((sum, p) => sum + (p ? this.masteryAt(p, at) : 0), 0) / ids.length;
      if (mean >= min) return day;
    }
    return undefined;
  }

  /** The item's progress if it were answered right at `at` (nothing is recorded). */
  private afterRightAnswer(prev: ItemProgress | undefined, at: number): ItemProgress {
    return {
      card: this.deps.scheduler.review(prev?.card ?? this.deps.scheduler.newCard(at), 'good', at),
      reviews: (prev?.reviews ?? 0) + 1,
      errorCount: prev?.errorCount ?? 0,
      errorsByCode: prev?.errorsByCode ?? {},
      lastSeen: at,
      lastRating: 'good',
      boost: this.nextBoost(prev, 'good', at),
      ...this.nextFloor(prev, 'good', at),
    };
  }

  private masteryAt(p: ItemProgress, now: number): number {
    if (p.card.state === 'new') return 0;
    const consolidation = Math.min(1, p.card.stability / this.config.stabilityTargetDays);
    const recall = this.deps.scheduler.retrievability(p.card, now) * consolidation;
    const days = Math.max(0, now - p.floorAt) / MS_PER_DAY;
    const floor = p.floor * 0.5 ** (days / this.config.floorHalfLifeDays);
    return Math.min(1, Math.max(0, Math.max(recall, floor) + this.boostAt(p, now)));
  }

  /** Mean mastery over a set of items (unseen items count as 0). Empty set → 0. */
  masteryOf(ids: readonly ItemId[], now: number): number {
    if (ids.length === 0) return 0;
    return ids.reduce((sum, id) => sum + this.mastery(id, now), 0) / ids.length;
  }

  weaknessBuckets(): ReadonlyMap<string, DayBuckets> {
    return this.stats;
  }

  get appliedRecords(): number {
    return this.recordCount;
  }

  snapshot(): LearnerSnapshot {
    const items: Record<string, ItemProgress> = {};
    for (const [id, p] of this.progressById) items[id] = cloneProgress(p);
    const stats: Record<string, Record<string, [number, number]>> = {};
    for (const [key, days] of this.stats) {
      const out: Record<string, [number, number]> = {};
      for (const [day, counts] of days) out[String(day)] = [counts[0], counts[1]];
      stats[key] = out;
    }
    return {
      version: 1,
      items,
      stats,
      recordCount: this.recordCount,
      lastTimestamp: this.lastTimestamp,
    };
  }

  private restore(snapshot: LearnerSnapshot): void {
    const parsed = LearnerSnapshotSchema.parse(snapshot);
    for (const [id, p] of Object.entries(parsed.items)) {
      this.progressById.set(id as ItemId, cloneProgress(p));
    }
    for (const [key, days] of Object.entries(parsed.stats)) {
      const map = new Map<number, [number, number]>();
      for (const [day, counts] of Object.entries(days))
        map.set(Number(day), [counts[0], counts[1]]);
      this.stats.set(key, map);
    }
    this.recordCount = parsed.recordCount;
    this.lastTimestamp = parsed.lastTimestamp;
  }

  /**
   * A word the learner says they know: a memory card as after several good
   * reviews (stability twice the mastery target), so mastery is about 1 and it
   * fades slowly. Wrong answers later bring it down as usual.
   */
  private declaredKnown(prev: ItemProgress | undefined, now: number): ItemProgress {
    const target = this.config.stabilityTargetDays;
    const stability = Math.max(prev?.card.stability ?? 0, target * 2);
    const card: CardState = {
      ...(prev?.card ?? this.deps.scheduler.newCard(now)),
      state: 'review',
      stability,
      difficulty: Math.min(prev?.card.difficulty ?? 3, 3),
      scheduledDays: Math.round(stability),
      learningSteps: 0,
      due: now + Math.round(stability) * 86_400_000,
      lastReview: now,
      reps: (prev?.card.reps ?? 0) + 1,
    };
    return {
      card,
      reviews: (prev?.reviews ?? 0) + 1,
      // No longer a weak word: the learner says the old mistakes are behind them.
      errorCount: 0,
      errorsByCode: { ...prev?.errorsByCode },
      lastSeen: now,
      lastRating: 'easy',
      boost: 0,
      floor: 0,
      floorAt: now,
    };
  }

  private get config(): MasteryConfig {
    return this.deps.mastery ?? DEFAULT_MASTERY;
  }

  /** The short-term credit left at `now`: it halves every `boostHalfLifeHours`. */
  private boostAt(p: ItemProgress, now: number): number {
    const hours = Math.max(0, now - p.lastSeen) / 3_600_000;
    return p.boost * 0.5 ** (hours / this.config.boostHalfLifeHours);
  }

  /** A wrong answer clears the credit; a right one adds to what is left of it. */
  private nextBoost(prev: ItemProgress | undefined, rating: ItemRating, now: number): number {
    if (rating === 'again') return 0;
    const left = prev ? this.boostAt(prev, now) : 0;
    return Math.min(this.config.boostCap, left + this.config.boostStep * BOOST_SHARE[rating]);
  }

  /**
   * A wrong answer lowers mastery by `maxDrop` at most, once a day; a right
   * one keeps what stood after the last drop from fading.
   */
  private nextFloor(
    prev: ItemProgress | undefined,
    rating: ItemRating,
    now: number,
  ): Pick<ItemProgress, 'floor' | 'floorAt' | 'dropDay'> {
    const day = dayIndex(now);
    const dropDay = prev?.dropDay;
    if (rating === 'again' && dropDay !== day) {
      const shown = prev ? this.masteryAt(prev, now) : 0;
      return { floor: Math.max(0, shown - this.config.maxDrop), floorAt: now, dropDay: day };
    }
    return {
      floor: prev?.floor ?? 0,
      floorAt: now,
      ...(dropDay !== undefined ? { dropDay } : {}),
    };
  }

  private bump(key: string, day: number, failed: boolean): void {
    let days = this.stats.get(key);
    if (!days) {
      days = new Map();
      this.stats.set(key, days);
    }
    const counts = days.get(day) ?? [0, 0];
    days.set(day, [counts[0] + 1, counts[1] + (failed ? 1 : 0)]);
  }
}

function cloneProgress(p: ItemProgress): ItemProgress {
  return { ...p, card: { ...p.card }, errorsByCode: { ...p.errorsByCode } };
}
