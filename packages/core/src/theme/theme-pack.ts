import { z } from 'zod';
import { ErrorCodeSchema } from '../language/grading.js';
import { ConceptIdSchema, ItemIdSchema, LangCodeSchema } from '../language/ids.js';
import { CefrSchema, LearningItemSchema } from '../language/items.js';

/** Content ids: lowercase, digits, dashes (`gehege`, `visitor-phrases`). */
export const ContentIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/u, 'must be kebab-case');

const LocalizedSchema = z.record(LangCodeSchema, z.string().min(1));
/** resource id → amount */
const AmountsSchema = z.record(ContentIdSchema, z.number());
const StatsSchema = z.record(z.string().min(1), z.number());

// ---------------------------------------------------------------- vocabulary

export const VocabSetSchema = z.strictObject({
  id: ContentIdSchema,
  name: LocalizedSchema,
  itemIds: z.array(ItemIdSchema).min(1),
});
export type VocabSet = z.infer<typeof VocabSetSchema>;

// ---------------------------------------------------------------- assets

export const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'hexagon', 'star'] as const;

export const AssetSchema = z.discriminatedUnion('kind', [
  /** Placeholder art: a coloured shape with an optional short label. */
  z.strictObject({
    kind: z.literal('shape'),
    shape: z.enum(SHAPES),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/u),
    label: z.string().min(1).max(3).optional(),
  }),
  z.strictObject({
    kind: z.literal('image'),
    src: z.string().min(1),
    frameWidth: z.number().int().positive().optional(),
    frameHeight: z.number().int().positive().optional(),
  }),
]);
export type Asset = z.infer<typeof AssetSchema>;

// ---------------------------------------------------------------- entities
// Generic simulation concepts; the theme decides what they are called and mean.
// Every entity is named by a learning item, so names are vocabulary too.

/** What the simulation uses a resource for. At most one resource per role. */
export const RESOURCE_ROLES = ['money', 'food', 'satisfaction'] as const;
export type ResourceRole = (typeof RESOURCE_ROLES)[number];

export const ResourceDefSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  role: z.enum(RESOURCE_ROLES).optional(),
  initial: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
  sprite: ContentIdSchema.optional(),
});
export type ResourceDef = z.infer<typeof ResourceDefSchema>;

export const StructureDefSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  /** Theme-defined grouping, e.g. `habitat`, `shop`, `path`. */
  category: ContentIdSchema,
  size: z.strictObject({ w: z.number().int().positive(), h: z.number().int().positive() }),
  cost: AmountsSchema,
  /** Per in-game day. */
  upkeep: AmountsSchema,
  /** How many agents it can house, if any. */
  capacity: z.number().int().nonnegative().optional(),
  sprite: ContentIdSchema,
  /**
   * Numbers the simulation reads by name:
   * `autoFeed` (> 0: staff can feed residents automatically),
   * `incomePerVisitor` (shops), `satisfaction` (added to the satisfaction target).
   */
  stats: StatsSchema,
});
export type StructureDef = z.infer<typeof StructureDefSchema>;

export const AgentDefSchema = z.strictObject({
  id: ContentIdSchema,
  itemId: ItemIdSchema,
  /**
   * Theme-defined role. The simulation knows `staff` (feeds and cleans) and
   * `visitor` (counted, not simulated individually); agents with `housedIn`
   * are residents.
   */
  role: ContentIdSchema,
  cost: AmountsSchema,
  /**
   * Residents: amounts paid each time they are fed (e.g. food).
   * Everyone else: paid daily (e.g. wages).
   */
  upkeep: AmountsSchema,
  /** Structures this agent can live in. */
  housedIn: z.array(ContentIdSchema),
  /** Learning items for what it consumes (e.g. food words). */
  consumes: z.array(ItemIdSchema),
  sprite: ContentIdSchema,
  /** Read by name: `appeal` (residents: draws visitors), `carePerDay` (staff: homes fed per day). */
  stats: StatsSchema,
});
export type AgentDef = z.infer<typeof AgentDefSchema>;

/**
 * A word that describes an agent stat range, e.g. "hungrig" ⇔ hunger ≥ 60.
 * Lets events pick the word that matches the simulated state.
 */
export const DescriptorSchema = z.strictObject({
  itemId: ItemIdSchema,
  stat: z.string().regex(/^[a-z][A-Za-z]*$/u),
  min: z.number().optional(),
  max: z.number().optional(),
});
export type Descriptor = z.infer<typeof DescriptorSchema>;

// ---------------------------------------------------------------- events

/**
 * Effect on the simulation. Targets: `resource:<id>`, `slot:<slot>.<stat>`
 * (the agent/item bound to a slot), `global:<stat>`. Interpreted by the
 * simulation (M4); validated here only for references.
 */
export const EffectSchema = z.strictObject({
  target: z.string().regex(/^(resource|slot|global):[A-Za-z0-9.-]+$/u),
  op: z.enum(['add', 'multiply']),
  value: z.number(),
});
export type Effect = z.infer<typeof EffectSchema>;

export const ReactionSchema = z.strictObject({
  id: ContentIdSchema,
  /** Per language; may use the event's slots, e.g. "Feed the {animal:pl}". */
  label: LocalizedSchema,
  /**
   * Whether this is a sensible reaction to the event text. Either fixed, or
   * depending on which item fills a slot (e.g. only when the mood is "hungrig").
   */
  appropriate: z.union([
    z.boolean(),
    z.strictObject({ slot: z.string().min(1), items: z.array(ItemIdSchema).min(1) }),
  ]),
  effects: z.array(EffectSchema),
});
export type Reaction = z.infer<typeof ReactionSchema>;

/** Which items may fill a slot: a whole vocabulary set or an explicit list. */
export const SlotSchema = z.union([
  z.strictObject({ set: ContentIdSchema }),
  z.strictObject({ items: z.array(ItemIdSchema).min(1) }),
]);
export type Slot = z.infer<typeof SlotSchema>;

export const EventTemplateSchema = z.strictObject({
  id: ContentIdSchema,
  /** Simulation trigger key, e.g. `agent.mood`, `supplier.offer`. */
  trigger: z.string().regex(/^[a-z]+(\.[a-z-]+)*$/u),
  /** Relative frequency among events with the same trigger. */
  weight: z.number().positive(),
  cefr: CefrSchema,
  /**
   * Text per language; target language required, base language recommended.
   * Placeholders: `{slot}`, `{slot:form}`, `{^slot:form}` (capitalise).
   */
  text: LocalizedSchema,
  slots: z.record(z.string().regex(/^[a-zA-Z][\w-]*$/u), SlotSchema),
  reactions: z.array(ReactionSchema),
});
export type EventTemplate = z.infer<typeof EventTemplateSchema>;

// ---------------------------------------------------------------- unlocks

export const UnlockConditionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('vocabMastery'),
    set: ContentIdSchema,
    min: z.number().min(0).max(1),
  }),
  z.strictObject({ kind: z.literal('resource'), resource: ContentIdSchema, min: z.number() }),
  z.strictObject({
    kind: z.literal('structureCount'),
    structure: ContentIdSchema,
    min: z.number().int().positive(),
  }),
]);
export type UnlockCondition = z.infer<typeof UnlockConditionSchema>;

export const ENTITY_KINDS = ['structure', 'agent'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

/** All conditions must hold. An entity is unlocked if any rule naming it holds; unnamed entities start unlocked. */
export const UnlockRuleSchema = z.strictObject({
  id: ContentIdSchema,
  unlocks: z.array(z.strictObject({ kind: z.enum(ENTITY_KINDS), id: ContentIdSchema })).min(1),
  requires: z.array(UnlockConditionSchema).min(1),
});
export type UnlockRule = z.infer<typeof UnlockRuleSchema>;

// ---------------------------------------------------------------- commands

export const COMMAND_ACTIONS = ['feed', 'build', 'addAgent', 'buy'] as const;
export type CommandAction = (typeof COMMAND_ACTIONS)[number];

const SlotsSchema = z.record(z.string().regex(/^[a-zA-Z][\w-]*$/u), SlotSchema);

/**
 * A sentence the player builds from word tiles to give an order. `text` holds the
 * target-language sentence and the base-language instruction. `{target}` is what
 * the action is about: the animal to feed or add, the structure to build, the
 * resource to buy. Further `slots` are bound to the situation: mood words must
 * describe the animals, food slots get something they eat. `distractors` are
 * extra wrong tiles, typically wrong verb forms (they count as conjugation slips).
 * `concepts` are what the sentence practises beyond words and endings (e.g.
 * verb-final order after "weil").
 */
export const CommandTemplateSchema = z.strictObject({
  id: ContentIdSchema,
  action: z.enum(COMMAND_ACTIONS),
  cefr: CefrSchema,
  text: LocalizedSchema,
  slots: SlotsSchema.default({}),
  concepts: z.array(ConceptIdSchema).default([]),
  distractors: z.array(z.string().min(1)).default([]),
});
export type CommandTemplate = z.infer<typeof CommandTemplateSchema>;

// ---------------------------------------------------------------- grammar drills

/**
 * A grammar exercise built from a sentence. With a [gap] in the target text it
 * is a gap-fill: `[{animal:acc.pl.def}]` asks for that form (wrong choices are
 * other forms of the word), `[im|ins|in den]` offers fixed choices, the first
 * one right. Without a gap the player builds the whole sentence from word
 * tiles (word order). `code` classifies wrong fixed choices; `note` explains
 * the rule after answering.
 */
export const DrillSchema = z.strictObject({
  id: ContentIdSchema,
  cefr: CefrSchema,
  concept: ConceptIdSchema,
  text: LocalizedSchema,
  slots: SlotsSchema.default({}),
  code: ErrorCodeSchema.optional(),
  note: LocalizedSchema.optional(),
});
export type Drill = z.infer<typeof DrillSchema>;

// ---------------------------------------------------------------- pack

export const ThemePackSchema = z.strictObject({
  id: ContentIdSchema,
  version: z.string().regex(/^\d+\.\d+\.\d+$/u),
  name: LocalizedSchema,
  languages: z.strictObject({ target: LangCodeSchema, base: LangCodeSchema }),
  items: z.array(LearningItemSchema),
  vocabSets: z.array(VocabSetSchema),
  resources: z.array(ResourceDefSchema),
  structures: z.array(StructureDefSchema),
  agents: z.array(AgentDefSchema),
  descriptors: z.array(DescriptorSchema).default([]),
  eventTemplates: z.array(EventTemplateSchema),
  unlockRules: z.array(UnlockRuleSchema),
  commands: z.array(CommandTemplateSchema).default([]),
  drills: z.array(DrillSchema).default([]),
  assets: z.record(ContentIdSchema, AssetSchema),
  /** Free-form tuning numbers read by the simulation. */
  balancing: z.record(z.string().min(1), z.number()),
});
export type ThemePack = z.infer<typeof ThemePackSchema>;
/** What pack authors write (plain strings instead of branded ids). */
export type ThemePackInput = z.input<typeof ThemePackSchema>;
