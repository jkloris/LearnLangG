import { z } from 'zod';
import { SeveritySchema } from '../language/grading.js';
import { ItemIdSchema } from '../language/ids.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import { balanceOf } from './balance.js';
import { startLand } from './land.js';

const Int = z.number().int();
const NonNegInt = Int.nonnegative();
const Uid = z.string().min(1);
const CellSchema = z.strictObject({ x: NonNegInt, y: NonNegInt });

/** Result of the language part of an action (minigame or command). */
export const LanguageOutcomeSchema = z.strictObject({
  /** 0..1, from GradeResult.score */
  score: z.number().min(0).max(1),
  severity: SeveritySchema,
});
export type LanguageOutcome = z.infer<typeof LanguageOutcomeSchema>;

export const PRICE_LEVELS = ['low', 'normal', 'high'] as const;
export type PriceLevel = (typeof PRICE_LEVELS)[number];

export const StructureInstanceSchema = z.strictObject({
  uid: Uid,
  defId: z.string().min(1),
  x: NonNegInt,
  y: NonNegInt,
  /** Quality multiplier: 1 = base, up to 1 + minigame bonus. */
  quality: z.number().positive(),
  /** 0..100, decays daily, restored by staff. */
  condition: z.number().min(0).max(100),
  /** Chosen size of a resizable structure (else the definition's size). */
  w: Int.positive().optional(),
  h: Int.positive().optional(),
  /** Terrain id per cell, row by row (structures with a ground only). */
  ground: z.array(z.string().min(1)).optional(),
  /** Furnishings, at cells relative to the structure's corner. */
  items: z
    .array(z.strictObject({ defId: z.string().min(1), x: NonNegInt, y: NonNegInt }))
    .optional(),
  /** Upgrade level, 1 (as built) and up: everything it does works a bit better. */
  level: Int.min(1).optional(),
  /** Shops: price level (cheaper pleases visitors, dearer earns more). */
  price: z.enum(PRICE_LEVELS).optional(),
  /** Look chosen from the unlocked skins (else the default). */
  skin: z.string().min(1).optional(),
  /**
   * Drawn structures: the fence posts (grid corners) relative to (x, y), a
   * closed polygon; (w, h) is its bounding box. The cells at least half
   * inside belong to it.
   */
  outline: z.array(CellSchema).min(3).optional(),
  /** A construction site: orders the workers still need before it works. */
  site: Int.positive().optional(),
});
export type StructureInstance = z.infer<typeof StructureInstanceSchema>;

/** Something natural standing on the land outside any structure (a tree, a rock). */
export const DecorSchema = z.strictObject({ defId: z.string().min(1), x: NonNegInt, y: NonNegInt });
export type Decor = z.infer<typeof DecorSchema>;

/** A fence still being drawn: posts so far (grid corners, map coordinates). Not built yet. */
export const DraftSchema = z.strictObject({
  uid: Uid,
  defId: z.string().min(1),
  points: z.array(CellSchema).min(1),
});
export type Draft = z.infer<typeof DraftSchema>;

/** Agent stats are 0..100: hunger, thirst, happiness, health, stress, energy. */
export const AgentInstanceSchema = z.strictObject({
  uid: Uid,
  defId: z.string().min(1),
  homeUid: Uid.nullable(),
  stats: z.record(z.string(), z.number()),
  /** Age in days (residents). Missing in older saves: counted as just grown up. */
  age: NonNegInt.optional(),
  // Bred species only (see breeding packs); filled in for older saves.
  name: z.string().min(1).optional(),
  sex: z.enum(['f', 'm']).optional(),
  /** Two alleles per gene, by gene id. */
  genes: z.record(z.string(), z.tuple([z.string(), z.string()])).optional(),
  /** Names of mother and father (born in the zoo). */
  parents: z.tuple([z.string(), z.string()]).optional(),
  /** Index of the breeding cage in its home it sits in (with its partner). */
  cage: NonNegInt.optional(),
  /** Born here but not in the stud book yet. */
  unrecorded: z.literal(true).optional(),
  /** The odds were worked out right: its pair has young the next evening. */
  lucky: z.literal(true).optional(),
});
export type AgentInstance = z.infer<typeof AgentInstanceSchema>;

export const ActiveEventSchema = z.strictObject({
  uid: Uid,
  templateId: z.string().min(1),
  bindings: z.record(z.string(), ItemIdSchema),
  raisedTick: NonNegInt,
  expiresTick: NonNegInt,
  status: z.enum(['open', 'resolved', 'expired']),
  reactionId: z.string().optional(),
  appropriate: z.boolean().optional(),
});
export type ActiveEvent = z.infer<typeof ActiveEventSchema>;

export const DayReportSchema = z.strictObject({
  day: NonNegInt,
  visitors: NonNegInt,
  income: z.number(),
  expenses: z.number(),
  /** Where the income came from, e.g. tickets, shops, donations, sponsors. */
  breakdown: z.record(z.string(), z.number()).optional(),
});
export type DayReport = z.infer<typeof DayReportSchema>;

/** What keepers can do for animals besides feeding. */
export const CARE_KINDS = ['water', 'clean', 'vet', 'enrich', 'calm'] as const;
export type CareKind = (typeof CARE_KINDS)[number];

/**
 * Jobs keepers can take on as a daily routine (done every morning without an
 * order) once the player has ordered them often enough without mistakes.
 */
export const ROUTINE_KINDS = ['feed', 'water', 'clean'] as const;
export type RoutineKind = (typeof ROUTINE_KINDS)[number];

export const RoutineSchema = z.strictObject({ homeUid: Uid, kind: z.enum(ROUTINE_KINDS) });
export type Routine = z.infer<typeof RoutineSchema>;

/** The director's goal for the day, from a goal template. */
export const GoalStateSchema = z.strictObject({
  templateId: z.string().min(1),
  bindings: z.record(z.string(), ItemIdSchema),
  /** Entity the goal is about (structure/agent id), if any. */
  subject: z.string().optional(),
  day: NonNegInt,
  progress: NonNegInt,
  required: Int.positive(),
  done: z.boolean(),
});
export type GoalState = z.infer<typeof GoalStateSchema>;

/** A visitor asking the way to a structure on the map. */
export const VisitorQuestionSchema = z.strictObject({
  uid: Uid,
  structureUid: Uid,
  askedTick: NonNegInt,
  expiresTick: NonNegInt,
});
export type VisitorQuestion = z.infer<typeof VisitorQuestionSchema>;

/** How an activity is going: reputation (from orders served well) and counts. */
export const ActivityProgressSchema = z.strictObject({
  reputation: NonNegInt,
  served: NonNegInt,
  /** Served right the first time, without help. */
  perfect: NonNegInt,
});
export type ActivityProgress = z.infer<typeof ActivityProgressSchema>;

/** A letter from another zoo: it pays `reward` for an animal with this look. */
export const OfferSchema = z.strictObject({
  uid: Uid,
  species: z.string().min(1),
  /** Index into the breeding pack's zoos. */
  zoo: NonNegInt,
  /** Letter (index into the pack's letters) it was written as. */
  letter: NonNegInt,
  /** Wanted colour word per region. */
  want: z.record(z.string(), z.string()),
  reward: NonNegInt,
  expiresDay: NonNegInt,
});
export type Offer = z.infer<typeof OfferSchema>;

export const BreedingStateSchema = z.strictObject({
  offers: z.array(OfferSchema),
  /** Looks bred so far ("species/body:blau|head:rot"). */
  seen: z.array(z.string()),
  /** Perfect uses of each phrasing (learnt ones step aside). */
  phrasings: z.record(z.string(), NonNegInt),
  /** Phrasings used lately, newest last. */
  recent: z.array(z.string()),
});
export type BreedingState = z.infer<typeof BreedingStateSchema>;

/** The card game: Jetons, what they bought, and the collection from packs. */
export const CardGameStateSchema = z.strictObject({
  jetons: NonNegInt,
  games: NonNegInt,
  wins: NonNegInt,
  /** Day of the last finished game (−1: none): the first game of a day pays a bonus. */
  lastDay: Int,
  /** A game is running (its entry fee is paid). */
  playing: z.boolean(),
  /** Entry fee paid for the game in progress. */
  fee: NonNegInt,
  packs: NonNegInt,
  /** Packs opened in a row without a rare item. */
  sinceRare: NonNegInt,
  /** Prizes owned and not yet used, by prize id. */
  items: z.record(z.string(), NonNegInt),
  /** Collectables owned (sleeve codes, sticker keys). */
  owned: z.array(z.string()),
  /** The sleeve on the player's cards. */
  sleeve: z.string().optional(),
});
export type CardGameState = z.infer<typeof CardGameStateSchema>;

export const NO_CARD_GAME: CardGameState = {
  jetons: 0,
  games: 0,
  wins: 0,
  lastDay: -1,
  playing: false,
  fee: 0,
  packs: 0,
  sinceRare: 0,
  items: {},
  owned: [],
};

const Phrasing = z.string().min(1).optional();

// Actions are part of the state (delayed commands), so they have a schema too.

export const GameActionSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('build'),
    structure: z.string().min(1),
    x: NonNegInt,
    y: NonNegInt,
    /** Size for resizable structures (default: the definition's size). */
    w: Int.positive().optional(),
    h: Int.positive().optional(),
    /** Drawn structures: the closed outline (grid corners, map coordinates); x, y are ignored. */
    outline: z.array(CellSchema).min(3).optional(),
    /** The unfinished fence this completes (removed once built). */
    draft: Uid.optional(),
    language: LanguageOutcomeSchema.optional(),
  }),
  /** Buys a parcel of land (parcel coordinates) next to land the zoo already has. */
  z.strictObject({ type: z.literal('buyLand'), x: NonNegInt, y: NonNegInt }),
  /** Saves an unfinished fence (new, or more posts for an existing one). Free: nothing is built yet. */
  z.strictObject({
    type: z.literal('draft'),
    uid: Uid.optional(),
    structure: z.string().min(1),
    points: z.array(CellSchema).min(1),
  }),
  z.strictObject({ type: z.literal('dropDraft'), uid: Uid }),
  /**
   * Changes the ground of some cells (map coordinates): of one structure, or
   * without `uid` anywhere on the zoo's land (in habitats their ground, outside
   * structures the land's own ground).
   */
  z.strictObject({
    type: z.literal('paint'),
    uid: Uid.optional(),
    terrain: z.string().min(1),
    cells: z.array(z.strictObject({ x: NonNegInt, y: NonNegInt })).min(1),
    language: LanguageOutcomeSchema.optional(),
  }),
  /**
   * Moves a structure to (x, y), optionally at a new size (resizable ones).
   * Ground and furnishings keep their place relative to the structure on a
   * plain move, and their place on the map when resizing.
   */
  z.strictObject({
    type: z.literal('move'),
    uid: Uid,
    x: NonNegInt,
    y: NonNegInt,
    w: Int.positive().optional(),
    h: Int.positive().optional(),
  }),
  /**
   * A new fence for a drawn structure (map coordinates). Ground and
   * furnishings keep their place on the map; what falls outside is dropped.
   */
  z.strictObject({
    type: z.literal('reshape'),
    uid: Uid,
    outline: z.array(CellSchema).min(3),
  }),
  /** Moves a furnishing to another free cell of the same habitat (map coordinates). */
  z.strictObject({
    type: z.literal('moveItem'),
    uid: Uid,
    from: z.strictObject({ x: NonNegInt, y: NonNegInt }),
    to: z.strictObject({ x: NonNegInt, y: NonNegInt }),
  }),
  /**
   * Puts a furnishing into a cell (map coordinates): of one habitat, or
   * without `uid` wherever the cell is (a habitat, or free land for natural things).
   */
  z.strictObject({
    type: z.literal('furnish'),
    uid: Uid.optional(),
    item: z.string().min(1),
    x: NonNegInt,
    y: NonNegInt,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** Takes a furnishing out (without `uid`: wherever it stands, also on the open land). */
  z.strictObject({ type: z.literal('unfurnish'), uid: Uid.optional(), x: NonNegInt, y: NonNegInt }),
  z.strictObject({ type: z.literal('demolish'), uid: Uid }),
  /** Raises a structure's level (a quiz on its name first, like building). */
  z.strictObject({
    type: z.literal('upgrade'),
    uid: Uid,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** Workers build on at a construction site (one unit of the day's work). */
  z.strictObject({
    type: z.literal('construct'),
    uid: Uid,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** A feeding show for the visitors at a home, today (one per home and day). */
  z.strictObject({
    type: z.literal('show'),
    homeUid: Uid,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** All animals of one species move from one home to another. */
  z.strictObject({
    type: z.literal('relocate'),
    agent: z.string().min(1),
    from: Uid,
    to: Uid,
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({ type: z.literal('setPrice'), uid: Uid, price: z.enum(PRICE_LEVELS) }),
  /** A new look for a structure (an unlocked skin), or back to the default (null). */
  z.strictObject({ type: z.literal('setSkin'), uid: Uid, skin: z.string().min(1).nullable() }),
  /** Starts (and finishes) a research project, paying its cost. */
  z.strictObject({ type: z.literal('research'), id: z.string().min(1) }),
  /** Sells a resident to another zoo (the price depends on age and health). */
  z.strictObject({ type: z.literal('sell'), uid: Uid }),
  z.strictObject({
    type: z.literal('addAgent'),
    agent: z.string().min(1),
    homeUid: Uid.optional(),
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({
    type: z.literal('feed'),
    homeUid: Uid,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** Keepers look after a home's residents (one unit of the day's work). */
  z.strictObject({
    type: z.literal('care'),
    homeUid: Uid,
    kind: z.enum(CARE_KINDS),
    language: LanguageOutcomeSchema.optional(),
  }),
  /**
   * Reacting to an event. `language` grades the spoken reply: a minor slip
   * weakens the effect, a major one means staff didn't understand (no effect).
   */
  z.strictObject({
    type: z.literal('react'),
    eventUid: Uid,
    reactionId: z.string().min(1),
    language: LanguageOutcomeSchema.optional(),
  }),
  /** Keepers do a job every morning from now on (a work plan given in the target language). */
  z.strictObject({
    type: z.literal('setRoutine'),
    homeUid: Uid,
    kind: z.enum(ROUTINE_KINDS),
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({ type: z.literal('dropRoutine'), homeUid: Uid, kind: z.enum(ROUTINE_KINDS) }),
  /** Picks today's goal if there is none yet (new games, old saves; later days get one at dawn). */
  z.strictObject({ type: z.literal('planDay') }),
  /** The morning briefing is over: time may run. */
  z.strictObject({ type: z.literal('startDay') }),
  /** A visitor's question answered in the target language. */
  z.strictObject({
    type: z.literal('answerQuestion'),
    uid: Uid,
    language: LanguageOutcomeSchema,
  }),
  /** Buys a resource with money at `resource.price.<id>`. */
  z.strictObject({ type: z.literal('buy'), resource: z.string().min(1), amount: Int.positive() }),
  z.strictObject({ type: z.literal('advance'), ticks: Int.positive() }),
  /** An order served at an activity (e.g. the ice cream counter): its reputation grows. */
  z.strictObject({
    type: z.literal('serve'),
    activity: z.string().min(1),
    points: Int.min(0).max(3),
  }),
  /** Two animals of a home go into a free breeding cage there. */
  z.strictObject({
    type: z.literal('pair'),
    a: Uid,
    b: Uid,
    phrasing: Phrasing,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** An animal (and its partner) leave the breeding cage. */
  z.strictObject({
    type: z.literal('unpair'),
    uid: Uid,
    phrasing: Phrasing,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** One animal moves to another home with room. */
  z.strictObject({
    type: z.literal('moveAnimal'),
    uid: Uid,
    to: Uid,
    phrasing: Phrasing,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** A young animal is entered in the stud book. */
  z.strictObject({
    type: z.literal('record'),
    uid: Uid,
    phrasing: Phrasing,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** An animal goes to another zoo: for an offer it fits, or for its sale price. */
  z.strictObject({
    type: z.literal('sendAway'),
    uid: Uid,
    offer: Uid.optional(),
    phrasing: Phrasing,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** The odds of a caged pair said right: young the next evening. */
  z.strictObject({
    type: z.literal('luckyEgg'),
    uid: Uid,
    phrasing: Phrasing,
    language: LanguageOutcomeSchema.optional(),
  }),
  /** A card game starts: the entry fee is paid. */
  z.strictObject({ type: z.literal('cardsStart') }),
  /** A card game ended: its Jetons (worked out by the game), and whether it was won. */
  z.strictObject({
    type: z.literal('cardsEnd'),
    jetons: NonNegInt,
    won: z.boolean(),
  }),
  /** A prize is bought with Jetons. */
  z.strictObject({ type: z.literal('buyPrize'), prize: z.string().min(1) }),
  /** A pack is bought with Jetons and opened. */
  z.strictObject({ type: z.literal('buyPack') }),
  /** A helper is used up in a card game. */
  z.strictObject({ type: z.literal('useHelper'), prize: z.string().min(1) }),
  /** A boost is used in the zoo (an order built in the target language). */
  z.strictObject({
    type: z.literal('useBoost'),
    prize: z.string().min(1),
    /** A caged animal (lucky egg) or a home (a creature moving in). */
    target: Uid.optional(),
    language: LanguageOutcomeSchema.optional(),
  }),
  z.strictObject({ type: z.literal('equipSleeve'), code: z.string().min(1).nullable() }),
  z.strictObject({
    type: z.literal('academyReward'),
    accuracy: z.number().min(0).max(1),
    answers: NonNegInt,
  }),
]);
export type GameAction = z.infer<typeof GameActionSchema>;

/** A command given in the target language, executed later because of a minor error. */
export const PendingCommandSchema = z.strictObject({
  dueTick: NonNegInt,
  action: GameActionSchema,
});
export type PendingCommand = z.infer<typeof PendingCommandSchema>;

export const GameStateSchema = z.strictObject({
  version: z.literal(1),
  themeId: z.string().min(1),
  rngState: Int,
  tick: NonNegInt,
  nextUid: NonNegInt,
  resources: z.record(z.string(), z.number()),
  structures: z.array(StructureInstanceSchema),
  agents: z.array(AgentInstanceSchema),
  events: z.array(ActiveEventSchema),
  /** Permanent bonuses, e.g. `appeal` from Academy training. */
  buffs: z.record(z.string(), z.number()),
  unlocked: z.strictObject({
    structures: z.array(z.string()),
    agents: z.array(z.string()),
    furnishings: z.array(z.string()).default([]),
    skins: z.array(z.string()).default([]),
  }),
  history: z.array(DayReportSchema),
  pending: z.array(PendingCommandSchema),
  // Added later; defaults keep older saves loadable.
  /** Care orders carried out today (keepers have limited time). */
  workToday: NonNegInt.default(0),
  /** Last day whose morning briefing was finished (−1: none yet). */
  briefedDay: Int.default(-1),
  goal: GoalStateSchema.nullable().default(null),
  questions: z.array(VisitorQuestionSchema).default([]),
  /** Today's counts, for goals. */
  today: z
    .strictObject({
      orders: NonNegInt,
      questions: NonNegInt,
      /** Homes that had a feeding show today. */
      shows: z.array(Uid).optional(),
    })
    .default({ orders: 0, questions: 0 }),
  /** Daily jobs the keepers do each morning without being told. */
  routines: z.array(RoutineSchema).default([]),
  /** Orders of each routine kind given without a mistake (routines need practice first). */
  practice: z.record(z.string(), NonNegInt).default({}),
  /** Zoo rating (1–5 stars), updated each evening, and the best ever reached (opens land). */
  stars: Int.min(1).max(5).default(1),
  bestStars: Int.min(1).max(5).default(1),
  /** Running totals for achievements and statistics (births, visitors, sales…). */
  counters: z.record(z.string(), z.number()).default({}),
  /** Species with sponsors (they pay a little every day while their home is good). */
  sponsored: z.array(z.string()).default([]),
  /** Research projects done. */
  researched: z.array(z.string()).default([]),
  /** Achievements reached. */
  achievements: z.array(z.string()).default([]),
  /** Map size the coordinates refer to (missing: an old save, 30×20). */
  map: z.strictObject({ w: Int.positive(), h: Int.positive() }).optional(),
  /** Parcels of land the zoo owns, as "x,y" parcel coordinates (missing: an old save). */
  land: z.array(z.string()).optional(),
  /** Ground laid outside structures, by "x,y" cell. */
  groundAt: z.record(z.string(), z.string()).default({}),
  /** Natural things standing on the land outside structures. */
  decor: z.array(DecorSchema).default([]),
  /** Fences being drawn. */
  drafts: z.array(DraftSchema).default([]),
  /** Progress at build-to-order activities (the ice cream counter), by activity id. */
  activities: z.record(z.string(), ActivityProgressSchema).default({}),
  /** Breeding: letters from other zoos, looks bred, phrasings learnt. */
  breeding: BreedingStateSchema.default({ offers: [], seen: [], phrasings: {}, recent: [] }),
  /** The card game in the café: Jetons, prizes, the collection. */
  cards: CardGameStateSchema.default(NO_CARD_GAME),
});
export type GameState = z.infer<typeof GameStateSchema>;
/** A state as stored (older saves may lack the newer fields). */
export type GameStateInput = z.input<typeof GameStateSchema>;

export function createInitialState(theme: LoadedTheme, seed: number): GameState {
  const bal = balanceOf(theme.pack);
  return {
    version: 1,
    themeId: theme.pack.id,
    rngState: seed | 0,
    tick: 0,
    nextUid: 1,
    resources: Object.fromEntries(theme.pack.resources.map((r) => [r.id, r.initial])),
    structures: [],
    agents: [],
    events: [],
    buffs: {},
    unlocked: { structures: [], agents: [], furnishings: [], skins: [] },
    history: [],
    pending: [],
    workToday: 0,
    briefedDay: -1,
    goal: null,
    questions: [],
    today: { orders: 0, questions: 0 },
    routines: [],
    practice: {},
    stars: 1,
    bestStars: 1,
    counters: {},
    sponsored: [],
    researched: [],
    achievements: [],
    map: { w: bal.mapWidth, h: bal.mapHeight },
    land: startLand(theme),
    groundAt: {},
    decor: [],
    drafts: [],
    activities: {},
    breeding: { offers: [], seen: [], phrasings: {}, recent: [] },
    cards: NO_CARD_GAME,
  };
}

/** States are plain JSON, so a JSON round trip is a complete deep copy. */
export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}
