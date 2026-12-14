import type { Cefr, ThemePackInput } from '@sprachzoo/core';

export type ItemInput = ThemePackInput['items'][number];
export type EventInput = ThemePackInput['eventTemplates'][number];
export type ReactionInput = EventInput['reactions'][number];
export type EffectInput = ReactionInput['effects'][number];

interface CommonOptions {
  readonly cefr?: Cefr;
  readonly concepts?: readonly string[];
  /** Further accepted English translations. */
  readonly also?: readonly string[];
}

interface NounOptions extends CommonOptions {
  /**
   * n-declension (schwache Deklination): acc/dat/gen singular take -(e)n,
   * which for these nouns equals the plural (der Löwe → den/dem/des Löwen).
   */
  readonly weak?: boolean;
  /** Genitive singular for masculine/neuter nouns (des Pinguins). */
  readonly genSg?: string;
  /**
   * Used as a mass although it has a plural: an amount is the singular
   * ("Gib den Zebras Gras", not "Gräser").
   */
  readonly mass?: boolean;
}

/**
 * A German noun. English `sg`/`pl` are bare forms used by event translations;
 * the translate-word prompt is "the <sg>".
 */
export function noun(
  id: string,
  lemma: string,
  gender: 'm' | 'f' | 'n',
  plural: string | null,
  en: { readonly sg: string; readonly pl?: string },
  topic: string,
  options: NounOptions = {},
): ItemInput {
  const forms: Record<string, string> = {};
  if (options.weak) {
    if (plural === null) throw new Error(`weak noun "${id}" needs a plural`);
    forms['acc.sg'] = plural;
    forms['dat.sg'] = plural;
    forms['gen.sg'] = plural;
  }
  if (options.genSg !== undefined) forms['gen.sg'] = options.genSg;
  if (options.mass) forms.some = lemma;
  const concepts = [...(options.concepts ?? []), ...(options.weak ? ['grammar.n-declension'] : [])];
  return {
    kind: 'word',
    id,
    tags: { topics: [topic], cefr: options.cefr ?? 'A1', pos: 'noun', concepts },
    lemma,
    features: { gender, plural },
    ...(Object.keys(forms).length > 0 ? { forms } : {}),
    translations: { en: [`the ${en.sg}`, ...(options.also ?? [])] },
    translationForms: {
      en: {
        sg: en.sg,
        some: options.mass ? en.sg : (en.pl ?? en.sg),
        ...(en.pl !== undefined ? { pl: en.pl } : {}),
      },
    },
  };
}

interface VerbOptions extends CommonOptions {
  /** Separable prefix (auf for aufräumen). */
  readonly prefix?: string;
  /** Irregular forms: pres.2sg, pres.3sg, imp.sg, part (without prefix), … */
  readonly forms?: Readonly<Record<string, string>>;
  /** Perfekt with sein (er ist gelaufen); haben otherwise. */
  readonly sein?: boolean;
  /** What the object is: acc, dat, dat+acc, or a preposition and its case (auf+acc). */
  readonly governs?: string;
}

/**
 * A German verb. English: `inf` (feed), `s` (feeds), `past` participle (fed);
 * the translate prompt is "to <inf>".
 */
export function verb(
  id: string,
  lemma: string,
  en: { readonly inf: string; readonly s: string; readonly past: string },
  topic: string,
  options: VerbOptions = {},
): ItemInput {
  const enForms: Record<string, string> = { inf: en.inf, part: en.past, 'pres.3sg': en.s };
  for (const p of ['1sg', '2sg', '1pl', '2pl', '3pl']) enForms[`pres.${p}`] = en.inf;
  return {
    kind: 'word',
    id,
    tags: {
      topics: [topic],
      cefr: options.cefr ?? 'A1',
      pos: 'verb',
      concepts: [
        ...(options.concepts ?? []),
        ...(options.prefix ? ['grammar.separable-verbs'] : []),
      ],
    },
    lemma,
    features: {
      ...(options.prefix ? { prefix: options.prefix } : {}),
      ...(options.sein ? { aux: 'sein' } : {}),
      ...(options.governs ? { governs: options.governs } : {}),
    },
    ...(options.forms ? { forms: { ...options.forms } } : {}),
    translations: { en: [`to ${en.inf}`, ...(options.also ?? [])] },
    translationForms: { en: enForms },
  };
}

export function adjective(
  id: string,
  lemma: string,
  en: string,
  topic: string,
  options: CommonOptions = {},
): ItemInput {
  return {
    kind: 'word',
    id,
    tags: {
      topics: [topic],
      cefr: options.cefr ?? 'A1',
      pos: 'adjective',
      concepts: [...(options.concepts ?? [])],
    },
    lemma,
    features: {},
    translations: { en: [en, ...(options.also ?? [])] },
  };
}

export function phrase(
  id: string,
  text: string,
  en: string,
  topic: string,
  options: CommonOptions = {},
): ItemInput {
  return {
    kind: 'phrase',
    id,
    tags: { topics: [topic], cefr: options.cefr ?? 'A1', concepts: [...(options.concepts ?? [])] },
    text,
    translations: { en: [en, ...(options.also ?? [])] },
  };
}

/**
 * Reaction offered for an event: what the player says (German) and its English
 * translation. `appropriate` may depend on which item fills a slot.
 */
export function reaction(
  id: string,
  de: string,
  en: string,
  appropriate: ReactionInput['appropriate'],
  effects: readonly EffectInput[] = [],
): ReactionInput {
  return { id, label: { de, en }, appropriate, effects: [...effects] };
}

export function when(slot: string, ...items: string[]): { slot: string; items: string[] } {
  return { slot, items };
}

export function effect(target: string, value: number, op: 'add' | 'multiply' = 'add'): EffectInput {
  return { target, op, value };
}

type AgentInput = ThemePackInput['agents'][number];
type Needs = NonNullable<AgentInput['needs']>;

/** An animal that lives in `home`, drawn with the sprite of its own id. */
export const animal = (
  id: string,
  home: string,
  cost: number,
  feedPerDay: number,
  consumes: string[],
  appeal: number,
  life: readonly [adultAge: number, lifespan: number, breedChance: number],
  needs: Needs,
): AgentInput => ({
  id,
  itemId: id,
  role: 'animal',
  cost: { geld: cost },
  upkeep: { futter: feedPerDay },
  housedIn: [home],
  consumes,
  sprite: id,
  stats: { appeal, adultAge: life[0], lifespan: life[1], breedChance: life[2] },
  needs,
});
