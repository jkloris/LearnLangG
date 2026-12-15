import { z } from 'zod';
import { CefrSchema } from '../language/items.js';

/**
 * A "build to order" activity: the player assembles something from parts (an
 * ice cream, a bouquet, a sandwich) for one or more customers, whose orders are
 * texts in the target language. Content packs describe the parts, the cast and
 * the order templates; core generates orders, checks what was handed over and
 * grades it. Nothing here knows the language or the subject.
 */

const Id = z.string().min(1);
const Text = z.string().min(1);
/** Named target-language phrases of a part or person: `{ dat: 'bunten Streuseln' }`. */
const Phrases = z.record(z.string(), Text);

/**
 * A place parts go into. `one`: exactly one part (a cup or a cone). `many`: an
 * ordered pile of up to `max` parts, repeats allowed (scoops). `set`: any
 * number of different parts (toppings).
 */
export const ActivitySlotSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('one'), id: Id, label: Text }),
  z.strictObject({
    kind: z.literal('many'),
    id: Id,
    label: Text,
    max: z.number().int().min(1),
    /** Fewest parts a build needs before it can be handed over. */
    min: z.number().int().min(0).default(1),
    /** Counting words for the parts, e.g. Kugel / Kugeln. */
    unit: z.strictObject({ sg: Text, pl: Text }),
  }),
  z.strictObject({ kind: z.literal('set'), id: Id, label: Text }),
]);
export type ActivitySlot = z.infer<typeof ActivitySlotSchema>;

/** When a part becomes available. Without any, it is there from the start. */
export const PartUnlockSchema = z.discriminatedUnion('kind', [
  /** The activity's reputation reached `min`. */
  z.strictObject({ kind: z.literal('reputation'), min: z.number().int().positive() }),
  z.strictObject({ kind: z.literal('research'), id: Id }),
  /** A structure of this kind is built (and finished). */
  z.strictObject({ kind: z.literal('structure'), id: Id }),
  z.strictObject({ kind: z.literal('stars'), min: z.number().int().min(1).max(5) }),
]);
export type PartUnlock = z.infer<typeof PartUnlockSchema>;

export const PartSchema = z.strictObject({
  id: Id,
  slot: Id,
  /** The learning item this part's word is, if any (answers count for it). */
  itemId: Id.optional(),
  /** Target-language name, as on the label. */
  name: Text,
  /** Further target-language forms used by templates, e.g. `in`, `acc`, `dat`. */
  phrases: Phrases.default({}),
  /** Description on the menu board (target language). */
  info: Text.optional(),
  /** Facts orders can ask about: `milk: true`, `sweet: 2`. */
  props: z.record(z.string(), z.union([z.boolean(), z.number()])).default({}),
  /** CSS colour for drawing. */
  color: z.string().default('#cccccc'),
  unlock: PartUnlockSchema.optional(),
  /** Where it comes from, in the learner's language (shown while locked). */
  source: Text.optional(),
});
export type Part = z.infer<typeof PartSchema>;

/** Someone who can stand at the counter. */
export const PersonSchema = z.strictObject({
  id: Id,
  /** Target-language forms: at least `nom`; templates also use `acc`, `dat`. */
  name: Phrases.refine((p) => p.nom !== undefined, 'a person needs a `nom` name'),
  sprite: Id,
  /** Drawing hints for the app (hue shift in degrees, a child). */
  hue: z.number().optional(),
  small: z.boolean().optional(),
});
export type Person = z.infer<typeof PersonSchema>;

/**
 * A condition on a part. `below`/`above` compare with the part bound to
 * another variable; `least`/`most` keep the extreme among the candidates that
 * pass the other conditions.
 */
export const PredicateSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('is'), prop: Id, value: z.union([z.boolean(), z.number()]) }),
  z.strictObject({ kind: z.literal('atMost'), prop: Id, value: z.number() }),
  z.strictObject({ kind: z.literal('atLeast'), prop: Id, value: z.number() }),
  z.strictObject({ kind: z.literal('below'), prop: Id, than: Id }),
  z.strictObject({ kind: z.literal('above'), prop: Id, than: Id }),
  z.strictObject({ kind: z.literal('least'), prop: Id }),
  z.strictObject({ kind: z.literal('most'), prop: Id }),
  z.strictObject({ kind: z.literal('not'), var: Id }),
]);
export type Predicate = z.infer<typeof PredicateSchema>;

/** A template variable: a part picked at random from those that fit. */
export const VarSchema = z.strictObject({
  slot: Id,
  where: z.array(PredicateSchema).default([]),
  /** The order finds this part sold out (it can't be handed over). */
  soldOut: z.boolean().optional(),
});
export type VarSpec = z.infer<typeof VarSchema>;

/** One wanted part: a variable's part, or any available part that fits. */
export const EntrySchema = z.union([
  z.strictObject({ var: Id }),
  z.strictObject({ where: z.array(PredicateSchema).min(1) }),
]);
export type Entry = z.infer<typeof EntrySchema>;

/** What one person wants, slot by slot. A slot left out may hold anything. */
export const WishSchema = z.strictObject({
  one: z.record(z.string(), EntrySchema).default({}),
  many: z.record(z.string(), z.array(EntrySchema).min(1)).default({}),
  /** Exactly these parts in the slot (empty: nothing). */
  set: z.record(z.string(), z.array(EntrySchema)).default({}),
  /** Said when the parts don't fit a description (instead of the generic line). */
  miss: Text.optional(),
});
export type Wish = z.infer<typeof WishSchema>;

/** A wish, or a choice between two by a fact about a variable's part. */
export const WantSchema = z.union([
  WishSchema,
  z.strictObject({
    if: z.strictObject({ var: Id, where: z.array(PredicateSchema).min(1) }),
    then: WishSchema,
    else: WishSchema,
  }),
]);
export type Want = z.infer<typeof WantSchema>;

/** Said when a handed-over thing contains a part that fits `where` (or is `var`'s part). */
export const ComplaintSchema = z.strictObject({
  where: z.array(PredicateSchema).optional(),
  var: Id.optional(),
  say: Text,
});
export type Complaint = z.infer<typeof ComplaintSchema>;

/** A question the player must ask before the customer says what they want. */
export const AskSchema = z.strictObject({
  /** The correct question first; the others are near misses. */
  options: z.array(Text).min(2),
  answer: Text,
});

/**
 * An order template. Text uses `{var}` (part name), `{var.form}` (part
 * phrase), `{role}` / `{role.form}` (person), and `*…*` around the words that
 * matter (highlighted when the player asks "Wie bitte?").
 */
export const OrderTemplateSchema = z.strictObject({
  id: Id,
  level: CefrSchema,
  /** Grammar concepts the order practises (they get the credit or the blame). */
  concepts: z.array(Id).min(1),
  /** Who stands at the counter: role → person id. The first role speaks unless `speaker` says. */
  cast: z.record(z.string(), Id),
  speaker: Id.optional(),
  text: Text,
  vars: z.record(z.string(), VarSchema).default({}),
  wants: z.record(z.string(), WantSchema),
  complaints: z.record(z.string(), z.array(ComplaintSchema)).default({}),
  ask: z.array(AskSchema).optional(),
  /** A note the player has (e.g. a notebook entry), same placeholders as `text`. */
  note: Text.optional(),
  /** Why copying words fails here, in the learner's language (shown afterwards). */
  trap: Text.optional(),
});
export type OrderTemplate = z.infer<typeof OrderTemplateSchema>;

/** Lines the customers say, with placeholders filled by the checker. */
export const LinesSchema = z.strictObject({
  /** `{want.<form>}`, `{got.<form>}`: a `one` slot holds the wrong part. */
  wrongOne: Text,
  /** `{want}` (number and unit), `{got}` (number word): wrong number in a `many` slot. */
  count: Text,
  /** `{want}`: a wanted part is missing from a `many` slot (name). */
  missingMany: Text,
  /** `{want.<form>}`: a wanted part is missing from a `set` slot. */
  missingSet: Text,
  /** `{got.<form>}`: a part in a `set` slot that wasn't wanted. */
  extraSet: Text,
  /** `{got}`: a part that fits no wish. */
  unwanted: Text,
  /** `{other.<form>}`: this one is meant for someone else. */
  forOther: Text,
  /** The player asked a wrongly formed question. */
  confused: Text,
  /** Before everything is handed over to a group, etc. */
  thanks: z.array(Text).min(1),
  /** Number words from 0 up to the largest `many` slot. */
  numbers: z.array(Text).min(2),
});
export type Lines = z.infer<typeof LinesSchema>;

/** One display column of the menu board: a numeric prop drawn as dots. */
export const BoardColumnSchema = z.strictObject({
  prop: Id,
  label: Text,
  max: z.number().int().positive(),
});

export const ActivityPackSchema = z.strictObject({
  id: Id,
  /** Target-language and learner-language names. */
  name: z.strictObject({ target: Text, base: Text }),
  /** Structures that host it: the player opens it there. */
  hosts: z.array(Id).min(1),
  /** How the app draws a build (`ice-cream`), else a generic stack. */
  look: Id.optional(),
  slots: z.array(ActivitySlotSchema).min(1),
  parts: z.array(PartSchema).min(1),
  /** The menu board: which `many` slot it lists, and which props as columns. */
  board: z
    .strictObject({ title: Text, slot: Id, columns: z.array(BoardColumnSchema).default([]) })
    .optional(),
  people: z.array(PersonSchema).min(1),
  templates: z.array(OrderTemplateSchema).min(1),
  lines: LinesSchema,
});
export type ActivityPackInput = z.input<typeof ActivityPackSchema>;
export type ActivityPack = z.infer<typeof ActivityPackSchema>;
