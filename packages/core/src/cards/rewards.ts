import type { DungeonState } from './dungeon.js';

/**
 * What the card game costs and pays. A game costs money (more as the zoo
 * grows). It earns points (rooms, clean rooms, perfect kills, answer streaks,
 * a win), and the points turn into Jetons by their square root: playing well
 * pays more, but a strong player doesn't earn ten times what a learner does.
 * Learning pays too (cards reaching mastery), and the first game of the day.
 * Tuned by simulation so a pack takes about five games for a typical player.
 */
export interface CardEconomy {
  /** Entry fee = feeBase + feePerParcel × parcels owned. */
  readonly feeBase: number;
  readonly feePerParcel: number;
  /** Share of the fee paid back for a won game. */
  readonly winRefund: number;
  readonly points: {
    readonly room: number;
    readonly cleanRoom: number;
    readonly perfectKill: number;
    /** Per full run of `streakLength` right answers. */
    readonly streak: number;
    readonly win: number;
    /** Points per health left after a win. */
    readonly health: number;
  };
  readonly streakLength: number;
  /** The first game of the day pays this once it finishes `dailyRooms` rooms. */
  readonly daily: number;
  readonly dailyRooms: number;
  /** A card and direction reaching this mastery counts towards a learning Jeton. */
  readonly milestoneMastery: number;
  /** One Jeton per this many cards reaching the mark. */
  readonly milestoneEvery: number;
  readonly packPrice: number;
  /** The first packs are free (a starter: early games pay little). */
  readonly freePacks: number;
  /** Jetons back for an item already owned. */
  readonly duplicateRefund: number;
}

export const DEFAULT_CARD_ECONOMY: CardEconomy = {
  feeBase: 0,
  feePerParcel: 10,
  winRefund: 0.5,
  points: { room: 1, cleanRoom: 2, perfectKill: 1, streak: 3, win: 10, health: 1 },
  streakLength: 10,
  daily: 2,
  dailyRooms: 5,
  milestoneMastery: 0.5,
  milestoneEvery: 5,
  packPrice: 25,
  freePacks: 1,
  duplicateRefund: 2,
};

/** What the next pack costs, given how many were opened. */
export function packPrice(opened: number, economy: CardEconomy = DEFAULT_CARD_ECONOMY): number {
  return opened < economy.freePacks ? 0 : economy.packPrice;
}

export function entryFee(parcels: number, economy: CardEconomy = DEFAULT_CARD_ECONOMY): number {
  return economy.feeBase + economy.feePerParcel * parcels;
}

export type PointReason = 'room' | 'cleanRoom' | 'perfectKill' | 'streak' | 'win' | 'health';

export interface PointLine {
  readonly reason: PointReason;
  readonly count: number;
  readonly points: number;
}

export interface GameReward {
  readonly lines: readonly PointLine[];
  readonly points: number;
  /** ⌊√points⌋. */
  readonly fromPoints: number;
  readonly daily: number;
  readonly learning: number;
  readonly jetons: number;
}

export interface RewardContext {
  readonly firstToday: boolean;
  /** Full runs of right answers in the game (see `streakRuns`). */
  readonly streaks: number;
  /** Cards (per direction) that had reached the mastery mark before and after the game. */
  readonly learntBefore: number;
  readonly learntAfter: number;
}

/** The Jetons a finished game pays, with the points behind them. */
export function gameReward(
  state: DungeonState,
  context: RewardContext,
  economy: CardEconomy = DEFAULT_CARD_ECONOMY,
): GameReward {
  const s = state.stats;
  const pts = economy.points;
  const lines: PointLine[] = [];
  const add = (reason: PointReason, count: number, each: number) => {
    if (count > 0 && each > 0) lines.push({ reason, count, points: count * each });
  };
  add('room', s.rooms, pts.room);
  add('cleanRoom', s.cleanRooms, pts.cleanRoom);
  add('perfectKill', s.perfectKills, pts.perfectKill);
  add('streak', context.streaks, pts.streak);
  if (state.status === 'won') {
    add('win', 1, pts.win);
    add('health', state.health, pts.health);
  }
  const points = lines.reduce((sum, l) => sum + l.points, 0);
  const fromPoints = Math.floor(Math.sqrt(points));
  const daily =
    context.firstToday && (state.status === 'won' || s.rooms >= economy.dailyRooms)
      ? economy.daily
      : 0;
  const every = economy.milestoneEvery;
  const learning = Math.max(
    0,
    Math.floor(context.learntAfter / every) - Math.floor(context.learntBefore / every),
  );
  return { lines, points, fromPoints, daily, learning, jetons: fromPoints + daily + learning };
}

/** Counts full runs of `length` right answers in a sequence of answers. */
export function streakRuns(answers: readonly boolean[], length: number): number {
  let run = 0;
  let runs = 0;
  for (const known of answers) {
    run = known ? run + 1 : 0;
    if (run === length) {
      runs++;
      run = 0;
    }
  }
  return runs;
}
