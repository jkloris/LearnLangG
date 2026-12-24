import type { Rng } from '../shared/rng.js';

/**
 * A solo dungeon crawl played with a deck of cards: rooms of face-up cards,
 * monsters to fight, weapons that wear out, potions that heal. Every card is
 * played by answering a question about it (its word); a card whose answer
 * the player doesn't know works against them. Pure: every move returns a new
 * state. Nothing here knows the language or the theme.
 *
 * Two classic rule sets: Scoundrel (Zach Gage and Kurt Bieg) and Donsol
 * (John Eternal). In Donsol the diamonds are shields that block on their own
 * and break; two potions in a row heal nothing; every card of a room is played.
 */

export type CardRole = 'monster' | 'weapon' | 'potion';

export interface PlayingCard {
  /** Unique in the deck, e.g. `pik-12`. */
  readonly id: string;
  readonly suit: string;
  /** The printed rank: 2–10, 11 Jack … 14 Ace, 15 Joker. */
  readonly rank: number;
  /** What it counts in the game (Donsol counts faces differently). */
  readonly value: number;
  readonly role: CardRole;
}

/** The rank of a joker; its suit is {@link JOKER_SUIT}. */
export const JOKER_RANK = 15;
export const JOKER_SUIT = 'joker';

/** A suit of the deck and the ranks it brings. */
export interface SuitSpec {
  readonly id: string;
  readonly role: CardRole;
  readonly ranks: readonly number[];
}

export type DungeonRules =
  | {
      readonly variant: 'scoundrel';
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
  | {
      /**
       * Every card of a room is played. Shields block by themselves and break
       * on a monster as strong as their last block or stronger. A potion right
       * after another heals nothing. A room can be fled unless the last one
       * was, or once its monsters are gone; its cards are shuffled back.
       */
      readonly variant: 'donsol';
      readonly health: number;
      readonly roomSize: number;
    };

export type DungeonVariant = DungeonRules['variant'];

export const SCOUNDREL_RULES: DungeonRules = {
  variant: 'scoundrel',
  health: 20,
  roomSize: 4,
  playsPerRoom: 3,
  potionsPerRoom: 1,
  weaponStrict: true,
};

export const DONSOL_RULES: DungeonRules = { variant: 'donsol', health: 21, roomSize: 4 };

export const DUNGEON_RULES: Readonly<Record<DungeonVariant, DungeonRules>> = {
  scoundrel: SCOUNDREL_RULES,
  donsol: DONSOL_RULES,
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
  /** Donsol: the last card played was a potion (the next one makes sick). */
  readonly drank: boolean;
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
  | {
      readonly kind: 'fight';
      readonly damage: number;
      readonly withWeapon: boolean;
      /** Donsol: the shield broke on this monster (full damage). */
      readonly broke?: boolean;
    }
  | { readonly kind: 'equip' }
  | { readonly kind: 'heal'; readonly amount: number }
  /** A potion beyond the room's limit (Donsol: right after another): no effect. */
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

/** Every card of the suits, counting its rank. */
export function buildDeck(suits: readonly SuitSpec[]): PlayingCard[] {
  return suits.flatMap((s) =>
    s.ranks.map((rank) => ({ id: `${s.id}-${rank}`, suit: s.id, rank, value: rank, role: s.role })),
  );
}

/** Donsol's monster faces: Jack 11, Queen 13, King 15, Ace 17. */
const DONSOL_MONSTER_FACES: Readonly<Record<number, number>> = { 11: 11, 12: 13, 13: 15, 14: 17 };

/**
 * The deck a variant plays with, from a full deck's suits. Scoundrel drops
 * the red faces and aces. Donsol keeps all, counts red faces 11 and monster
 * faces 11/13/15/17, and adds two jokers (monsters of 21).
 */
export function variantDeck(suits: readonly SuitSpec[], variant: DungeonVariant): PlayingCard[] {
  const all = buildDeck(suits);
  if (variant === 'scoundrel') return all.filter((c) => c.role === 'monster' || c.rank <= 10);
  const jokers = [1, 2].map((n): PlayingCard => ({
    id: `${JOKER_SUIT}-${n}`,
    suit: JOKER_SUIT,
    rank: JOKER_RANK,
    value: 21,
    role: 'monster',
  }));
  const value = (c: PlayingCard): number =>
    c.rank <= 10 ? c.rank : c.role === 'monster' ? (DONSOL_MONSTER_FACES[c.rank] ?? c.rank) : 11;
  return [...all.map((c) => ({ ...c, value: value(c) })), ...jokers];
}

/** A shuffled dungeon with its first room dealt. */
export function newDungeon(
  cards: readonly PlayingCard[],
  rng: Rng,
  rules: DungeonRules = SCOUNDREL_RULES,
): DungeonState {
  return deal({
    rules,
    deck: rng.shuffle(cards),
    room: [],
    health: rules.health,
    weapon: undefined,
    played: 0,
    potionsUsed: 0,
    drank: false,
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

/**
 * Whether the room can be fled now. Scoundrel: untouched and the last one
 * wasn't. Donsol: the last one wasn't, or no monster is left in it. Either
 * way more cards must wait in the deck.
 */
export function canAvoid(state: DungeonState): boolean {
  if (state.status !== 'playing' || state.deck.length === 0) return false;
  if (state.rules.variant === 'donsol') {
    return !state.avoidedLast || !state.room.some((c) => c.role === 'monster');
  }
  return state.played === 0 && !state.avoidedLast;
}

/**
 * The room's cards go back and a new room is dealt: under the deck
 * (Scoundrel) or shuffled into it (Donsol).
 */
export function avoidRoom(state: DungeonState, rng: Rng): DungeonResult {
  if (state.status !== 'playing') return { ok: false, error: 'over' };
  if (!canAvoid(state)) return { ok: false, error: 'cannotAvoid' };
  const back = [...state.deck, ...state.room];
  const deck = state.rules.variant === 'donsol' ? rng.shuffle(back) : back;
  return { ok: true, state: deal({ ...state, deck, room: [], avoidedLast: true }) };
}

/**
 * Whether the equipped weapon still works against this monster. A Donsol
 * shield that doesn't would break on it.
 */
export function weaponWorks(state: DungeonState, monster: PlayingCard): boolean {
  const w = state.weapon;
  if (!w) return false;
  const last = w.slain.at(-1);
  if (!last) return true;
  const strict = state.rules.variant === 'donsol' || state.rules.weaponStrict;
  return strict ? monster.value < last.value : monster.value <= last.value;
}

/** Whether the player chooses to use the weapon (Scoundrel) or it blocks by itself (Donsol). */
export function weaponIsChosen(rules: DungeonRules): boolean {
  return rules.variant === 'scoundrel';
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
  const donsol = state.rules.variant === 'donsol';
  const fights = choice.known && card.role === 'monster';
  // Donsol: a shield always blocks (or breaks); Scoundrel: the player chooses.
  const useWeapon = fights && (donsol ? !!state.weapon : choice.useWeapon === true);
  const breaks = useWeapon && donsol && !weaponWorks(state, card);
  if (useWeapon && !donsol && !weaponWorks(state, card)) return { ok: false, error: 'weaponBlunt' };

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
    drank: false,
    lastPotion: 0,
  };
  let effect: PlayEffect;

  if (card.role === 'monster') {
    const blocks = useWeapon && !breaks;
    const damage = blocks ? Math.max(0, card.value - (state.weapon?.card.value ?? 0)) : card.value;
    if (breaks) {
      next = { ...next, weapon: undefined };
    } else if (blocks && state.weapon) {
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
    effect = !choice.known
      ? { kind: 'lost' }
      : breaks
        ? { kind: 'fight', damage, withWeapon: false, broke: true }
        : { kind: 'fight', damage, withWeapon: useWeapon };
  } else if (!choice.known) {
    // A spilt potion isn't drunk: it leaves Donsol's sickness as it was.
    if (card.role === 'potion') next = { ...next, drank: state.drank };
    effect = { kind: 'lost' };
  } else if (card.role === 'weapon') {
    next = { ...next, weapon: { card, slain: [] } };
    effect = { kind: 'equip' };
  } else if (
    next.rules.variant === 'donsol' ? state.drank : next.potionsUsed >= next.rules.potionsPerRoom
  ) {
    // Donsol: still sick from the last potion, and this one keeps it so.
    next = { ...next, drank: donsol };
    effect = { kind: 'wasted' };
  } else {
    const amount = Math.min(card.value, next.rules.health - next.health);
    next = {
      ...next,
      health: next.health + amount,
      potionsUsed: next.potionsUsed + 1,
      drank: true,
      lastPotion: card.value,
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
  const done =
    lastRoom || state.rules.variant === 'donsol'
      ? state.room.length === 0
      : state.played >= state.rules.playsPerRoom;
  if (!done) return state;
  const clean = state.roomFights > 0 && state.roomDamage === 0;
  const stats: DungeonStats = {
    ...state.stats,
    rooms: state.stats.rooms + 1,
    cleanRooms: state.stats.cleanRooms + (clean ? 1 : 0),
  };
  if (lastRoom) return { ...state, stats, status: 'won' };
  return deal({ ...state, stats, avoidedLast: false });
}

/**
 * The final score: health left when the dungeon is won (Scoundrel: plus the
 * last potion if it was drunk at full health), else health minus every
 * monster left.
 */
export function dungeonScore(state: DungeonState): number {
  if (state.status === 'won') {
    const full = state.rules.variant === 'scoundrel' && state.health === state.rules.health;
    return state.health + (full ? state.lastPotion : 0);
  }
  const left = [...state.deck, ...state.room]
    .filter((c) => c.role === 'monster')
    .reduce((sum, c) => sum + c.value, 0);
  return Math.min(0, state.health) - left;
}

/** Cards still in the dungeon (deck and room). */
export function cardsLeft(state: DungeonState): number {
  return state.deck.length + state.room.length;
}
