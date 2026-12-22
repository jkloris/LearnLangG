import type { Rng } from '../shared/rng.js';
import type { LanguageProfile } from '../language/profile.js';
import { matchText } from '../language/word-matcher.js';
import { DEFAULT_MASTERY, type MasteryConfig } from '../learner/learner-model.js';
import type { CardState, ItemRating, Scheduler } from '../learner/scheduler.js';
import {
  cardClass,
  parseBase,
  parseTarget,
  type BaseSide,
  type CardClass,
  type CardGrammar,
  type CustomCard,
  type TargetSide,
} from './custom.js';

/**
 * Asking about custom cards: which card comes up (weak ones more often), the
 * question in either direction, grading, and each card's memory per
 * direction (independent of the app's own words).
 */

/** `toTarget`: base side shown, target side answered (English → German). */
export const DIRECTIONS = ['toTarget', 'fromTarget'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const ANSWER_MODES = ['choose', 'type', 'self'] as const;
export type AnswerMode = (typeof ANSWER_MODES)[number];

/** A custom card read for asking. */
export interface StudyCard {
  readonly card: CustomCard;
  readonly target: TargetSide;
  readonly base: BaseSide;
  readonly cls: CardClass;
}

export function studyCard(card: CustomCard, grammar: CardGrammar, verbMarker = 'to '): StudyCard {
  const target = parseTarget(card.target, grammar);
  const base = parseBase(card.base, card.target, grammar);
  return { card, target, base, cls: cardClass(base, verbMarker) };
}

/** What a question shows, and the back of the card after answering. */
export function prompt(card: StudyCard, direction: Direction): string {
  return direction === 'toTarget' ? card.base.meaning : card.target.display;
}

export function solution(card: StudyCard, direction: Direction): string {
  if (direction === 'fromTarget') return card.base.meaning;
  const article = card.base.articles.join('/');
  return article ? `${article} ${card.target.display}` : card.target.display;
}

// ------------------------------------------------------------------ grading

export type CardVerdict =
  | { readonly kind: 'right' }
  /** Right word with a small slip: a typo, a missing article. */
  | { readonly kind: 'minor'; readonly slip: 'typo' | 'article' }
  /** Another card's answer for the same meaning: neither right nor wrong. */
  | { readonly kind: 'synonym'; readonly other: StudyCard }
  | { readonly kind: 'wrong' };

/**
 * Grades a typed target-language answer. The article is needed when the card
 * names one (missing: minor; wrong: wrong). `others` are the cards in play,
 * checked for a synonym when the answer doesn't fit this card.
 */
export function gradeTyped(
  profile: LanguageProfile,
  card: StudyCard,
  typed: string,
  others: readonly StudyCard[] = [],
): CardVerdict {
  const verdict = gradeAgainst(profile, card, typed);
  if (verdict.kind !== 'wrong') return verdict;
  const meaning = norm(card.base.meaning);
  const other = others.find(
    (o) =>
      o.card.id !== card.card.id &&
      norm(o.base.meaning) === meaning &&
      gradeAgainst(profile, o, typed).kind !== 'wrong',
  );
  return other ? { kind: 'synonym', other } : verdict;
}

/**
 * The article is checked on its own (a wrong one is never a typo), then the
 * word. A card that names no article accepts the word with or without one.
 */
function gradeAgainst(profile: LanguageProfile, card: StudyCard, typed: string): CardVerdict {
  const words = typed.trim().split(/\s+/u);
  const first = (words[0] ?? '').toLowerCase();
  const known = new Set([
    ...card.base.articles,
    ...Object.values(profile.gender?.articles ?? {}),
    ...(profile.gender?.pluralArticle ? [profile.gender.pluralArticle] : []),
  ]);
  const article = words.length > 1 && known.has(first) ? first : undefined;
  const word = article === undefined ? typed : words.slice(1).join(' ');
  const match =
    bestMatch(profile, word, card.target.answers) ??
    (article === undefined ? undefined : bestMatch(profile, typed, card.target.answers));
  if (match === undefined) return { kind: 'wrong' };
  const needs = card.base.articles;
  if (needs.length > 0) {
    if (article === undefined) return { kind: 'minor', slip: 'article' };
    if (!needs.includes(article)) return { kind: 'wrong' };
  }
  return match === 'typo' ? { kind: 'minor', slip: 'typo' } : { kind: 'right' };
}

function bestMatch(
  profile: LanguageProfile,
  typed: string,
  answers: readonly string[],
): 'exact' | 'diacritics' | 'typo' | undefined {
  let best: 'exact' | 'diacritics' | 'typo' | undefined;
  for (const a of answers) {
    const m = matchText(profile, typed, a);
    if (m === 'exact') return m;
    if (m === 'diacritics' || (m === 'typo' && best === undefined)) best = m;
  }
  return best;
}

function norm(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ').trim();
}

/** The memory rating an answer gives the card (synonyms leave it alone). */
export function ratingOf(verdict: CardVerdict): ItemRating | undefined {
  switch (verdict.kind) {
    case 'right':
      return 'good';
    case 'minor':
      return 'hard';
    case 'wrong':
      return 'again';
    case 'synonym':
      return undefined;
    default: {
      const exhaustive: never = verdict;
      return exhaustive;
    }
  }
}

/**
 * Up to `count` options for a choice question: the right one and others of
 * the same word class (fewer options rather than another class), never one
 * with the same meaning (both would be right).
 */
export function chooseOptions(
  card: StudyCard,
  direction: Direction,
  pool: readonly StudyCard[],
  rng: Rng,
  count = 4,
): string[] {
  const right = solution(card, direction);
  const meaning = norm(card.base.meaning);
  const fits = (o: StudyCard) =>
    o.card.id !== card.card.id &&
    norm(o.base.meaning) !== meaning &&
    norm(solution(o, direction)) !== norm(right);
  const same = rng.shuffle(pool.filter((o) => fits(o) && o.cls === card.cls));
  // Other word classes only when the class has no other card at all.
  const others = same.length > 0 ? same : rng.shuffle(pool.filter(fits));
  const wrong: string[] = [];
  for (const o of others) {
    const text = solution(o, direction);
    if (!wrong.some((w) => norm(w) === norm(text))) wrong.push(text);
    if (wrong.length >= count - 1) break;
  }
  return rng.shuffle([right, ...wrong]);
}

// ------------------------------------------------------------------ memory

/** Memory per card and direction: `cardId|direction` → spaced-repetition card. */
export type CardMemory = Readonly<Record<string, CardState>>;

export const memoryKey = (cardId: string, direction: Direction): string => `${cardId}|${direction}`;

/** The memory after an answer (unchanged for a synonym). */
export function remember(
  memory: CardMemory,
  scheduler: Scheduler,
  cardId: string,
  direction: Direction,
  rating: ItemRating | undefined,
  now: number,
): CardMemory {
  if (rating === undefined) return memory;
  const key = memoryKey(cardId, direction);
  const card = scheduler.review(memory[key] ?? scheduler.newCard(now), rating, now);
  return { ...memory, [key]: card };
}

/** 0..1, the same measure as the app's words: recall now × consolidation. */
export function cardMastery(
  memory: CardMemory,
  scheduler: Scheduler,
  cardId: string,
  direction: Direction,
  now: number,
  config: MasteryConfig = DEFAULT_MASTERY,
): number {
  const card = memory[memoryKey(cardId, direction)];
  if (!card || card.state === 'new') return 0;
  const consolidation = Math.min(1, card.stability / config.stabilityTargetDays);
  return Math.min(1, Math.max(0, scheduler.retrievability(card, now) * consolidation));
}

/**
 * Picks `count` cards, weaker ones more likely (weight = floor + 1 − mastery),
 * without repeats while the pool lasts.
 */
export function drawCards<T>(
  pool: readonly T[],
  mastery: (card: T) => number,
  count: number,
  rng: Rng,
  floor = 0.15,
): T[] {
  const out: T[] = [];
  let left = [...pool];
  while (out.length < count && pool.length > 0) {
    if (left.length === 0) left = [...pool];
    const weights = left.map((c) => floor + 1 - Math.min(1, Math.max(0, mastery(c))));
    let roll = rng.next() * weights.reduce((s, w) => s + w, 0);
    let index = weights.findIndex((w) => (roll -= w) < 0);
    if (index < 0) index = left.length - 1;
    out.push(left[index] as T);
    left = left.filter((_, i) => i !== index);
  }
  return out;
}
