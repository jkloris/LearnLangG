import { dayIndex, type Clock } from '../shared/clock.js';
import type { Rng } from '../shared/rng.js';
import type { ItemId } from '../language/ids.js';
import type { ItemIndex } from '../language/item-index.js';
import { cefrRank, type Cefr, type LearningItem } from '../language/items.js';
import type { AnswerContext } from './answer-record.js';
import type { LearnerModel } from './learner-model.js';
import {
  conceptKey,
  DEFAULT_WEAKNESS_STATS,
  summarize,
  topicKey,
  type ConceptWeakness,
  type WeaknessKind,
  type WeaknessStatsConfig,
} from './weakness-stats.js';

/** Relative share of due, weak and new items in a pick. Need not sum to 1. */
export interface Mix {
  readonly due: number;
  readonly weak: number;
  readonly new: number;
}

export interface WeaknessServiceConfig {
  readonly stats: WeaknessStatsConfig;
  /** Keys with fewer raw attempts are left out of weakness rankings. */
  readonly minAttempts: number;
  readonly defaultLimit: number;
  readonly mixByContext: Readonly<Record<AnswerContext, Mix>>;
}

export const DEFAULT_WEAKNESS_SERVICE: WeaknessServiceConfig = {
  stats: DEFAULT_WEAKNESS_STATS,
  minAttempts: 3,
  defaultLimit: 10,
  mixByContext: {
    academy: { due: 0.4, weak: 0.5, new: 0.1 },
    minigame: { due: 0.5, weak: 0.3, new: 0.2 },
    event: { due: 0.4, weak: 0.4, new: 0.2 },
    command: { due: 0.5, weak: 0.4, new: 0.1 },
    activity: { due: 0.4, weak: 0.5, new: 0.1 },
    cards: { due: 0.4, weak: 0.4, new: 0.2 },
  },
};

export interface PickOptions {
  readonly limit?: number;
  readonly mix?: Mix;
  /** Restrict to these items (e.g. the vocabulary of unlocked content). */
  readonly candidates?: readonly ItemId[];
}

export interface WeakestOptions {
  readonly kinds?: readonly WeaknessKind[];
  readonly minAttempts?: number;
}

export interface WeaknessServiceDeps {
  readonly model: LearnerModel;
  readonly items: ItemIndex;
  readonly clock: Clock;
  readonly rng: Rng;
  readonly config?: Partial<WeaknessServiceConfig>;
}

const ALL_KINDS: readonly WeaknessKind[] = ['concept', 'topic', 'combo'];

/** Cap on CEFR level for new items: difficulty 0..0.25 → A1, ..0.5 → A2, ..0.75 → B1, else B2. */
export function cefrCapFor(difficulty: number): Cefr {
  if (difficulty < 0.25) return 'A1';
  if (difficulty < 0.5) return 'A2';
  if (difficulty < 0.75) return 'B1';
  return 'B2';
}

/** Splits `limit` across the three buckets by largest remainder. */
export function allocate(limit: number, mix: Mix): [number, number, number] {
  const weights = [mix.due, mix.weak, mix.new].map((w) => Math.max(0, w));
  const total = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((w) => (total > 0 ? (limit * w) / total : limit / 3));
  const counts = shares.map((s) => Math.floor(s));
  let rest = limit - counts.reduce((a, b) => a + b, 0);
  const order = shares
    .map((s, i) => ({ i, frac: s - Math.floor(s) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    counts[i] = (counts[i] ?? 0) + 1;
    rest--;
  }
  return [counts[0] ?? 0, counts[1] ?? 0, counts[2] ?? 0];
}

export class WeaknessService {
  private readonly config: WeaknessServiceConfig;

  constructor(private readonly deps: WeaknessServiceDeps) {
    this.config = { ...DEFAULT_WEAKNESS_SERVICE, ...deps.config };
  }

  /** Seen items whose review is due, least likely to be recalled first. */
  getDueItems(limit: number, candidates?: ReadonlySet<ItemId>): ItemId[] {
    const now = this.deps.clock.now();
    const { model } = this.deps;
    return model
      .seenItemIds()
      .filter((id) => this.isCandidate(id, candidates))
      .filter((id) => (model.progress(id)?.card.due ?? Infinity) <= now)
      .map((id) => ({ id, r: model.retrievability(id, now) }))
      .sort((a, b) => a.r - b.r || compareIds(a.id, b.id))
      .slice(0, limit)
      .map((x) => x.id);
  }

  getWeakestConcepts(limit: number, options: WeakestOptions = {}): ConceptWeakness[] {
    const kinds = options.kinds ?? ALL_KINDS;
    const minAttempts = options.minAttempts ?? this.config.minAttempts;
    return this.summaries()
      .filter((s) => kinds.includes(s.kind) && s.attempts >= minAttempts)
      .sort((a, b) => b.errorRate - a.errorRate || b.attempts - a.attempts || compare(a.key, b.key))
      .slice(0, limit);
  }

  /**
   * Seen items with trouble (any error, or last rated again/hard), ranked by the
   * item's own smoothed error rate plus half the worst rate among its topics/concepts.
   */
  getWeakItems(limit: number, candidates?: ReadonlySet<ItemId>): ItemId[] {
    const { model, items } = this.deps;
    const { priorErrorRate, priorWeight } = this.config.stats;
    const byKey = new Map(
      this.summaries()
        .filter((s) => s.attempts >= this.config.minAttempts)
        .map((s) => [s.key, s.errorRate]),
    );

    return model
      .seenItemIds()
      .filter((id) => this.isCandidate(id, candidates))
      .flatMap((id) => {
        const p = model.progress(id);
        const item = items.get(id);
        if (!p || !item) return [];
        if (p.errorCount === 0 && p.lastRating !== 'again' && p.lastRating !== 'hard') return [];
        const own = (p.errorCount + priorErrorRate * priorWeight) / (p.reviews + priorWeight);
        const related = relatedKeys(item).map((k) => byKey.get(k) ?? 0);
        return [{ id, score: own + 0.5 * Math.max(0, ...related) }];
      })
      .sort((a, b) => b.score - a.score || compareIds(a.id, b.id))
      .slice(0, limit)
      .map((x) => x.id);
  }

  /** Unseen items up to the CEFR cap for `difficulty`, easiest levels first, shuffled within a level. */
  getNewItems(difficulty: number, candidates?: ReadonlySet<ItemId>): ItemId[] {
    const cap = cefrRank(cefrCapFor(difficulty));
    const fresh = this.deps.items
      .all()
      .filter(
        (i) =>
          this.isCandidate(i.id, candidates) &&
          !this.deps.model.isSeen(i.id) &&
          cefrRank(i.tags.cefr) <= cap,
      );
    return this.deps.rng
      .shuffle(fresh)
      .sort((a, b) => cefrRank(a.tags.cefr) - cefrRank(b.tags.cefr))
      .map((i) => i.id);
  }

  /**
   * Items to feature in a context: a mix of due, weak and new items. If one
   * bucket runs short, the others fill the gap. Result order is shuffled.
   */
  pickItemsForContext(
    context: AnswerContext,
    difficulty: number,
    options: PickOptions = {},
  ): ItemId[] {
    const limit = options.limit ?? this.config.defaultLimit;
    const mix = options.mix ?? this.config.mixByContext[context];
    const candidates = options.candidates ? new Set(options.candidates) : undefined;

    const due = this.getDueItems(Infinity, candidates);
    const weak = this.getWeakItems(Infinity, candidates);
    const fresh = this.getNewItems(difficulty, candidates);
    const buckets = [due, weak, fresh];
    const quotas = allocate(limit, mix);

    const picked = new Set<ItemId>();
    buckets.forEach((bucket, i) => {
      let quota = quotas[i] ?? 0;
      for (const id of bucket) {
        if (quota <= 0 || picked.size >= limit) break;
        if (!picked.has(id)) {
          picked.add(id);
          quota--;
        }
      }
    });
    for (const bucket of buckets) {
      for (const id of bucket) {
        if (picked.size >= limit) break;
        picked.add(id);
      }
    }
    return this.deps.rng.shuffle([...picked]);
  }

  private summaries(): ConceptWeakness[] {
    const nowDay = dayIndex(this.deps.clock.now());
    return [...this.deps.model.weaknessBuckets()].map(([key, buckets]) =>
      summarize(key, buckets, nowDay, this.config.stats),
    );
  }

  private isCandidate(id: ItemId, candidates: ReadonlySet<ItemId> | undefined): boolean {
    return candidates === undefined || candidates.has(id);
  }
}

function relatedKeys(item: LearningItem): string[] {
  return [...item.tags.topics.map(topicKey), ...item.tags.concepts.map(conceptKey)];
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareIds(a: ItemId, b: ItemId): number {
  return compare(a, b);
}
