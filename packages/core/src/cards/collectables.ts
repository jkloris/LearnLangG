import type { Rng } from '../shared/rng.js';

/**
 * Things to collect from packs: card sleeves put together from parts (so
 * there are hundreds without drawing each), stickers of the theme's
 * creatures, and rare items. Core only rolls and names the combination; the
 * theme says what the parts look like and how they are called.
 */

export const RARITIES = ['common', 'uncommon', 'rare', 'epic'] as const;
export type Rarity = (typeof RARITIES)[number];

/** How many of each part the theme offers (indices into its lists). */
export interface SleeveParts {
  readonly palettes: number;
  readonly patterns: number;
  /** Pattern colours per palette. */
  readonly inks: number;
  readonly borders: number;
  readonly emblems: number;
}

/**
 * One sleeve. `finish` follows the rarity: 0 plain (common, uncommon),
 * 1 gradient or 2 metallic (rare), 3 shimmering (epic). Commons have no emblem.
 */
export interface SleeveDesign {
  readonly palette: number;
  readonly pattern: number;
  readonly ink: number;
  readonly border: number;
  /** −1: none. */
  readonly emblem: number;
  readonly finish: 0 | 1 | 2 | 3;
}

export function sleeveRarity(d: SleeveDesign): Rarity {
  if (d.finish === 3) return 'epic';
  if (d.finish > 0) return 'rare';
  return d.emblem >= 0 ? 'uncommon' : 'common';
}

/** Stable text form, stored in saves: `s.3.5.1.2.7.0`. */
export function sleeveCode(d: SleeveDesign): string {
  return `s.${d.palette}.${d.pattern}.${d.ink}.${d.border}.${d.emblem}.${d.finish}`;
}

export function parseSleeveCode(code: string, parts: SleeveParts): SleeveDesign | undefined {
  const m = /^s\.(\d+)\.(\d+)\.(\d+)\.(\d+)\.(-1|\d+)\.([0-3])$/u.exec(code);
  if (!m) return undefined;
  const [palette, pattern, ink, border, emblem, finish] = m.slice(1).map(Number);
  if (
    palette === undefined ||
    pattern === undefined ||
    ink === undefined ||
    border === undefined ||
    emblem === undefined ||
    (finish !== 0 && finish !== 1 && finish !== 2 && finish !== 3)
  ) {
    return undefined;
  }
  const inRange = (v: number, n: number) => v >= 0 && v < n;
  if (
    !inRange(palette, parts.palettes) ||
    !inRange(pattern, parts.patterns) ||
    !inRange(ink, parts.inks) ||
    !inRange(border, parts.borders) ||
    !(emblem === -1 || inRange(emblem, parts.emblems))
  ) {
    return undefined;
  }
  return { palette, pattern, ink, border, emblem, finish };
}

export function rollSleeve(rng: Rng, parts: SleeveParts, rarity: Rarity): SleeveDesign {
  const finish = rarity === 'epic' ? 3 : rarity === 'rare' ? (rng.next() < 0.5 ? 1 : 2) : 0;
  const emblem = rarity === 'common' || parts.emblems === 0 ? -1 : rng.int(0, parts.emblems);
  return {
    palette: rng.int(0, parts.palettes),
    pattern: rng.int(0, parts.patterns),
    ink: rng.int(0, parts.inks),
    border: rng.int(0, parts.borders),
    emblem,
    finish,
  };
}

/** How many different sleeves of a rarity the parts allow. */
export function sleeveCount(parts: SleeveParts, rarity: Rarity): number {
  const base = parts.palettes * parts.patterns * parts.inks * parts.borders;
  const emblems = Math.max(1, parts.emblems);
  if (rarity === 'common') return base;
  if (rarity === 'uncommon') return base * emblems;
  return base * emblems * (rarity === 'rare' ? 2 : 1);
}

export type Collectable =
  | { readonly kind: 'sleeve'; readonly code: string; readonly rarity: Rarity }
  /** A sticker of a creature (agent id); `gold` ones are rare. */
  | { readonly kind: 'sticker'; readonly id: string; readonly gold: boolean }
  /** A rare item from the theme (e.g. a bird from a partner zoo). */
  | { readonly kind: 'item'; readonly id: string };

export const collectableKey = (c: Collectable): string =>
  c.kind === 'sleeve'
    ? c.code
    : c.kind === 'sticker'
      ? `${c.gold ? 'g' : 't'}.${c.id}`
      : `i.${c.id}`;

export function isRare(c: Collectable): boolean {
  if (c.kind === 'sleeve') return c.rarity === 'rare' || c.rarity === 'epic';
  return c.kind === 'item' || c.gold;
}

export interface PackSources {
  readonly sleeves: SleeveParts;
  readonly stickers: readonly string[];
  /** Rare items a pack can hold (any of them, as often as the others). */
  readonly rareItems: readonly string[];
}

export interface PackRules {
  readonly size: number;
  /** Chance per item to be rare. */
  readonly rareChance: number;
  /** The `pity`-th pack in a row without a rare item gets one. */
  readonly pity: number;
  /** Share of sleeves among the ordinary items (the rest are stickers). */
  readonly sleeveShare: number;
  /** Share of uncommon (with emblem) among ordinary sleeves. */
  readonly uncommonShare: number;
  /** Share of epic among rare sleeves. */
  readonly epicShare: number;
}

export const DEFAULT_PACK_RULES: PackRules = {
  size: 4,
  rareChance: 0.06,
  pity: 5,
  sleeveShare: 0.55,
  uncommonShare: 0.3,
  epicShare: 0.25,
};

export interface Pack {
  readonly items: readonly Collectable[];
  /** Packs in a row without a rare item, after this one. */
  readonly sinceRare: number;
}

/** Rolls a pack; the pity count guarantees a rare item now and then. */
export function rollPack(
  rng: Rng,
  sources: PackSources,
  sinceRare: number,
  rules: PackRules = DEFAULT_PACK_RULES,
): Pack {
  const rare = Array.from({ length: rules.size }, () => rng.next() < rules.rareChance);
  if (!rare.some(Boolean) && sinceRare + 1 >= rules.pity) rare[rng.int(0, rules.size)] = true;
  const items = rare.map((r) =>
    r ? rareItem(rng, sources, rules) : commonItem(rng, sources, rules),
  );
  return { items, sinceRare: items.some(isRare) ? 0 : sinceRare + 1 };
}

function commonItem(rng: Rng, sources: PackSources, rules: PackRules): Collectable {
  if (sources.stickers.length === 0 || rng.next() < rules.sleeveShare) {
    const rarity: Rarity = rng.next() < rules.uncommonShare ? 'uncommon' : 'common';
    const code = sleeveCode(rollSleeve(rng, sources.sleeves, rarity));
    return { kind: 'sleeve', code, rarity };
  }
  return { kind: 'sticker', id: rng.pick(sources.stickers), gold: false };
}

function rareItem(rng: Rng, sources: PackSources, rules: PackRules): Collectable {
  const kinds = [
    'sleeve',
    ...(sources.stickers.length > 0 ? ['sticker'] : []),
    ...(sources.rareItems.length > 0 ? ['item'] : []),
  ];
  const kind = rng.pick(kinds);
  if (kind === 'sticker') return { kind: 'sticker', id: rng.pick(sources.stickers), gold: true };
  if (kind === 'item') return { kind: 'item', id: rng.pick(sources.rareItems) };
  const rarity: Rarity = rng.next() < rules.epicShare ? 'epic' : 'rare';
  return { kind: 'sleeve', code: sleeveCode(rollSleeve(rng, sources.sleeves, rarity)), rarity };
}
