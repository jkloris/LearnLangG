import { z } from 'zod';
import { CefrSchema } from '../language/items.js';

/**
 * A card game pack: the deck and its names, where it is played, what packs
 * hold, and the prizes Jetons buy. Prizes either help in a game (helpers) or
 * in the theme's world (boosts, activated by building a target-language
 * sentence), or are rare items found in packs.
 */

const Id = z.string().min(1);
const Text = z.string().min(1);
const Names = z.strictObject({ target: Text, base: Text });

export const CardSuitSchema = z.strictObject({
  id: Id,
  role: z.enum(['monster', 'weapon', 'potion']),
  name: Text,
  /** Drawn symbol, e.g. ♠. */
  symbol: Text,
  color: z.string().min(1),
  ranks: z.array(z.number().int().min(1).max(20)).min(1),
});

/** A sentence that activates a boost: built from tiles, like other commands. */
export const BoostPhrasingSchema = z.strictObject({
  level: CefrSchema,
  text: Text,
  en: Text,
  concepts: z.array(Id).min(1),
  /** Near-miss words offered among the tiles. */
  slips: z.array(Text).default([]),
});
export type BoostPhrasing = z.infer<typeof BoostPhrasingSchema>;

export const PrizeEffectSchema = z.discriminatedUnion('kind', [
  /** Helpers, used during a game. */
  z.strictObject({ kind: z.literal('hint') }),
  z.strictObject({ kind: z.literal('secondChance') }),
  z.strictObject({ kind: z.literal('peek') }),
  /** Boosts in the world. */
  z.strictObject({ kind: z.literal('resource'), resource: Id, amount: z.number().positive() }),
  z.strictObject({ kind: z.literal('visitors'), share: z.number().positive() }),
  z.strictObject({ kind: z.literal('healAll') }),
  z.strictObject({ kind: z.literal('work'), amount: z.number().int().positive() }),
  /** Young from a caged pair the next evening (needs the pair). */
  z.strictObject({ kind: z.literal('luckyEgg') }),
  /** A creature from a partner zoo, with random genes (needs a home with room). */
  z.strictObject({ kind: z.literal('creature'), agent: Id }),
]);
export type PrizeEffect = z.infer<typeof PrizeEffectSchema>;

export const PrizeSchema = z.strictObject({
  id: Id,
  name: Names,
  /** What it does, in the learner's language. */
  info: Text,
  /** Jetons; missing: only found in packs. */
  price: z.number().int().positive().optional(),
  effect: PrizeEffectSchema,
  /** Boosts: sentences to build before it works (one is picked). */
  phrasings: z.array(BoostPhrasingSchema).default([]),
});
export type Prize = z.infer<typeof PrizeSchema>;

const ColorName = z.strictObject({
  /** Adjective stem: `dunkelblau`, `golden`. */
  name: Text,
  color: z.string().min(1),
});

export const SleeveCatalogSchema = z.strictObject({
  palettes: z
    .array(
      z.strictObject({
        name: Text,
        colors: z.tuple([z.string().min(1), z.string().min(1)]),
        inks: z.array(ColorName).min(1),
      }),
    )
    .min(1),
  /** Pattern names in the dative plural (`Punkten`), as after `mit`. */
  patterns: z.array(z.strictObject({ id: Id, name: Text })).min(1),
  /** Border phrases in the dative (`einem Kordelrand`). */
  borders: z.array(z.strictObject({ id: Id, name: Text })).min(1),
  /** Creatures (agent ids) that can be a sleeve's emblem. */
  emblems: z.array(Id).default([]),
  /** Adjective stems of the finishes 0–3: matt, …, schimmernd. */
  finishes: z.tuple([Text, Text, Text, Text]),
});
export type SleeveCatalog = z.infer<typeof SleeveCatalogSchema>;

export const CardGamePackSchema = z.strictObject({
  id: Id,
  name: Names,
  /** Structures where it is played. */
  hosts: z.array(Id).min(1),
  /** Where packs and prizes are sold. */
  shops: z.array(Id).min(1),
  suits: z.array(CardSuitSchema).min(1),
  /** Names of ranks that are not plain numbers: `{ 11: 'Bube' }`. */
  rankNames: z.record(z.string(), Text).default({}),
  /** How the jokers look (Donsol plays with two). */
  joker: z.strictObject({ name: Text, symbol: Text, color: z.string().min(1) }),
  sleeves: SleeveCatalogSchema,
  /** Creatures (agent ids) with stickers. */
  stickers: z.array(Id).default([]),
  prizes: z.array(PrizeSchema).default([]),
  /** Prize ids that packs can hold as rare items. */
  rareItems: z.array(Id).default([]),
});
export type CardGamePackInput = z.input<typeof CardGamePackSchema>;
export type CardGamePack = z.infer<typeof CardGamePackSchema>;

/** The sleeve part counts of a catalog (for rolling). */
export function sleeveParts(c: SleeveCatalog): {
  palettes: number;
  patterns: number;
  inks: number;
  borders: number;
  emblems: number;
} {
  return {
    palettes: c.palettes.length,
    patterns: c.patterns.length,
    inks: Math.min(...c.palettes.map((p) => p.inks.length)),
    borders: c.borders.length,
    emblems: c.emblems.length,
  };
}
