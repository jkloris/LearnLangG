import type { ErrorCode } from './grading.js';
import type { ConceptId, LangCode } from './ids.js';
import type { LearningItem, WordItem } from './items.js';

/**
 * Two comparison keys for a piece of text. Both are case-insensitive.
 * - `strict`: spellings the language treats as equivalent are unified
 *   (e.g. German "ö" ≡ "oe", "ß" ≡ "ss"). Equal strict keys = correct.
 * - `loose`: additionally drops distinctions a learner might miss
 *   (e.g. umlauts). Equal loose keys only = minor spelling error.
 */
export interface NormalizedText {
  readonly strict: string;
  readonly loose: string;
}

export const CONCEPT_SLOTS = [
  'vocabulary',
  'gender',
  'casing',
  'diacritics',
  'spelling',
  'plural',
  /** Sentence-level: word order (e.g. verb-second). */
  'wordOrder',
  /** Case / agreement endings on articles and nouns. */
  'inflection',
  /** Verb forms. */
  'conjugation',
] as const;
export type ConceptSlot = (typeof CONCEPT_SLOTS)[number];

export interface GenderSystem {
  /** Key in `WordItem.features` that holds the gender value. */
  readonly feature: string;
  /** Gender value → definite article, in display order (e.g. m → der, f → die, n → das). */
  readonly articles: Readonly<Record<string, string>>;
  readonly pluralArticle?: string;
}

/** A form of a word that is a known, classifiable mistake when the base form was asked for. */
export interface AlternateForm {
  readonly text: string;
  readonly code: ErrorCode;
  readonly concept: ConceptId;
  /**
   * Articles that go with this form. When several alternates share a spelling
   * (German "Löwen": plural and accusative singular), the typed article decides.
   */
  readonly articles?: readonly string[];
}

/**
 * Everything language-specific the generic engine needs. Implemented by
 * language packages (e.g. `@sprachzoo/lang-de`); core never knows German.
 */
export interface LanguageProfile {
  readonly code: LangCode;
  /** Concept ids this language uses for the generic error categories. */
  readonly concepts: Readonly<Record<ConceptSlot, ConceptId>>;
  readonly gender?: GenderSystem;

  normalize(text: string): NormalizedText;
  /** Whether the casing of this word is part of correct spelling (German nouns). */
  isCaseSignificant(item: WordItem): boolean;
  /** Called only when `isCaseSignificant`; true if `typed` is cased correctly. */
  casingMatches(item: WordItem, typed: string): boolean;
  /** Dictionary form as the learner should produce it, e.g. "der Löwe". */
  citationForm(item: WordItem): string;
  alternateForms(item: WordItem): readonly AlternateForm[];
  /**
   * All inflected forms of a word keyed by form key (stored + derived), used by
   * templates. Without it, templates only see `item.forms`.
   */
  inflect?(item: WordItem): Readonly<Record<string, string>>;
  /**
   * What a modifier must agree with in `item` (German: the noun's gender). Templates
   * write `{adj:acc.pl.def@noun}`; the form key becomes `acc.pl.def.<agreement>`.
   */
  agreement?(item: WordItem): string | undefined;
  /**
   * Which mistake it is to use the form `actual` where `expected` was needed
   * (both form keys of the same word), e.g. `acc.sg.def` vs `dat.sg.def` → wrong case.
   */
  formError?(expected: string, actual: string): { code: ErrorCode; concept: ConceptId };
  /** Language-specific content checks; returns human-readable issues (empty = valid). */
  validateItem(item: LearningItem): readonly string[];
}

export function genderOf(item: WordItem, profile: LanguageProfile): string | undefined {
  const system = profile.gender;
  if (!system) return undefined;
  const value = item.features[system.feature];
  return value != null && value in system.articles ? value : undefined;
}

export function articleFor(item: WordItem, profile: LanguageProfile): string | undefined {
  const gender = genderOf(item, profile);
  return gender === undefined ? undefined : profile.gender?.articles[gender];
}

export function sameStrict(profile: LanguageProfile, a: string, b: string): boolean {
  return profile.normalize(a).strict === profile.normalize(b).strict;
}

export function sameLoose(profile: LanguageProfile, a: string, b: string): boolean {
  const na = profile.normalize(a);
  const nb = profile.normalize(b);
  return na.strict === nb.strict || na.loose === nb.loose;
}

/** True if the word contains distinctions that the loose key drops (umlauts, accents). */
export function hasDiacritics(profile: LanguageProfile, text: string): boolean {
  const n = profile.normalize(text);
  return n.strict !== n.loose;
}
