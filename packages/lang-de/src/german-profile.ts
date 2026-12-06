import {
  articleFor,
  conceptId,
  sameStrict,
  stripDiacritics,
  type AlternateForm,
  type ConceptId,
  type ConceptSlot,
  type LanguageProfile,
  type LearningItem,
  type NormalizedText,
  type WordItem,
} from '@sprachzoo/core';
import { z } from 'zod';

export const GERMAN_CONCEPTS = {
  vocabulary: conceptId('vocabulary'),
  gender: conceptId('grammar.gender'),
  casing: conceptId('orthography.noun-capitalisation'),
  diacritics: conceptId('orthography.umlaut'),
  spelling: conceptId('orthography.spelling'),
  plural: conceptId('morphology.plural'),
} as const satisfies Readonly<Record<ConceptSlot, ConceptId>>;

export const GERMAN_ARTICLES = { m: 'der', f: 'die', n: 'das' } as const;

const NounFeaturesSchema = z.strictObject({
  gender: z.enum(['m', 'f', 'n']),
  /** null = no plural in use (e.g. "das Futter" in this sense). */
  plural: z.string().min(1).nullable(),
});

const lower = (text: string): string => text.normalize('NFC').toLocaleLowerCase('de');

/**
 * strict: ä≡ae, ö≡oe, ü≡ue, ß≡ss (keyboard substitutes and Swiss spelling are correct).
 * loose:  ä→a, ö→o, ü→u (a dropped umlaut is a minor error, not a different word).
 */
export function normalizeGerman(text: string): NormalizedText {
  const base = lower(text);
  const strict = base
    .replace(/ä/gu, 'ae')
    .replace(/ö/gu, 'oe')
    .replace(/ü/gu, 'ue')
    .replace(/ß/gu, 'ss');
  const loose = stripDiacritics(base.replace(/ß/gu, 'ss'));
  return { strict, loose };
}

const isUpper = (ch: string): boolean => ch !== ch.toLocaleLowerCase('de');

function validateGermanItem(item: LearningItem): string[] {
  if (item.kind !== 'word') return [];
  const where = `item "${item.id}"`;
  const pos = item.tags.pos;
  if (pos === undefined) return [`${where}: word items need tags.pos`];

  if (pos === 'noun') {
    const issues: string[] = [];
    const features = NounFeaturesSchema.safeParse(item.features);
    if (!features.success) {
      issues.push(
        ...features.error.issues.map(
          (i) => `${where}: features.${i.path.join('.') || '(root)'}: ${i.message}`,
        ),
      );
    }
    const first = Array.from(item.lemma)[0] ?? '';
    if (!isUpper(first)) issues.push(`${where}: German nouns are capitalised ("${item.lemma}")`);
    return issues;
  }

  return Object.keys(item.features).length > 0
    ? [`${where}: only nouns carry features for now (got ${Object.keys(item.features).join(', ')})`]
    : [];
}

export const germanProfile: LanguageProfile = {
  code: 'de',
  concepts: GERMAN_CONCEPTS,
  gender: { feature: 'gender', articles: GERMAN_ARTICLES, pluralArticle: 'die' },

  normalize: normalizeGerman,

  isCaseSignificant: (item: WordItem) => item.tags.pos === 'noun',

  casingMatches(item: WordItem, typed: string): boolean {
    const expected = Array.from(item.lemma)[0];
    const actual = Array.from(typed)[0];
    if (expected === undefined || actual === undefined) return false;
    return isUpper(expected) === isUpper(actual);
  },

  citationForm(item: WordItem): string {
    const article = articleFor(item, germanProfile);
    return article === undefined ? item.lemma : `${article} ${item.lemma}`;
  },

  alternateForms(item: WordItem): readonly AlternateForm[] {
    if (item.tags.pos !== 'noun') return [];
    const plural = item.features.plural;
    // Plural identical to singular (das Gehege → die Gehege) is not a distinguishable mistake.
    if (plural == null || sameStrict(germanProfile, plural, item.lemma)) return [];
    return [{ text: plural, code: 'WRONG_PLURAL', concept: GERMAN_CONCEPTS.plural }];
  },

  validateItem: validateGermanItem,
};
