import type { WordItem } from '@sprachzoo/core';
import { z } from 'zod';

export const GENDERS = ['m', 'f', 'n'] as const;
export type Gender = (typeof GENDERS)[number];
export const CASES = ['nom', 'acc', 'dat', 'gen'] as const;
export type Case = (typeof CASES)[number];
export type GrammaticalNumber = 'sg' | 'pl';

export const NounFeaturesSchema = z.strictObject({
  gender: z.enum(GENDERS),
  /** null = no plural in use (e.g. "das Futter" in this sense). */
  plural: z.string().min(1).nullable(),
});
export type NounFeatures = z.infer<typeof NounFeaturesSchema>;

export const DEFINITE_ARTICLES: Readonly<Record<Gender | 'pl', Readonly<Record<Case, string>>>> = {
  m: { nom: 'der', acc: 'den', dat: 'dem', gen: 'des' },
  f: { nom: 'die', acc: 'die', dat: 'der', gen: 'der' },
  n: { nom: 'das', acc: 'das', dat: 'dem', gen: 'des' },
  pl: { nom: 'die', acc: 'die', dat: 'den', gen: 'der' },
};

export const INDEFINITE_ARTICLES: Readonly<Record<Gender, Readonly<Record<Case, string>>>> = {
  m: { nom: 'ein', acc: 'einen', dat: 'einem', gen: 'eines' },
  f: { nom: 'eine', acc: 'eine', dat: 'einer', gen: 'einer' },
  n: { nom: 'ein', acc: 'ein', dat: 'einem', gen: 'eines' },
};

/**
 * Noun forms a pack may store. Everything else is derived:
 * - acc.sg / dat.sg default to the lemma; store them for n-declension nouns (den Löwen)
 * - gen.sg defaults to the lemma for feminine nouns; masculine/neuter endings vary
 *   (-s / -es / -en), so they are only available when stored
 * - nom/acc/gen plural = `features.plural`; dat.pl = plural + n unless it ends in -n or -s
 * - some (an unspecified amount) = the plural, else the lemma; store it for nouns
 *   with a plural that are used as a mass (Gras)
 */
export const STORABLE_NOUN_FORMS = ['acc.sg', 'dat.sg', 'gen.sg', 'dat.pl', 'some'] as const;

export function dativePlural(plural: string): string {
  return /[ns]$/u.test(plural) ? plural : `${plural}n`;
}

/** Bare noun forms keyed `<case>.<number>`, only those that are known. */
export function nounForms(item: WordItem, features: NounFeatures): Record<string, string> {
  const stored = item.forms ?? {};
  const forms: Record<string, string> = {
    'nom.sg': item.lemma,
    'acc.sg': stored['acc.sg'] ?? item.lemma,
    'dat.sg': stored['dat.sg'] ?? item.lemma,
  };
  const genitive = stored['gen.sg'] ?? (features.gender === 'f' ? item.lemma : undefined);
  if (genitive !== undefined) forms['gen.sg'] = genitive;
  if (features.plural !== null) {
    forms['nom.pl'] = features.plural;
    forms['acc.pl'] = features.plural;
    forms['dat.pl'] = stored['dat.pl'] ?? dativePlural(features.plural);
    forms['gen.pl'] = features.plural;
  }
  return forms;
}

/**
 * All template forms of a noun:
 * `lemma`, `cite` (der Löwe), `some` (Bananen / Fleisch), `<case>.<number>` (Löwen),
 * `<case>.<number>.def` (den Löwen), `<case>.sg.indef` (einen Löwen), and the
 * article alone as `art.<case>.<number>.<def|indef>` (den / einen), so an
 * adjective can go between article and noun.
 */
export function declineNoun(item: WordItem, features: NounFeatures): Record<string, string> {
  const { gender } = features;
  const out: Record<string, string> = {
    lemma: item.lemma,
    cite: `${DEFINITE_ARTICLES[gender].nom} ${item.lemma}`,
    // An unspecified amount: plural for countable nouns, the noun itself otherwise
    // (Gib den Affen Bananen / Gib den Löwen Fleisch). A stored `some` wins, for
    // nouns with a plural that are used as a mass (Gras, not Gräser).
    some: item.forms?.some ?? features.plural ?? item.lemma,
  };
  for (const [key, form] of Object.entries(nounForms(item, features))) {
    const [c, num] = key.split('.') as [Case, GrammaticalNumber];
    out[key] = form;
    const def = DEFINITE_ARTICLES[num === 'pl' ? 'pl' : gender][c];
    out[`${key}.def`] = `${def} ${form}`;
    out[`art.${key}.def`] = def;
    if (num === 'sg') {
      out[`${key}.indef`] = `${INDEFINITE_ARTICLES[gender][c]} ${form}`;
      out[`art.${key}.indef`] = INDEFINITE_ARTICLES[gender][c];
    }
  }
  return out;
}
