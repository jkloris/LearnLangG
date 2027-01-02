import { z } from 'zod';
import { DEFENCE_TACTICS, SIEGE_PHASES, SIEGE_PLANS } from './schema.js';

/**
 * The castle's whole state: plain JSON (a save is the state itself),
 * including the RNG, so the same state and actions always give the same
 * result. Learner knowledge is not here: it is replayed from the answer log.
 */

const KeySchema = z.string().regex(/^-?\d+,-?\d+$/u);
const IdSchema = z.string().min(1);
const AmountsSchema = z.record(IdSchema, z.number().int().nonnegative());
const TextSchema = z.record(IdSchema, z.string());

export const PlacedBuildingSchema = z.strictObject({
  id: IdSchema,
  /** Ordered with a small slip: finished at the end of the turn. */
  site: z.boolean().optional(),
  damaged: z.boolean().optional(),
  /** A producer's chosen city (a city id); otherwise the closest connected one. */
  route: IdSchema.optional(),
  /** Level 2 or 3; the first is not written. */
  level: z.number().int().min(2).max(3).optional(),
  /** Paused by the player: it neither works nor eats. */
  off: z.boolean().optional(),
  /** The forest is used up: the producer waits until half of it is back. */
  rest: z.boolean().optional(),
});
export type PlacedBuilding = z.infer<typeof PlacedBuildingSchema>;

export const TileStateSchema = z.strictObject({
  type: IdSchema,
  rot: z.number().int().min(0).max(3),
  land: IdSchema,
  /** Raid damage to the walls: 0 intact, 1 damaged, 2 broken (3: a fortress's broken). */
  wall: z.number().int().min(0).max(3),
  /** Buildings by plot id. */
  buildings: z.record(IdSchema, PlacedBuildingSchema),
  /** How far the land is used up, of its `wear.stock`. */
  wear: z.number().int().nonnegative().optional(),
});
export type TileState = z.infer<typeof TileStateSchema>;

export const HandTileSchema = z.strictObject({
  type: IdSchema,
  rot: z.number().int().min(0).max(3),
  land: IdSchema,
});
export type HandTile = z.infer<typeof HandTileSchema>;

export const CitySchema = z.strictObject({
  id: IdSchema,
  /** Order of founding: older cities win ties and keep their id when cities merge. */
  founded: z.number().int().nonnegative(),
  goods: AmountsSchema,
  role: IdSchema.optional(),
  /** The building ("x,y|plot") that works on when there is no food, as marked by the player. */
  vital: IdSchema.optional(),
  /** Without food since the last income: only this building works. */
  hungry: IdSchema.optional(),
});
export type City = z.infer<typeof CitySchema>;

export const GroupSchema = z.strictObject({
  id: z.number().int().positive(),
  at: KeySchema,
  /** Soldiers by unit id. */
  units: AmountsSchema,
  moved: z.boolean(),
});
export type Group = z.infer<typeof GroupSchema>;

export const EnemySchema = z.strictObject({
  id: z.number().int().positive(),
  at: KeySchema,
  strength: z.number().int().nonnegative(),
  initial: z.number().int().positive(),
  /** A tile of the target city. */
  target: KeySchema,
  /** The announcement and the rival's letter, as read when it set out. */
  text: TextSchema,
  letter: TextSchema,
});
export type Enemy = z.infer<typeof EnemySchema>;

const TacticSchema = z.enum([...DEFENCE_TACTICS, 'stand']);

/** A raid before a defended city, fought over several turns (castle/siege.ts). */
export const SiegeSchema = z.strictObject({
  enemy: z.number().int().positive(),
  /** Where the raiders stand: the wall tile, or the empty spot before a gap. */
  at: KeySchema,
  /** The city tile behind a gap. */
  into: KeySchema.optional(),
  phase: z.enum(SIEGE_PHASES),
  plan: z.enum(SIEGE_PLANS),
  /** Turns fought in this phase. */
  turns: z.number().int().nonnegative(),
  /** Raiders when it began. */
  start: z.number().int().positive(),
  /** This turn's order (`stand`: misunderstood, they hold their position). */
  order: z
    .strictObject({ tactic: TacticSchema, said: z.enum(['ok', 'minor', 'major']) })
    .optional(),
  /** The turns fought, newest first. */
  log: z.array(
    z.strictObject({
      phase: z.enum(SIEGE_PHASES),
      plan: z.enum(SIEGE_PLANS),
      tactic: TacticSchema,
      lostOurs: z.number().int().nonnegative(),
      lostFoe: z.number().int().nonnegative(),
    }),
  ),
});
export type Siege = z.infer<typeof SiegeSchema>;

/** An order said with a small slip: carried out at the end of the turn. */
export const DelayedOrderSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('build'), at: KeySchema, plot: IdSchema, building: IdSchema }),
  z.strictObject({ kind: z.literal('repair'), at: KeySchema, plot: IdSchema }),
  z.strictObject({ kind: z.literal('wall'), at: KeySchema }),
  z.strictObject({ kind: z.literal('recruit'), at: KeySchema, unit: IdSchema }),
  z.strictObject({ kind: z.literal('role'), city: IdSchema, role: IdSchema }),
  z.strictObject({ kind: z.literal('upgrade'), at: KeySchema, plot: IdSchema }),
  z.strictObject({
    kind: z.literal('goods'),
    to: IdSchema,
    good: IdSchema,
    amount: z.number().int().positive(),
  }),
]);
export type DelayedOrder = z.infer<typeof DelayedOrderSchema>;

export const BATTLE_KINDS = ['field', 'city', 'attack', 'siege'] as const;

/** A battle waiting to be fought (they come one after another after End turn). */
export const PendingBattleSchema = z.strictObject({
  kind: z.enum(BATTLE_KINDS),
  enemy: z.number().int().positive().optional(),
  group: z.number().int().positive().optional(),
  at: KeySchema.optional(),
  viaGap: z.boolean().optional(),
});
export type PendingBattle = z.infer<typeof PendingBattleSchema>;

export const BattleRoundSchema = z.strictObject({
  /** How much harder our side hit (1 = no bonus). */
  multiplier: z.number(),
  lostOurs: z.number().int().nonnegative(),
  lostFoe: z.number().int().nonnegative(),
  /** The archers' volley before round 1. */
  volley: z.boolean().optional(),
  /** The rest of the fight after the answered rounds. */
  rest: z.boolean().optional(),
});

export const BattleSchema = z.strictObject({
  kind: z.enum(BATTLE_KINDS),
  enemy: z.number().int().positive().optional(),
  /** Our groups in it (an expedition fights as group 0). */
  groups: z.array(z.number().int().nonnegative()),
  at: KeySchema.optional(),
  viaGap: z.boolean().optional(),
  castle: IdSchema.optional(),
  ours: z.number().int().nonnegative(),
  foe: z.number().int().nonnegative(),
  oursStart: z.number().int().nonnegative(),
  foeStart: z.number().int().nonnegative(),
  ourPower: z.number().positive(),
  foePower: z.number().positive(),
  /** Defence bonuses that applied (for the report). */
  bonus: z.number(),
  rounds: z.array(BattleRoundSchema),
  /** Answered rounds so far (the first three open with a German task). */
  round: z.number().int().nonnegative(),
  result: z.enum(['won', 'lost']).optional(),
  /** Raiders walked through a gap that only archers guarded. */
  gapLost: z.boolean().optional(),
});
export type Battle = z.infer<typeof BattleSchema>;

export const ExpeditionSchema = z.strictObject({
  castle: IdSchema,
  units: AmountsSchema,
  /** Steps along the castle's path; at its end the siege begins. */
  step: z.number().int().nonnegative(),
  atWalls: z.boolean(),
  /** Turns until it is home again (after a victory). */
  back: z.number().int().nonnegative().optional(),
});
export type Expedition = z.infer<typeof ExpeditionSchema>;

/** What happened this turn, for the chronicle. */
export const TurnNotesSchema = z.strictObject({
  placed: z.number().int().nonnegative(),
  citiesClosed: z.number().int().nonnegative(),
  roadsClosed: z.number().int().nonnegative(),
  built: z.array(IdSchema),
  won: z.number().int().nonnegative(),
  lost: z.number().int().nonnegative(),
  raid: z.number().int().min(0).max(3).optional(),
  taken: IdSchema.optional(),
});
export type TurnNotes = z.infer<typeof TurnNotesSchema>;

/** One line of last turn's production report (rendered by the app). */
export const FlowSchema = z.strictObject({
  kind: IdSchema,
  city: IdSchema.optional(),
  good: IdSchema.optional(),
  amount: z.number().int().optional(),
  building: IdSchema.optional(),
  count: z.number().int().optional(),
});
export type Flow = z.infer<typeof FlowSchema>;

export const CastleStateSchema = z.strictObject({
  version: z.literal(1),
  rngState: z.number().int(),
  turn: z.number().int().positive(),
  /** Actions used this turn, and extra ones earned by practice. */
  used: z.number().int().nonnegative(),
  extra: z.number().int().nonnegative(),
  tiles: z.record(KeySchema, TileStateSchema),
  /** City segment node "x,y|i" → city id. */
  cityOf: z.record(IdSchema, IdSchema),
  cities: z.record(IdSchema, CitySchema),
  /** Gold and knowledge. */
  treasury: AmountsSchema,
  hand: z.array(HandTileSchema),
  handMax: z.number().int().positive(),
  /** Tiles to choose from (a perfect tile test, a choice token). */
  offer: z.array(HandTileSchema),
  /** A full hand plus the new tile: the player drops one. */
  overflow: z.array(HandTileSchema),
  tokens: z.strictObject({
    reroll: z.number().int().nonnegative(),
    choose: z.number().int().nonnegative(),
    move: z.number().int().nonnegative(),
  }),
  /** City gaps that already earned a move token for facing a deadlocked spot. */
  deadlocks: z.array(IdSchema),
  groups: z.array(GroupSchema),
  enemies: z.array(EnemySchema),
  sieges: z.array(SiegeSchema).default([]),
  delayed: z.array(DelayedOrderSchema),
  pending: z.array(PendingBattleSchema),
  battle: BattleSchema.optional(),
  /** Victory rewards still to choose. */
  rewards: z.number().int().nonnegative(),
  /** Eras reached (pack.eras); 0 before the first. */
  era: z.number().int().nonnegative().default(0),
  quietUntil: z.number().int().nonnegative(),
  nextRaid: z.number().int().nonnegative(),
  nextId: z.number().int().positive(),
  /** Per land with a hand harvest: error-free harvests, producer open, refresher due. */
  harvest: z.record(
    IdSchema,
    z.strictObject({
      clean: z.number().int().nonnegative(),
      open: z.boolean(),
      refresh: z.number().int().nonnegative(),
    }),
  ),
  /** Buildings unlocked for good (by their words, or standing already). */
  unlocked: z.array(IdSchema).default([]),
  /** Lots sold (+) or bought (−) lately, by good: they move its price. */
  market: z.record(IdSchema, z.number().int()).default({}),
  rival: z.strictObject({
    castles: z.record(
      IdSchema,
      z.strictObject({
        garrison: z.number().int().nonnegative(),
        taken: z.boolean(),
        scouted: z.boolean(),
      }),
    ),
    expedition: ExpeditionSchema.optional(),
  }),
  notes: TurnNotesSchema,
  /** Newest first: the chronicle in the Präteritum (target and base language). */
  chronicle: z.array(TextSchema),
  /** Last income's report. */
  flows: z.array(FlowSchema),
});
export type CastleState = z.infer<typeof CastleStateSchema>;

export const emptyNotes = (): TurnNotes => ({
  placed: 0,
  citiesClosed: 0,
  roadsClosed: 0,
  built: [],
  won: 0,
  lost: 0,
});
