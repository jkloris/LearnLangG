/**
 * Test-only fixtures: an invented language ("xx") that exercises every generic
 * feature (gender + articles, capitalised nouns, diacritics, plurals) without
 * putting real target-language content in core. Not exported from the package.
 */
import { conceptId, itemId } from '../language/ids.js';
import { ItemIndex } from '../language/item-index.js';
import type { LearningItem, WordItem } from '../language/items.js';
import { articleFor, sameStrict, type LanguageProfile } from '../language/profile.js';
import { stripDiacritics } from '../shared/text.js';
import type { LanguageEnv } from '../language/exercise.js';

const lower = (s: string): string => s.normalize('NFC').toLowerCase();
const isUpper = (ch: string): boolean => ch !== ch.toLowerCase();

export const TOY_CONCEPTS = {
  vocabulary: conceptId('vocabulary'),
  gender: conceptId('xx.gender'),
  casing: conceptId('xx.casing'),
  diacritics: conceptId('xx.diacritics'),
  spelling: conceptId('xx.spelling'),
  plural: conceptId('xx.plural'),
  wordOrder: conceptId('xx.word-order'),
  inflection: conceptId('xx.inflection'),
  conjugation: conceptId('xx.conjugation'),
};

export const toyProfile: LanguageProfile = {
  code: 'xx',
  concepts: TOY_CONCEPTS,
  gender: { feature: 'g', articles: { a: 'ka', b: 'ko' }, pluralArticle: 'ki' },
  normalize: (text) => ({ strict: lower(text), loose: stripDiacritics(lower(text)) }),
  isCaseSignificant: (item) => item.tags.pos === 'noun',
  casingMatches: (item, typed) =>
    isUpper(Array.from(item.lemma)[0] ?? '') === isUpper(Array.from(typed)[0] ?? ''),
  citationForm(item) {
    const article = articleFor(item, toyProfile);
    return article === undefined ? item.lemma : `${article} ${item.lemma}`;
  },
  alternateForms(item) {
    const plural = item.features.pl;
    if (plural == null || sameStrict(toyProfile, plural, item.lemma)) return [];
    return [{ text: plural, code: 'WRONG_PLURAL', concept: TOY_CONCEPTS.plural }];
  },
  validateItem: (item) =>
    item.kind === 'word' && item.tags.pos === undefined ? [`item "${item.id}": missing pos`] : [],
};

interface NounSpec {
  readonly id: string;
  readonly lemma: string;
  readonly g: 'a' | 'b';
  readonly pl: string | null;
  readonly en: readonly string[];
  readonly topics?: readonly string[];
  readonly cefr?: 'A1' | 'A2' | 'B1' | 'B2';
}

export function noun(spec: NounSpec): WordItem {
  return {
    kind: 'word',
    id: itemId(spec.id),
    tags: {
      topics: [...(spec.topics ?? ['animals'])],
      cefr: spec.cefr ?? 'A1',
      pos: 'noun',
      concepts: [],
    },
    lemma: spec.lemma,
    features: { g: spec.g, pl: spec.pl },
    translations: { en: [...spec.en] },
  };
}

export function adjective(id: string, lemma: string, en: string): WordItem {
  return {
    kind: 'word',
    id: itemId(id),
    tags: { topics: ['emotions'], cefr: 'A1', pos: 'adjective', concepts: [] },
    lemma,
    features: {},
    translations: { en: [en] },
  };
}

export const TOY_ITEMS: readonly LearningItem[] = [
  noun({ id: 'tor', lemma: 'Tor', g: 'a', pl: 'Tora', en: ['the gate'], topics: ['building'] }),
  noun({ id: 'mela', lemma: 'Méla', g: 'b', pl: 'Mélas', en: ['the apple'], topics: ['food'] }),
  noun({
    id: 'kastelo',
    lemma: 'Kastelo',
    g: 'a',
    pl: 'Kasteloj',
    en: ['the castle'],
    topics: ['building'],
  }),
  noun({
    id: 'burgo',
    lemma: 'Burgo',
    g: 'b',
    pl: null,
    en: ['the castle', 'the fort'],
    topics: ['building'],
  }),
  noun({ id: 'kato', lemma: 'Kato', g: 'a', pl: 'Katoj', en: ['the cat'] }),
  noun({
    id: 'katino',
    lemma: 'Katino',
    g: 'b',
    pl: 'Katinoj',
    en: ['the female cat'],
    cefr: 'A2',
  }),
  noun({ id: 'hundo', lemma: 'Hundo', g: 'b', pl: 'Hundoj', en: ['the dog'] }),
  noun({ id: 'sxafo', lemma: 'Sxafo', g: 'a', pl: 'Sxafo', en: ['the sheep'] }),
  adjective('rapida', 'rapida', 'fast'),
];

export function toyEnv(items: readonly LearningItem[] = TOY_ITEMS): LanguageEnv {
  return { target: toyProfile, baseLang: 'en', items: new ItemIndex(items) };
}
