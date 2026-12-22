import type { Rng } from '../shared/rng.js';

/**
 * A solo dungeon crawl played with a deck of cards: rooms of face-up cards,
 * monsters to fight, weapons that wear out, potions that heal. Every card is
 * played by answering a question about it (its word); a card whose answer
 * the player doesn't know works against them. Pure: every move returns a new
 * state. Nothing here knows the language or the theme.
 */

export type CardRole = 'monster' | 'weapon' | 'potion';

export interface PlayingCard {
  /** Unique in the deck, e.g. `pik-12`. */
  readonly id: string;
  readonly suit: string;
  readonly rank: number;
  readonly role: CardRole;
}

/** A suit of the deck and the ranks it brings. */
export interface SuitSpec {
  readonly id: string;
  readonly role: CardRole;
  readonly ranks: readonly number[];
}

export interface DungeonRules {
  readonly health: number;
  /** Cards face up in a room. */
  readonly roomSize: number;
  /** Cards played before the next room is dealt (the rest stays). */
  readonly playsPerRoom: number;
  /** Potions that heal per room; further ones are wasted. */
  readonly potionsPerRoom: number;
  /** A used weapon only kills monsters weaker than its last kill (`strict`) or no stronger. */
  readonly weaponStrict: boolean;
}

export const DEFAULT_DUNGEON_RULES: DungeonRules = {
  health: 20,
  roomSize: 4,
  playsPerRoom: 3,
  potionsPerRoom: 1,
  weaponStrict: true,
};

export interface Weapon {
  readonly card: PlayingCard;
  /** Monsters killed with it, oldest first. */
  readonly slain: readonly PlayingCard[];
}

/** Counts the rewards are computed from. */
export interface DungeonStats {
  readonly rooms: number;
  /** Rooms finished without losing health while fighting at least one monster. */
  readonly cleanRooms: number;
  /** Monsters killed with a weapon for no damage. */
  readonly perfectKills: number;
  readonly answers: number;
  readonly known: number;
  readonly streak: number;
  readonly bestStreak: number;
  /** Health lost and healed over the game. */
  readonly damage: number;
  readonly healed: number;
}

export type DungeonStatus = 'playing' | 'won' | 'lost';

export interface DungeonState {
  readonly rules: DungeonRules;
  /** Face down, top first. */
  readonly deck: readonly PlayingCard[];
  readonly room: readonly PlayingCard[];
  readonly health: number;
  readonly weapon: Weapon | undefined;
  /** Cards played in this room. */
  readonly played: number;
  readonly potionsUsed: number;
  readonly roomDamage: number;
  readonly roomFights: number;
  /** The last room was avoided: this one can't be. */
  readonly avoidedLast: boolean;
  readonly status: DungeonStatus;
  /** The last card played was a potion that healed this much (for the score). */
  readonly lastPotion: number;
  readonly stats: DungeonStats;
}

export type PlayEffect =
  | { readonly kind: 'fight'; readonly damage: number; readonly withWeapon: boolean }
  | { readonly kind: 'equip' }
  | { readonly kind: 'heal'; readonly amount: number }
  /** A potion beyond the room's limit: no effect. */
  | { readonly kind: 'wasted' }
  /** The answer was wrong: a weapon or potion is lost; monsters are fought barehanded. */
  | { readonly kind: 'lost' };

export type DungeonError =
  | 'over'
  | 'notInRoom'
  | 'cannotAvoid'
  /** The weapon can't be used against this monster (it is too strong for it). */
  | 'weaponBlunt';

export type DungeonResult =
  | { readonly ok: true; readonly state: DungeonState; readonly effect?: PlayEffect }
  | { readonly ok: false; readonly error: DungeonError };

const NO_STATS: DungeonStats = {
  rooms: 0,
  cleanRooms: 0,
  perfectKills: 0,
  answers: 0,
  known: 0,
  streak: 0,
  bestStreak: 0,
  damage: 0,
  healed: 0,
};

export function buildDeck(suits: readonly SuitSpec[]): PlayingCard[] {
  return suits.flatMap((s) =>
    s.ranks.map((rank) => ({ id: `${s.id}-${rank}`, suit: s.id, rank, role: s.role })),
  );
}

/** A shuffled dungeon with its first room dealt. */
export function newDungeon(
  cards: readonly PlayingCard[],
  rng: Rng,
  rules: DungeonRules = DEFAULT_DUNGEON_RULES,
): DungeonState {
  return deal({
    rules,
    deck: rng.shuffle(cards),
    room: [],
    health: rules.health,
    weapon: undefined,
    played: 0,
    potionsUsed: 0,
    roomDamage: 0,
    roomFights: 0,
    avoidedLast: false,
    status: 'playing',
    lastPotion: 0,
    stats: NO_STATS,
  });
}

/** Fills the room from the deck and starts it afresh. */
function deal(state: DungeonState): DungeonState {
  const need = Math.max(0, state.rules.roomSize - state.room.length);
  return {
    ...state,
    room: [...state.room, ...state.deck.slice(0, need)],
    deck: state.deck.slice(need),
    played: 0,
    potionsUsed: 0,
    roomDamage: 0,
    roomFights: 0,
  };
}

/** Whether the room can be avoided now: untouched, the last one wasn't, and more cards wait. */
export function canAvoid(state: DungeonState): boolean {
  return (
    state.status === 'playing' && state.played === 0 && !state.avoidedLast && state.deck.length > 0
  );
}

/** The whole room goes under the deck and a new one is dealt. */
export function avoidRoom(state: DungeonState): DungeonResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  if (!canAvoid(state)) return { ok: false, error: 'cannotAvoid' };
  return {
    ok: true,
    state: deal({ ...state, deck: [...state.deck, ...state.room], room: [], avoidedLast: true }),
  };
}

/** Whether the equipped weapon still works against a monster of this rank. */
export function weaponWorks(state: DungeonState, monster: PlayingCard): boolean {
  const w = state.weapon;
  if (!w) return false;
  const last = w.slain.at(-1);
  if (!last) return true;
  return state.rules.weaponStrict ? monster.rank < last.rank : monster.rank <= last.rank;
}

export interface PlayChoice {
  /** The player answered the card's question right. */
  readonly known: boolean;
  /** Fight a monster with the weapon (ignored for other cards). */
  readonly useWeapon?: boolean;
}

/**
 * Plays a card of the room. A known card works as usual; an unknown weapon or
 * potion is lost and an unknown monster is fought barehanded.
 */
export function playCard(state: DungeonState, cardId: string, choice: PlayChoice): DungeonResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  const card = state.room.find((c) => c.id === cardId);
  if (!card) return { ok: false, error: 'notInRoom' };
  const useWeapon = choice.known && choice.useWeapon === true && card.role === 'monster';
  if (useWeapon && !weaponWorks(state, card)) return { ok: false, error: 'weaponBlunt' };

  const streak = choice.known ? state.stats.streak + 1 : 0;
  let stats: DungeonStats = {
    ...state.stats,
    answers: state.stats.answers + 1,
    known: state.stats.known + (choice.known ? 1 : 0),
    streak,
    bestStreak: Math.max(state.stats.bestStreak, streak),
  };
  let next: DungeonState = {
    ...state,
    room: state.room.filter((c) => c !== card),
    played: state.played + 1,
    avoidedLast: false,
    lastPotion: 0,
  };
  let effect: PlayEffect;

  if (card.role === 'monster') {
    const damage = useWeapon ? Math.max(0, card.rank - (state.weapon?.card.rank ?? 0)) : card.rank;
    if (useWeapon && state.weapon) {
      next = { ...next, weapon: { ...state.weapon, slain: [...state.weapon.slain, card] } };
      if (damage === 0) stats = { ...stats, perfectKills: stats.perfectKills + 1 };
    }
    next = {
      ...next,
      health: next.health - damage,
      roomDamage: next.roomDamage + damage,
      roomFights: next.roomFights + 1,
    };
    stats = { ...stats, damage: stats.damage + damage };
    effect = choice.known ? { kind: 'fight', damage, withWeapon: useWeapon } : { kind: 'lost' };
  } else if (!choice.known) {
    effect = { kind: 'lost' };
  } else if (card.role === 'weapon') {
    next = { ...next, weapon: { card, slain: [] } };
    effect = { kind: 'equip' };
  } else if (next.potionsUsed >= next.rules.potionsPerRoom) {
    effect = { kind: 'wasted' };
  } else {
    const amount = Math.min(card.rank, next.rules.health - next.health);
    next = {
      ...next,
      health: next.health + amount,
      potionsUsed: next.potionsUsed + 1,
      lastPotion: card.rank,
    };
    stats = { ...stats, healed: stats.healed + amount };
    effect = { kind: 'heal', amount };
  }

  next = { ...next, stats };
  if (next.health <= 0) return { ok: true, state: { ...next, status: 'lost' }, effect };
  return { ok: true, state: afterPlay(next), effect };
}

/** Ends the room when enough cards were played; the dungeon is won when every card is. */
function afterPlay(state: DungeonState): DungeonState {
  const lastRoom = state.deck.length === 0;
  if (lastRoom ? state.room.length > 0 : state.played < state.rules.playsPerRoom) return state;
  const clean = state.roomFights > 0 && state.roomDamage === 0;
  const stats: DungeonStats = {
    ...state.stats,
    rooms: state.stats.rooms + 1,
    cleanRooms: state.stats.cleanRooms + (clean ? 1 : 0),
  };
  if (lastRoom) return { ...state, stats, status: 'won' };
  return deal({ ...state, stats });
}

/**
 * The final score: health left when the dungeon is won (plus the last potion
 * if it was drunk at full health), else health minus every monster left.
 */
export function dungeonScore(state: DungeonState): number {
  if (state.status === 'won') {
    return state.health + (state.health === state.rules.health ? state.lastPotion : 0);
  }
  const left = [...state.deck, ...state.room]
    .filter((c) => c.role === 'monster')
    .reduce((sum, c) => sum + c.rank, 0);
  return Math.min(0, state.health) - left;
}

/** Cards still in the dungeon (deck and room). */
export function cardsLeft(state: DungeonState): number {
  return state.deck.length + state.room.length;
}
