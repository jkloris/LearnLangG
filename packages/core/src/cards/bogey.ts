import type { Rng } from '../shared/rng.js';
import { buildDeck, type PlayingCard, type SuitSpec } from './dungeon.js';

/**
 * The Bogey (Katharine Turner): a patience against a dummy. The table holds
 * up to twelve columns, each of one suit and built downwards (ranks may be
 * skipped; any card starts a new column). The player holds five cards: each
 * may be played, discarded or kept. Then the Bogey plays the next card of the
 * deck, and the player picks where it goes; if it fits nowhere, the game is
 * lost. Play every card to win; fewer columns is the better win. Ranks
 * compare by value: King highest, Ace lowest.
 *
 * With word cards, a card of the hand is played by answering its word; an
 * unknown one is discarded. Discarding needs no answer, and the Bogey's card
 * has no word. Pure: every move returns a new state.
 */

export interface BogeyRules {
  readonly handSize: number;
  readonly maxColumns: number;
}

export const BOGEY_RULES: BogeyRules = { handSize: 5, maxColumns: 12 };

/** A column of the table, or a new one. */
export type BogeyTarget = number | 'new';

export interface BogeyStats {
  readonly answers: number;
  readonly known: number;
  readonly streak: number;
  readonly bestStreak: number;
  /** Cards the player put on the table (the Bogey's not counted). */
  readonly placed: number;
  readonly discarded: number;
  readonly turns: number;
}

export type BogeyStatus = 'playing' | 'won' | 'lost';

export interface BogeyState {
  readonly rules: BogeyRules;
  /** The talon, top first. */
  readonly deck: readonly PlayingCard[];
  readonly hand: readonly PlayingCard[];
  readonly discard: readonly PlayingCard[];
  /** Top card first; the last card is the one to build on. */
  readonly columns: readonly (readonly PlayingCard[])[];
  /** The Bogey's card, waiting for the player to place it. */
  readonly bogey: PlayingCard | undefined;
  readonly status: BogeyStatus;
  readonly stats: BogeyStats;
}

export type BogeyError = 'over' | 'notInHand' | 'cannotPlace' | 'bogeyWaiting' | 'noBogey';

export type BogeyResult =
  | { readonly ok: true; readonly state: BogeyState }
  | { readonly ok: false; readonly error: BogeyError };

const NO_STATS: BogeyStats = {
  answers: 0,
  known: 0,
  streak: 0,
  bestStreak: 0,
  placed: 0,
  discarded: 0,
  turns: 0,
};

/** The deck from a full deck's suits: the Ace (rank 14) counts lowest, 1. */
export function bogeyDeck(suits: readonly SuitSpec[]): PlayingCard[] {
  return buildDeck(suits).map((c) => (c.rank === 14 ? { ...c, value: 1 } : c));
}

/** A shuffled game with the first hand dealt. */
export function newBogey(
  cards: readonly PlayingCard[],
  rng: Rng,
  rules: BogeyRules = BOGEY_RULES,
): BogeyState {
  return refill(
    {
      rules,
      deck: rng.shuffle(cards),
      hand: [],
      discard: [],
      columns: [],
      bogey: undefined,
      status: 'playing',
      stats: NO_STATS,
    },
    rng,
  );
}

/** Whether a card may go on a column (same suit, lower) or start a new one. */
export function canPlace(state: BogeyState, card: PlayingCard, target: BogeyTarget): boolean {
  if (target === 'new') return state.columns.length < state.rules.maxColumns;
  const end = state.columns[target]?.at(-1);
  return !!end && end.suit === card.suit && card.value < end.value;
}

/** Where a card may go: columns first, then a new column. */
export function placesFor(state: BogeyState, card: PlayingCard): BogeyTarget[] {
  const targets: BogeyTarget[] = state.columns.flatMap((_, i) =>
    canPlace(state, card, i) ? [i] : [],
  );
  if (canPlace(state, card, 'new')) targets.push('new');
  return targets;
}

function put(
  columns: readonly (readonly PlayingCard[])[],
  card: PlayingCard,
  target: BogeyTarget,
): (readonly PlayingCard[])[] {
  return target === 'new'
    ? [...columns, [card]]
    : columns.map((col, i) => (i === target ? [...col, card] : col));
}

/** Draws one card, shuffling the discards into a new talon when it runs out. */
function draw(state: BogeyState, rng: Rng): { state: BogeyState; card: PlayingCard | undefined } {
  let s = state;
  if (s.deck.length === 0 && s.discard.length > 0) {
    s = { ...s, deck: rng.shuffle(s.discard), discard: [] };
  }
  const [card, ...deck] = s.deck;
  return { state: { ...s, deck }, card };
}

function refill(state: BogeyState, rng: Rng): BogeyState {
  let s = state;
  while (s.hand.length < s.rules.handSize) {
    const d = draw(s, rng);
    if (!d.card) break;
    s = { ...d.state, hand: [...d.state.hand, d.card] };
  }
  return settle(s);
}

/** Won once every card is on the table. */
function settle(state: BogeyState): BogeyState {
  const empty =
    state.deck.length === 0 &&
    state.discard.length === 0 &&
    state.hand.length === 0 &&
    !state.bogey;
  return empty && state.status === 'playing' ? { ...state, status: 'won' } : state;
}

/**
 * Plays a card of the hand after answering its word: a known card goes to the
 * target, an unknown one to the discards.
 */
export function playFromHand(
  state: BogeyState,
  cardId: string,
  target: BogeyTarget,
  known: boolean,
): BogeyResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  if (state.bogey) return { ok: false, error: 'bogeyWaiting' };
  const card = state.hand.find((c) => c.id === cardId);
  if (!card) return { ok: false, error: 'notInHand' };
  if (!canPlace(state, card, target)) return { ok: false, error: 'cannotPlace' };
  const streak = known ? state.stats.streak + 1 : 0;
  const stats: BogeyStats = {
    ...state.stats,
    answers: state.stats.answers + 1,
    known: state.stats.known + (known ? 1 : 0),
    streak,
    bestStreak: Math.max(state.stats.bestStreak, streak),
    placed: state.stats.placed + (known ? 1 : 0),
    discarded: state.stats.discarded + (known ? 0 : 1),
  };
  const hand = state.hand.filter((c) => c !== card);
  const next: BogeyState = known
    ? { ...state, hand, columns: put(state.columns, card, target), stats }
    : { ...state, hand, discard: [...state.discard, card], stats };
  return { ok: true, state: settle(next) };
}

/** Discards a card of the hand (no answer needed). */
export function discardCard(state: BogeyState, cardId: string): BogeyResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  if (state.bogey) return { ok: false, error: 'bogeyWaiting' };
  const card = state.hand.find((c) => c.id === cardId);
  if (!card) return { ok: false, error: 'notInHand' };
  return {
    ok: true,
    state: {
      ...state,
      hand: state.hand.filter((c) => c !== card),
      discard: [...state.discard, card],
      stats: { ...state.stats, discarded: state.stats.discarded + 1 },
    },
  };
}

/**
 * Ends the player's turn: the Bogey turns up the next card. It is lost if
 * the card fits nowhere. With no card left to turn up, the hand is refilled
 * (from nothing: the player plays on with what they hold).
 */
export function endTurn(state: BogeyState, rng: Rng): BogeyResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  if (state.bogey) return { ok: false, error: 'bogeyWaiting' };
  const turned = { ...state, stats: { ...state.stats, turns: state.stats.turns + 1 } };
  const d = draw(turned, rng);
  if (!d.card) return { ok: true, state: refill(d.state, rng) };
  const s = { ...d.state, bogey: d.card };
  if (placesFor(s, d.card).length === 0) return { ok: true, state: { ...s, status: 'lost' } };
  return { ok: true, state: s };
}

/** Places the Bogey's card, then the hand is refilled for the next turn. */
export function placeBogey(state: BogeyState, target: BogeyTarget, rng: Rng): BogeyResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  const card = state.bogey;
  if (!card) return { ok: false, error: 'noBogey' };
  if (!canPlace(state, card, target)) return { ok: false, error: 'cannotPlace' };
  return {
    ok: true,
    state: refill({ ...state, bogey: undefined, columns: put(state.columns, card, target) }, rng),
  };
}

/** Cards on the table. */
export function bogeyTableCount(state: BogeyState): number {
  return state.columns.reduce((n, col) => n + col.length, 0);
}
