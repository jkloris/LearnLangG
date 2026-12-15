import { z } from 'zod';
import { CefrSchema } from '../language/items.js';

/**
 * Breeding colour varieties of one species (parrots). Each animal carries two
 * alleles per gene, one from each parent; what shows is read off the genes.
 * The player pairs animals in breeding cages, moves them between homes, keeps
 * the stud book and sends young to other zoos: each of these is a sentence
 * in the target language, from a family of phrasings that rotate.
 * Nothing here knows the language or the species.
 */

const Id = z.string().min(1);
const Text = z.string().min(1);

/** How one expressed variant of a gene looks: a word (adjective item) for a body region and a colour. */
export const LookSchema = z.strictObject({
  region: Id,
  /** Learning item (an adjective) naming it, e.g. `blau`. */
  word: Id,
  /** CSS colour for drawing; absent: the region keeps its colour (a pattern). */
  color: z.string().optional(),
});
export type Look = z.infer<typeof LookSchema>;

export const GeneSchema = z.strictObject({
  id: Id,
  /** Dominant first: an animal shows the first of its two alleles in this order (unless codominant). */
  alleles: z.array(z.strictObject({ id: Id, freq: z.number().min(0).max(1) })).min(2),
  /** Both alleles show together: the look is keyed by the pair (`RY`) in allele order. */
  codominant: z.boolean().default(false),
  /** How each expressed variant looks; a variant missing here changes nothing. Later genes win a region. */
  looks: z.record(z.string(), LookSchema),
  /** A new allele may appear in a young animal (a mutation). */
  mutation: z.strictObject({ allele: Id, chance: z.number().min(0).max(1) }).optional(),
  /** Hidden recessive allele the stud book names, e.g. "das Blau-Gen" ("tragen" facts). */
  carrier: z.strictObject({ allele: Id, phrase: Text, en: Text }).optional(),
});
export type Gene = z.infer<typeof GeneSchema>;

export const HUSBANDRY_TASKS = ['pair', 'unpair', 'move', 'record', 'send', 'odds'] as const;
export type HusbandryTask = (typeof HUSBANDRY_TASKS)[number];

/**
 * One phrasing of a task. Literal placeholders are filled before the tiles
 * are made: `{a}`, `{b}` (names), `{to}` / `{from}` (ordinal stems of homes,
 * e.g. `zweit`), `{num}` (the target home's number), `{fact}` (a carrier
 * phrase both share), `{zoo}`, `{city}`, `{mother}`, `{father}`, and the
 * animal's sex placeholders (`{sex}`, `{sexEn}`, pronouns). Region slots (`{body:acc.sg.indef.m}`, `{trait:pred}`)
 * are the animal's colour words, with their endings to choose.
 */
export const PhrasingSchema = z.strictObject({
  id: Id,
  task: z.enum(HUSBANDRY_TASKS),
  level: CefrSchema,
  text: Text,
  /** The instruction in the learner's language (same literal placeholders). */
  en: Text,
  concepts: z.array(Id).default([]),
  /** Wrong forms offered as tiles (a slip), same placeholders. */
  slips: z.array(Text).default([]),
  /** Wrong words that change the meaning (a major error), e.g. other numbers in odds. */
  wrong: z.array(Text).default([]),
  /** Needs a true `{fact}`: a carrier allele both animals have. */
  fact: z.boolean().default(false),
  /** Only for an animal showing something in this region (e.g. `pattern`). */
  region: Id.optional(),
  /** Odds phrasings: how many of four young (1–3) the sentence says. */
  quarters: z.number().int().min(1).max(3).optional(),
  /** Odds phrasings: the regions whose look it can ask about (default: any). */
  regions: z.array(Id).optional(),
});
export type Phrasing = z.infer<typeof PhrasingSchema>;

const SexSchema = z.strictObject({
  word: Text,
  en: Text,
  literals: z.record(z.string(), Text).default({}),
});

/** A letter from another zoo asking for an animal that looks a certain way. */
export const LetterSchema = z.strictObject({
  level: CefrSchema,
  /**
   * Target language; `{zoo}`, `{city}`, `{reward}` and region slots of the
   * wanted look. Only the regions it names are asked for.
   */
  text: Text,
  en: Text,
});
export type Letter = z.infer<typeof LetterSchema>;

export const BreedingPackSchema = z.strictObject({
  id: Id,
  /** The agent definition it breeds. */
  species: Id,
  /** The furnishing that is a breeding cage. */
  cage: Id,
  /** Daily chance of young for a home without a pair in a cage (two grown-ups of each sex). */
  naturalChance: z.number().min(0).max(1),
  /** Daily chance with at least one pair in a cage (more cages: not more likely). */
  cageChance: z.number().min(0).max(1),
  genes: z.array(GeneSchema).min(1),
  /** Base colour per region, before any gene (for drawing). */
  regions: z.record(z.string(), z.string()),
  names: z.array(Text).min(8),
  /**
   * Per sex: the word (`{sex}`), the learner-language word (`{sexEn}`) and
   * further literal placeholders such as pronouns (`{pro}` → sie / ihn).
   */
  sexes: z.strictObject({ f: SexSchema, m: SexSchema }),
  /** Fixed noun slots every phrasing may use, e.g. `kaefig` → the Zuchtkäfig item. */
  nouns: z.record(z.string(), Id).default({}),
  zoos: z.array(z.strictObject({ name: Text, city: Text })).min(2),
  /** Ordinal stems for homes, first home first (`erst`, `zweit`, …). */
  ordinals: z.array(Text).min(2),
  offers: z.strictObject({
    /** Daily chance of a new letter while fewer than `max` are open. */
    chance: z.number().min(0).max(1),
    max: z.number().int().min(1),
    days: z.number().int().min(1),
    /** Paid for a fitting animal, times 1 + the rarity of the look. */
    reward: z.number().int().positive(),
  }),
  letters: z.array(LetterSchema).min(1),
  phrasings: z.array(PhrasingSchema).min(1),
  /** Perfect uses before a phrasing counts as learnt (others come first). */
  master: z.number().int().min(1).default(2),
  /** Perfect stud-book entries before the keepers write them on their own. */
  routine: z.number().int().min(1).default(3),
});
export type BreedingPackInput = z.input<typeof BreedingPackSchema>;
export type BreedingPack = z.infer<typeof BreedingPackSchema>;
