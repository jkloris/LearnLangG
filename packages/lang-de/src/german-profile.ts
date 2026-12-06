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
import {
  declineNoun,
  DEFINITE_ARTICLES,
  INDEFINITE_ARTICLES,
  nounForms,
  NounFeaturesSchema,
  STORABLE_NOUN_FORMS,
  type Case,
  type NounFeatures,
} from './declension.js';

export const GERMAN_CONCEPTS = {
  vocabulary: conceptId('vocabulary'),
  gender: conceptId('grammar.gender'),
  casing: conceptId('orthography.noun-capitalisation'),
  diacritics: conceptId('orthography.umlaut'),
  spelling: conceptId('orthography.spelling'),
  plural: conceptId('morphology.plural'),
  wordOrder: conceptId('syntax.word-order'),
  inflection: conceptId('grammar.case'),
  conjugation: conceptId('grammar.conjugation'),
} as const satisfies Readonly<Record<ConceptSlot, ConceptId>>;

/** Further German concepts used by grading and content tags. */
export const GERMAN_GRAMMAR = {
  case: conceptId('grammar.case'),
  nDeclension: conceptId('grammar.n-declension'),
  verbSecond: conceptId('syntax.verb-second'),
  questions: conceptId('syntax.questions'),
  negation: conceptId('syntax.negation'),
} as const;

export const GERMAN_ARTICLES = { m: 'der', f: 'die', n: 'das' } as const;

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

function nounFeatures(item: WordItem): NounFeatures | undefined {
  if (item.tags.pos !== 'noun') return undefined;
  const parsed = NounFeaturesSchema.safeParse(item.features);
  return parsed.success ? parsed.data : undefined;
}

function validateGermanItem(item: LearningItem): string[] {
  if (item.kind !== 'word') return [];
  const where = `item "${item.id}"`;
  const pos = item.tags.pos;
  if (pos === undefined) return [`${where}: word items need tags.pos`];
  const issues: string[] = [];
  const formKeys = Object.keys(item.forms ?? {});

  if (pos === 'noun') {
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
    for (const key of formKeys) {
      if (!(STORABLE_NOUN_FORMS as readonly string[]).includes(key)) {
        issues.push(
          `${where}: unknown noun form "${key}" (allowed: ${STORABLE_NOUN_FORMS.join(', ')})`,
        );
      }
    }
    if (features.success && features.data.plural === null && item.forms?.['dat.pl'] !== undefined) {
      issues.push(`${where}: dat.pl given for a noun without plural`);
    }
    return issues;
  }

  if (Object.keys(item.features).length > 0) {
    issues.push(
      `${where}: only nouns carry features for now (got ${Object.keys(item.features).join(', ')})`,
    );
  }
  if (formKeys.length > 0) issues.push(`${where}: only nouns carry forms for now`);
  return issues;
}

/**
 * Wrong forms a learner may give for the citation form:
 * - the plural (die Löwen) → WRONG_PLURAL
 * - an oblique singular that differs from the lemma (den Löwen) → WRONG_CASE_ENDING
 * Each carries its articles so "den Löwen" and "die Löwen" are told apart.
 */
function germanAlternateForms(item: WordItem): AlternateForm[] {
  const features = nounFeatures(item);
  if (!features) return [];
  const out: AlternateForm[] = [];
  const differs = (form: string): boolean => !sameStrict(germanProfile, form, item.lemma);

  // Plural identical to singular (das Gehege → die Gehege) is not a distinguishable mistake.
  if (features.plural !== null && differs(features.plural)) {
    out.push({
      text: features.plural,
      code: 'WRONG_PLURAL',
      concept: GERMAN_CONCEPTS.plural,
      articles: [DEFINITE_ARTICLES.pl.nom],
    });
  }
  const forms = nounForms(item, features);
  for (const c of ['acc', 'dat', 'gen'] as const satisfies readonly Case[]) {
    const form = forms[`${c}.sg`];
    if (form !== undefined && differs(form)) {
      out.push({
        text: form,
        code: 'WRONG_CASE_ENDING',
        concept: GERMAN_GRAMMAR.case,
        articles: [DEFINITE_ARTICLES[features.gender][c], INDEFINITE_ARTICLES[features.gender][c]],
      });
    }
  }
  return out;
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

  alternateForms: germanAlternateForms,

  inflect(item: WordItem): Readonly<Record<string, string>> {
    const features = nounFeatures(item);
    return features ? declineNoun(item, features) : { lemma: item.lemma };
  },

  validateItem: validateGermanItem,
};
