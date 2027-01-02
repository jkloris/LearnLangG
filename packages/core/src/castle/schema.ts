import { z } from 'zod';
import { ConceptIdSchema, ItemIdSchema, LangCodeSchema } from '../language/ids.js';
import { CefrSchema } from '../language/items.js';
import { ContentIdSchema } from '../theme/theme-pack.js';

/**
 * The castle's content: tiles, land, goods, buildings, units, orders, the
 * world around it and the texts the game shows. Core gives it meaning
 * (`castle/rules.ts`); a theme pack (theme-castle) supplies it. Every thing
 * is named by a learning item of the theme, so names are vocabulary too.
 */

const LocalizedSchema = z.record(LangCodeSchema, z.string().min(1));
export type CastleText = z.infer<typeof LocalizedSchema>;

const AmountsSchema = z.record(ContentIdSchema, z.number().int().nonnegative());

/** City, road or field (open land), per edge, north-east-south-west. */
export const EdgeSchema = z.enum(['C', 'R', 'F']);
export type Edge = z.infer<typeof EdgeSchema>;

export const TileTypeSchema = z.strictObject({
  id: ContentIdSchema,
  /** Edges at rotation 0, clockwise from north, e.g. `CRFR`. */
  edges: z.string().regex(/^[CRF]{4}$/u),
  /** The city edges form one city (else each city edge is its own small city). */
  connected: z.boolean().default(false),
  /** A shield: one more plot in that city. */
  shield: z.boolean().default(false),
  monastery: z.boolean().default(false),
  /** Stone walls: its wall counts one state better, as a fortress's. */
  stone: z.boolean().default(false),
  /** Drawn from this era on (0 = from the start). */
  era: z.number().int().nonnegative().default(0),
  /** Relative chance to be drawn; 0 = never drawn (start tiles). */
  weight: z.number().nonnegative(),
  name: LocalizedSchema,
});
export type TileType = z.infer<typeof TileTypeSchema>;

/** A kind of open land on a tile (forest, hills, mountain, plains). */
export const LandSchema = z.strictObject({
  id: ContentIdSchema,
  /** The land's own word (der Wald). */
  itemId: ItemIdSchema,
  /** A phrase saying where (im Wald), used in orders. */
  placeItem: ItemIdSchema,
  /** What hand harvesting gives; plains are not harvested by hand. */
  harvest: z.strictObject({ good: ContentIdSchema, itemId: ItemIdSchema }).optional(),
  /** Forest: slow to cross (2 movement points) and defenders there fight 25 % better. */
  cover: z.boolean().default(false),
  /** Plains: each such tile next to a closed city gives it this every turn. */
  fields: z.strictObject({ good: ContentIdSchema, amount: z.number().int().positive() }).optional(),
  /**
   * How a producer wears the land: a field needs ploughing after `stock` turns
   * of farming; a forest gives `stock` goods and regrows while nobody cuts it;
   * stone and iron end for good after `stock` goods.
   */
  wear: z
    .strictObject({
      kind: z.enum(['plough', 'regrow', 'finite']),
      stock: z.number().int().positive(),
    })
    .optional(),
  weight: z.number().nonnegative(),
  color: z.strictObject({ base: z.string(), dot: z.string() }),
  name: LocalizedSchema,
});
export type Land = z.infer<typeof LandSchema>;

export const GoodSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  /** Kept in the treasury (gold, knowledge) instead of a city's storehouse. */
  treasury: z.boolean().default(false),
  /** An amount of it in a sentence, number first: "{n} Säcke Mehl". Needed for stored goods. */
  counted: LocalizedSchema.optional(),
});
export type Good = z.infer<typeof GoodSchema>;

export const BUILDING_ICONS = [
  'keep',
  'tower',
  'mine',
  'mill',
  'quarry',
  'hut',
  'barn',
  'house',
] as const;

const UnlockSchema = z.discriminatedUnion('kind', [
  /** The mean mastery of these words, shown in the castle, reaches `min`. */
  z.strictObject({
    kind: z.literal('words'),
    items: z.array(ItemIdSchema).min(1),
    min: z.number().min(0).max(1),
  }),
  /** The land's harvest word at the producer threshold and enough error-free harvests. */
  z.strictObject({ kind: z.literal('harvest'), land: ContentIdSchema }),
]);
export type CastleUnlock = z.infer<typeof UnlockSchema>;

export const BuildingSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  /** `city` (a city plot) or a land id (that land's plot). */
  on: ContentIdSchema,
  icon: z.enum(BUILDING_ICONS),
  color: z.string(),
  cost: AmountsSchema.default({}),
  /** Raw output per turn, delivered to its city. */
  make: z.strictObject({ good: ContentIdSchema, amount: z.number().int().positive() }).optional(),
  /** Turns inputs into outputs once per turn, if the city has the inputs. */
  process: z.strictObject({ input: AmountsSchema, output: AmountsSchema }).optional(),
  /** Extra storage for every good of its city. */
  storage: z.number().int().nonnegative().default(0),
  /** Defence bonus for its city's defenders (0.3 = +30 %). */
  defence: z.number().nonnegative().default(0),
  /** Goods are sold and bought here. */
  market: z.boolean().default(false),
  /** Soldiers are recruited here. */
  barracks: z.boolean().default(false),
  /** The keep: placed at the start, never built. */
  keep: z.boolean().default(false),
  unlock: UnlockSchema.optional(),
  /** A compound noun's parts (Waffe + Schmiede): building it first asks its gender. */
  parts: z.tuple([ItemIdSchema, ItemIdSchema]).optional(),
});
export type Building = z.infer<typeof BuildingSchema>;

export const BATTLE_MODES = ['attack', 'field', 'city', 'siege'] as const;
export type BattleMode = (typeof BATTLE_MODES)[number];

export const UnitSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  /** The good each recruit needs (a sword, a bow). */
  weapon: ContentIdSchema,
  /** Soldiers per recruitment, and its gold cost. */
  count: z.number().int().positive(),
  gold: z.number().int().nonnegative(),
  /** Strength per soldier by situation. */
  power: z.strictObject({
    attack: z.number().positive(),
    field: z.number().positive(),
    city: z.number().positive(),
    siege: z.number().positive(),
  }),
  /** Shoots once before round 1 (archers). */
  volley: z.number().min(0).max(1).default(0),
  /** Can hold an open gap in the wall (swordsmen). */
  holdsGaps: z.boolean().default(false),
});
export type Unit = z.infer<typeof UnitSchema>;

export const ROLE_EFFECTS = ['trade', 'fortress', 'monastery'] as const;

export const RoleSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  effect: z.enum(ROLE_EFFECTS),
  /** The word field the city drills: its words join the tile tests. */
  items: z.array(ItemIdSchema).min(1),
  name: LocalizedSchema,
});
export type Role = z.infer<typeof RoleSchema>;

/** What defenders can do in a siege, each as its own order. */
export const DEFENCE_TACTICS = ['shoot', 'push', 'mend', 'hold', 'sally'] as const;
export type DefenceTactic = (typeof DEFENCE_TACTICS)[number];

/** How raiders try to get over a wall: break it by hand, climb, ram it, or wait. */
export const SIEGE_PLANS = ['axes', 'ladders', 'ram', 'camp'] as const;
export type SiegePlan = (typeof SIEGE_PLANS)[number];

export const SIEGE_PHASES = ['approach', 'wall', 'breach'] as const;
export type SiegePhase = (typeof SIEGE_PHASES)[number];

/** What an army can do before a castle, each as its own order. */
export const ATTACK_TACTICS = [
  'advance',
  'cover',
  'climb',
  'ram',
  'batter',
  'starve',
  'storm',
] as const;
export type AttackTactic = (typeof ATTACK_TACTICS)[number];

/** What a besieged garrison is up to: each makes another tactic fit best. */
export const CASTLE_STANCES = ['arrows', 'mending', 'tired', 'hungry'] as const;
export type CastleStance = (typeof CASTLE_STANCES)[number];

/** Siege equipment a group takes along. */
export const KITS = ['ladders', 'ram'] as const;
export type Kit = (typeof KITS)[number];

export const PLACE_KINDS = ['castle', 'village', 'ruin', 'camp'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export const ORDER_KINDS = [
  'build',
  'repair',
  'wall',
  'recruit',
  'battle',
  'role',
  'upgrade',
  'plough',
  'ask',
  'send',
  ...DEFENCE_TACTICS,
  ...ATTACK_TACTICS,
  'makeLadders',
  'makeRam',
  'rebuild',
] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];

/**
 * An order said as a sentence of word tiles. Slots the game fills:
 * `building`, `place` (where: im Wald), `unit`, `role`; texts use the
 * template syntax ({building:acc.sg.def}). `{goods}` is an amount in words
 * (zehn Säcke Mehl).
 */
export const OrderSchema = z.strictObject({
  id: ContentIdSchema,
  kind: z.enum(ORDER_KINDS),
  cefr: CefrSchema,
  text: LocalizedSchema,
  /** Wrong forms offered as tiles (verb forms, cases): a small slip. */
  distractors: z.array(z.string().min(1)).default([]),
  concepts: z.array(ConceptIdSchema).default([]),
});
export type CastleOrder = z.infer<typeof OrderSchema>;

/** A scout's report on a castle: the right reading finds its weak spot. */
export const ReportSchema = z.strictObject({
  id: ContentIdSchema,
  level: z.enum(['A2', 'B1', 'B2']),
  /** The tactic its weak spot helps. */
  weak: z.enum(ATTACK_TACTICS),
  text: LocalizedSchema,
  /** Words the report is about (they get the answer's credit). */
  items: z.array(ItemIdSchema).default([]),
  question: LocalizedSchema,
  options: z.array(LocalizedSchema).min(2),
  answer: z.number().int().nonnegative(),
});
export type ScoutReport = z.infer<typeof ReportSchema>;

/** An old text found in a ruin. */
export const ScrollSchema = z.strictObject({
  id: ContentIdSchema,
  level: z.enum(['A2', 'B1', 'B2']),
  text: LocalizedSchema,
  items: z.array(ItemIdSchema).default([]),
  question: LocalizedSchema,
  options: z.array(LocalizedSchema).min(2),
  answer: z.number().int().nonnegative(),
  /** What a reader who understands it finds. */
  gives: AmountsSchema.default({}),
  /** It tells of another place, which is then on the map. */
  clue: z.boolean().default(false),
});
export type Scroll = z.infer<typeof ScrollSchema>;

/** A conversation with villagers: what they say, and the replies to choose from. */
export const TalkSchema = z.strictObject({
  id: ContentIdSchema,
  level: z.enum(['A2', 'B1', 'B2']),
  items: z.array(ItemIdSchema).min(1),
  lines: z
    .array(
      z.strictObject({
        says: LocalizedSchema,
        /** In the target language; the fitting one first. */
        replies: z.array(z.string().min(1)).min(2),
      }),
    )
    .min(1),
});
export type Talk = z.infer<typeof TalkSchema>;

const LoadSchema = z.strictObject({ good: ContentIdSchema, amount: z.number().int().positive() });

/** What a village swaps, once a turn. */
export const VillageOfferSchema = z.strictObject({
  id: ContentIdSchema,
  wants: LoadSchema,
  gives: LoadSchema,
});
export type VillageOffer = z.infer<typeof VillageOfferSchema>;

const PerLevel = <T extends z.ZodType>(t: T) => z.strictObject({ A2: t, B1: t, B2: t });

/** What the land around is made of (castle/world.ts). */
export const WorldPackSchema = z.strictObject({
  /** Names by kind; a ruin keeps its castle's name. The first castles are met first. */
  names: z
    .array(
      z.strictObject({
        id: ContentIdSchema,
        kind: z.enum(['castle', 'village', 'camp']),
        name: z.string().min(1),
        /** How the name reads as an object (den Vorposten Eichenau). */
        accusative: z.string().min(1),
      }),
    )
    .min(1),
  /** Tiles a village stands on, and those a castle leaves behind as a ruin. */
  villageTiles: z.array(ContentIdSchema).min(1),
  castleTiles: z.array(ContentIdSchema).min(1),
  /** How often a region holds each kind of place. */
  chances: z.strictObject({
    castle: z.number().nonnegative(),
    village: z.number().nonnegative(),
    ruin: z.number().nonnegative(),
    camp: z.number().nonnegative(),
    nothing: z.number().nonnegative(),
  }),
  /** The grammar topic of each level's siege orders. */
  topics: PerLevel(ConceptIdSchema),
  reports: z.array(ReportSchema).min(1),
  scrolls: z.array(ScrollSchema).min(1),
  talks: z.array(TalkSchema).min(1),
  offers: z.array(VillageOfferSchema).min(1),
  spoils: PerLevel(AmountsSchema),
  campSpoils: AmountsSchema,
});
export type WorldPack = z.infer<typeof WorldPackSchema>;

const LeveledSchema = z.strictObject({
  A2: LocalizedSchema,
  B1: LocalizedSchema,
  B2: LocalizedSchema,
});

/** A chronicle phrase: after "Am 5. Tag" (verb first), mid-sentence, English. */
const ChroniclePhraseSchema = z.strictObject({
  after: z.string().min(1),
  plain: z.string().min(1),
  en: z.string().min(1),
});

export const CastleTextsSchema = z.strictObject({
  /** North, east, south, west: as the raid texts use them (aus dem Norden). */
  directions: z.array(LocalizedSchema).length(4),
  /** "In {days}": one day / {n} days. */
  days: z.strictObject({ one: LocalizedSchema, many: LocalizedSchema }),
  /** Number words from 0 on, by language (for amounts of goods). */
  numbers: z.record(LangCodeSchema, z.array(z.string().min(1)).min(31)),
  /** A raid's announcement, by level: {n} raiders, {dir}, {days}. */
  raid: LeveledSchema,
  /** The same while they are far away: {dir} or {dir2}. */
  raidVague: LeveledSchema,
  /** Raiders on their way to our soldiers in a ruin. */
  raidRuin: LeveledSchema,
  /** The rival lord's letter with a raid, by level. */
  letter: LeveledSchema,
  /** What the watch reports in a siege: on the approach, each plan at the wall, and a breach. */
  siege: z.strictObject({
    approach: LeveledSchema,
    axes: LeveledSchema,
    ladders: LeveledSchema,
    ram: LeveledSchema,
    camp: LeveledSchema,
    breach: LeveledSchema,
  }),
  /** What the scouts report while the army besieges a castle. */
  assault: z.strictObject({
    approach: LeveledSchema,
    arrows: LeveledSchema,
    mending: LeveledSchema,
    tired: LeveledSchema,
    hungry: LeveledSchema,
    breach: LeveledSchema,
  }),
  /** Eras named by the learner's level. */
  era: LeveledSchema,
  chronicle: z.strictObject({
    /** "Am {day}. Tag" / "On day {day}". */
    start: LocalizedSchema,
    quiet: LocalizedSchema,
    and: LocalizedSchema,
    /** Keys: placed, placedMany, cityClosed, roadClosed, built, won, lost, taken, rebuilt, raid. */
    phrases: z.record(z.string().min(1), ChroniclePhraseSchema),
  }),
});
export type CastleTexts = z.infer<typeof CastleTextsSchema>;

/**
 * Sieges, per turn. Shares of the soldiers on one side that the other side
 * loses; the right tactic multiplies its own effect by `tactic`, and saying
 * it well adds `right` or `slip` on top, so the choice matters most.
 */
const SiegeBalanceSchema = z.strictObject({
  tactic: z.number().min(1).default(1.7),
  right: z.number().nonnegative().default(0.25),
  slip: z.number().nonnegative().default(0.1),
  /** Archers: strongest on the approach, weak once the wall is open. */
  shootApproach: z.number().nonnegative().default(0.2),
  shootWall: z.number().nonnegative().default(0.13),
  shootBreach: z.number().nonnegative().default(0.05),
  /** Swordsmen: on the wall, in the breach, and out of the gate. */
  fightWall: z.number().nonnegative().default(0.1),
  fightBreach: z.number().nonnegative().default(0.17),
  sally: z.number().nonnegative().default(0.25),
  sallyCost: z.number().nonnegative().default(0.14),
  /** What the raiders do to us, by phase and plan. */
  foeApproach: z.number().nonnegative().default(0.03),
  foeWall: z.number().nonnegative().default(0.06),
  foeClimb: z.number().nonnegative().default(0.2),
  foeBreach: z.number().nonnegative().default(0.21),
  /** Climbers who fall; ladders pushed over take this share with them. */
  climbCost: z.number().nonnegative().default(0.06),
  pushed: z.number().nonnegative().default(0.15),
  /** Defenders lost per turn of a camp once the city's food is gone. */
  hunger: z.number().nonnegative().default(0.2),
  campTurns: z.number().int().positive().default(6),
  /** Raids this big may build a ram. */
  ramFrom: z.number().int().positive().default(12),
  /** They run once this share of them is left. */
  flee: z.number().min(0).max(1).default(0.3),
  /** The player's assaults: arrows from the wall, climbing it, a camp around it. */
  arrows: z.number().nonnegative().default(0.07),
  climb: z.number().nonnegative().default(0.13),
  starve: z.number().nonnegative().default(0.05),
  /** What a scouted weak spot adds to its tactic. */
  weakSpot: z.number().min(1).default(1.5),
  /** A garrison gives up once this share of it is left. */
  surrender: z.number().min(0).max(1).default(0.25),
});

export const CastleBalanceSchema = z.strictObject({
  actions: z.number().int().positive().default(3),
  extraActions: z.number().int().nonnegative().default(3),
  /** A practice session at this score or better gives +1 action. */
  practicePass: z.number().min(0).max(1).default(0.7),
  testLength: z.number().int().positive().default(8),
  /** The tile test: this passes (draw a tile); 1 lets the player choose one of three. */
  testPass: z.number().min(0).max(1).default(0.85),
  /** What each kind of slip costs in a tile test answer (error code → share). */
  deductions: z.record(z.string().min(1), z.number().min(0).max(1)).default({
    CAPITALISATION: 0.1,
    SPELLING_MINOR: 0.15,
    WRONG_ARTICLE: 0.25,
    MISSING_ARTICLE: 0.25,
  }),
  /** Share of a city's goods a raid steals. */
  steal: z.number().min(0).max(1).default(0.3),
  /** Quiet turns after a raid got in. */
  quiet: z.number().int().nonnegative().default(4),
  raidEvery: z.number().int().positive().default(6),
  firstRaid: z.number().int().positive().default(8),
  storage: z.number().int().positive().default(30),
  /** A producer unlocks at this mastery of its word (shown here) … */
  producerWord: z.number().min(0).max(1).default(0.6),
  /** … and after this many error-free hand harvests of that land. */
  producerHarvests: z.number().int().nonnegative().default(3),
  /** Producers ask their word again every this many turns. */
  refreshEvery: z.number().int().positive().default(6),
  movement: z.number().positive().default(3),
  enemyMovement: z.number().positive().default(2),
  /** Hand slots at the start; store rewards raise it up to handMax. */
  startHand: z.number().int().positive().default(1),
  handMax: z.number().int().positive().default(3),
  /** A hand harvest gives this much (a small slip gives harvestSlip). */
  harvestOk: z.number().int().positive().default(3),
  harvestSlip: z.number().int().nonnegative().default(2),
  /** Soldiers eat one food per this many each turn. */
  soldiersPerFood: z.number().int().positive().default(8),
  /** A raid's size: base + tiles × perTile + turn × perTurn + up to spread − 1 more. */
  raidBase: z.number().int().nonnegative().default(4),
  raidPerTile: z.number().nonnegative().default(0.25),
  raidPerTurn: z.number().nonnegative().default(0.1),
  raidSpread: z.number().int().positive().default(3),
  /** Raids are first heard of about this many turns away. */
  raidEta: z.number().int().positive().default(6),
  /** Castles and camps this near to own land (in squares) send raids. */
  raidFrom: z.number().int().positive().default(22),
  /** A camp's raids are smaller by this factor. */
  campRaid: z.number().positive().default(0.6),
  /** How often a raid goes for soldiers in a ruin, if there are any. */
  raidRuin: z.number().min(0).max(1).default(0.35),
  /** Each turn on the way a group may split or turn aside, from this turn on. */
  whims: z.number().min(0).max(1).default(0.12),
  whimsFrom: z.number().int().positive().default(15),
  /** What raiders take from a producer they wreck on their way. */
  plunder: z.number().int().nonnegative().default(3),
  /** Castles mend and recruit every so many turns. */
  castleEvery: z.number().int().positive().default(4),
  /** Soldiers a castle's full garrison grows by each turn. */
  castleGrows: z.number().nonnegative().default(0.06),
  /** An empty ruin is safe this long, then may be taken with this chance each turn. */
  ruinSafe: z.number().int().nonnegative().default(8),
  ruinTaken: z.number().min(0).max(1).default(0.05),
  /** What carts must bring to rebuild a ruin, and how long it takes. */
  rebuildCost: AmountsSchema.default({}),
  rebuildTurns: z.number().int().positive().default(3),
  /** Turns of food an army carries away from home, and how it suffers without. */
  armyFood: z.number().int().positive().default(5),
  hungryPower: z.number().min(0).max(1).default(0.75),
  hungryLoss: z.number().min(0).max(1).default(0.12),
  cartMovement: z.number().positive().default(4),
  /** The share of fitting replies that opens a village's trade. */
  talkPass: z.number().min(0).max(1).default(0.6),
  /** Turns until the castles around reach our era, and what each era adds to them. */
  eraDelay: z.number().int().positive().default(8),
  eraFoes: z.number().nonnegative().default(0.25),
  eraRaids: z.number().nonnegative().default(0.15),
  /** From this many tiles on, tiles of a new era are as common as their weight says. */
  eraTilesFull: z.number().int().positive().default(60),
  /** Quiet turns when an older castle moves into the open world. */
  quietAfterMove: z.number().int().nonnegative().default(8),
  /** Siege equipment, made in a city of one's own. */
  ladderCost: AmountsSchema.default({}),
  ramCost: AmountsSchema.default({}),
  /** Battle answers: how much harder the side hits that round. */
  battleRight: z.number().default(0.15),
  battleSlip: z.number().default(0.07),
  battleWrong: z.number().default(0),
  siege: SiegeBalanceSchema.default(SiegeBalanceSchema.parse({})),
  /** A city's first buildings that eat nothing, and how many more one food feeds. */
  freeBuildings: z.number().int().nonnegative().default(3),
  buildingsPerFood: z.number().int().positive().default(2),
  /** What the next level costs (to level 2, to level 3). */
  upgradeCost: z.array(AmountsSchema).default([]),
  /** What a forest regrows each turn nobody cuts it. */
  regrow: z.number().int().positive().default(1),
  /** The market: a lot's size, each good's worth, and how prices move. */
  marketLot: z.number().int().positive().default(5),
  prices: z.record(ContentIdSchema, z.number().positive()).default({}),
  /** Each lot sold takes this share off the next one's price … */
  priceFall: z.number().min(0).max(1).default(0.2),
  /** … and the price moves one lot back every so many turns. */
  priceRecovers: z.number().int().positive().default(2),
  /** Buying costs this much more than a fresh market pays. */
  buyMarkup: z.number().min(1).default(1.6),
  /** Better prices: per market level above the first, and in a trade town. */
  marketLevelBonus: z.number().nonnegative().default(0.1),
  tradeBonus: z.number().nonnegative().default(0.3),
  /** What repairs cost, and what a victory pays besides its tile reward. */
  wallRepair: AmountsSchema.default({}),
  buildingRepair: AmountsSchema.default({}),
  victoryReward: AmountsSchema.default({}),
  /** What a token costs in the knowledge good (Wissen). */
  tokenPrice: z
    .strictObject({
      reroll: z.number().int().positive(),
      choose: z.number().int().positive(),
      move: z.number().int().positive(),
    })
    .default({ reroll: 2, choose: 3, move: 3 }),
});
export type CastleBalance = z.infer<typeof CastleBalanceSchema>;

/** A step the castle takes: needs a learner level and building levels, paid from the treasury. */
export const EraSchema = z.strictObject({
  id: ContentIdSchema,
  /** The learner level the step needs. */
  level: z.enum(['A2', 'B1', 'B2']),
  /** Treasury goods only (Wissen, gold). */
  cost: AmountsSchema,
  /** Building levels above the first that must stand. */
  upgrades: z.number().int().nonnegative().default(0),
  /** What each city stores more of every good. */
  storage: z.number().int().nonnegative().default(0),
  name: LocalizedSchema,
});
export type Era = z.infer<typeof EraSchema>;

export const CastlePackSchema = z.strictObject({
  tiles: z.array(TileTypeSchema).min(1),
  /** The first tiles: the keep's tile at 0,0 first. */
  start: z.array(
    z.strictObject({
      at: z.tuple([z.number().int(), z.number().int()]),
      type: ContentIdSchema,
      rot: z.number().int().min(0).max(3),
      land: ContentIdSchema,
    }),
  ),
  lands: z.array(LandSchema).min(1),
  goods: z.array(GoodSchema).min(1),
  /** Goods every new castle starts with (in the keep's city / the treasury). */
  startGoods: AmountsSchema.default({}),
  /** Soldiers at the keep at the start, by unit. */
  startArmy: AmountsSchema.default({}),
  buildings: z.array(BuildingSchema).min(1),
  units: z.array(UnitSchema).min(1),
  roles: z.array(RoleSchema).default([]),
  orders: z.array(OrderSchema).min(1),
  /** Goods soldiers eat, first choice first. */
  food: z.array(ContentIdSchema).default([]),
  /** The treasury good monasteries give. */
  knowledge: ContentIdSchema.default('wissen'),
  /** Eras in order; the castle starts before the first. */
  eras: z.array(EraSchema).default([]),
  /** Where city buildings stand, for orders (in der Stadt). */
  cityPlace: ItemIdSchema,
  /** Raiders, the enemy (der Räuber). */
  raiderItem: ItemIdSchema,
  /** The neighbour who signs the letters. */
  lord: z.string().min(1),
  world: WorldPackSchema,
  texts: CastleTextsSchema,
  balance: CastleBalanceSchema.default(CastleBalanceSchema.parse({})),
});
export type CastlePack = z.infer<typeof CastlePackSchema>;
export type CastlePackInput = z.input<typeof CastlePackSchema>;
