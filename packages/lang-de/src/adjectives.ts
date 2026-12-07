import type { WordItem } from '@sprachzoo/core';
import { CASES, GENDERS, type Case, type Gender } from './declension.js';

/** Adjective declension types: after der-words (weak), ein-words (mixed), no article (strong). */
export const DETERMINERS = ['def', 'indef', 'none'] as const;
export type Determiner = (typeof DETERMINERS)[number];

type EndingTable = Readonly<Record<Case, Readonly<Record<Gender | 'pl', string>>>>;

const WEAK: EndingTable = {
  nom: { m: 'e', f: 'e', n: 'e', pl: 'en' },
  acc: { m: 'en', f: 'e', n: 'e', pl: 'en' },
  dat: { m: 'en', f: 'en', n: 'en', pl: 'en' },
  gen: { m: 'en', f: 'en', n: 'en', pl: 'en' },
};
/** Plural after ein-words means kein/mein/unser…: like the weak plural. */
const MIXED: EndingTable = {
  nom: { m: 'er', f: 'e', n: 'es', pl: 'en' },
  acc: { m: 'en', f: 'e', n: 'es', pl: 'en' },
  dat: { m: 'en', f: 'en', n: 'en', pl: 'en' },
  gen: { m: 'en', f: 'en', n: 'en', pl: 'en' },
};
const STRONG: EndingTable = {
  nom: { m: 'er', f: 'e', n: 'es', pl: 'e' },
  acc: { m: 'en', f: 'e', n: 'es', pl: 'e' },
  dat: { m: 'em', f: 'er', n: 'em', pl: 'en' },
  gen: { m: 'en', f: 'er', n: 'en', pl: 'er' },
};
const ENDINGS: Readonly<Record<Determiner, EndingTable>> = {
  def: WEAK,
  indef: MIXED,
  none: STRONG,
};

/** Adjective forms a pack may store: an irregular stem (hoch → hoh-). */
export const STORABLE_ADJECTIVE_FORMS = ['stem'] as const;

/** Stem before endings: dunkel → dunkl-, teuer → teur-, müde → müd-. */
export function adjectiveStem(item: WordItem): string {
  const stored = item.forms?.stem;
  if (stored !== undefined) return stored;
  const lemma = item.lemma;
  if (lemma.endsWith('el')) return `${lemma.slice(0, -2)}l`;
  if (lemma.endsWith('euer')) return `${lemma.slice(0, -2)}r`;
  return lemma.endsWith('e') ? lemma.slice(0, -1) : lemma;
}

/**
 * Attributive forms keyed `<case>.<number>.<determiner>.<gender>`, e.g.
 * `acc.sg.def.m` → "hungrigen" (den hungrigen Löwen). Plural keys exist for
 * every gender (same text), so templates can agree with any noun. `pred` is
 * the uninflected form (Die Löwen sind hungrig).
 */
export function declineAdjective(item: WordItem): Record<string, string> {
  const stem = adjectiveStem(item);
  const out: Record<string, string> = { lemma: item.lemma, pred: item.lemma };
  for (const det of DETERMINERS) {
    for (const c of CASES) {
      for (const g of GENDERS) {
        out[`${c}.sg.${det}.${g}`] = stem + ENDINGS[det][c][g];
        out[`${c}.pl.${det}.${g}`] = stem + ENDINGS[det][c].pl;
      }
    }
  }
  return out;
}
