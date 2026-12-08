import type { LocalText, WordItem } from '@sprachzoo/core';
import { adjectiveStem, declineAdjective } from './adjectives.js';
import { conjugateVerb } from './conjugation.js';
import { CASES, declineNoun, NounFeaturesSchema } from './declension.js';

const CASE_NAMES: Readonly<Record<string, string>> = {
  nom: 'nominative',
  acc: 'accusative',
  dat: 'dative',
  gen: 'genitive',
};
const NUMBER_NAMES: Readonly<Record<string, string>> = { sg: 'singular', pl: 'plural' };
const DETERMINER_NAMES: Readonly<Record<string, string>> = {
  def: 'der/die/das',
  indef: 'ein/kein/mein',
  none: 'no article',
};
const PERSONS: Readonly<Record<string, string>> = {
  '1sg': 'ich',
  '2sg': 'du',
  '3sg': 'er/sie/es',
  '1pl': 'wir',
  '2pl': 'ihr',
  '3pl': 'sie/Sie',
};
const VERB_FORM_NAMES: Readonly<Record<string, string>> = {
  inf: 'infinitive',
  part: 'past participle',
  imp: 'imperative',
  prefix: 'prefix alone',
};

const isCase = (s: string | undefined): boolean => (CASES as readonly string[]).includes(s ?? '');

function formsOf(item: WordItem): Readonly<Record<string, string>> {
  if (item.tags.pos === 'noun') {
    const f = NounFeaturesSchema.safeParse(item.features);
    return f.success ? declineNoun(item, f.data) : {};
  }
  if (item.tags.pos === 'verb') return conjugateVerb(item);
  if (item.tags.pos === 'adjective') return declineAdjective(item);
  return {};
}

/**
 * Why `actual` (a form key of `item`) is wrong where `expected` was needed,
 * in plain English: which case, number, person or ending each one is.
 */
export function explainGermanForm(
  item: WordItem,
  expected: string,
  actual: string,
): LocalText | undefined {
  const forms = formsOf(item);
  const want = forms[expected];
  const got = forms[actual];
  if (want === undefined || got === undefined) return undefined;
  const strip = (k: string[]): string[] => (k[0] === 'art' ? k.slice(1) : k);
  const e = strip(expected.split('.'));
  const a = strip(actual.split('.'));
  const caseOf = (k: string[]): string => CASE_NAMES[k[0] ?? ''] ?? '';

  // Adjective endings: <case>.<number>.<determiner>.<gender>
  if (e.length === 4 && isCase(e[0])) {
    const stem = adjectiveStem(item);
    const ending = want.startsWith(stem) ? want.slice(stem.length) : '';
    const after = `${caseOf(e)} ${NUMBER_NAMES[e[1] ?? ''] ?? ''} after ${
      DETERMINER_NAMES[e[2] ?? ''] ?? ''
    }`;
    // One spelling fits several cases (kranker: nominative m or genitive f), so
    // only the rule for the expected form is stated.
    return { en: `${after}: -${ending} (${want}).` };
  }

  // Nouns and articles: <case>.<number>[.<determiner>]
  if (isCase(e[0]) && isCase(a[0])) {
    if (e[0] !== a[0]) {
      const number = a[1] !== e[1] ? ` ${NUMBER_NAMES[a[1] ?? ''] ?? ''}` : '';
      return {
        en: `${got} is the ${caseOf(a)}${number}; here the ${caseOf(e)} is needed: ${want}.`,
      };
    }
    if (e[1] !== a[1]) {
      return {
        en: `${got} is the ${NUMBER_NAMES[a[1] ?? ''] ?? ''}; here the ${
          NUMBER_NAMES[e[1] ?? ''] ?? ''
        } is needed: ${want}.`,
      };
    }
    return { en: `Here it is ${want}, not ${got}.` };
  }

  // Verbs: pres/sub.<person>, imp.*, inf, part, prefix
  const [ek = '', ep] = e;
  const [ak = '', ap] = a;
  if (ek === 'pres' && ak === 'pres' && ep !== ap) {
    return {
      en: `${got} goes with ${PERSONS[ap ?? ''] ?? ap}; ${PERSONS[ep ?? ''] ?? ep} needs ${want}.`,
    };
  }
  if (ek === 'pres' && ak === 'sub') {
    return { en: `In a main clause the prefix goes to the end: ${want} … ${forms.prefix ?? ''}.` };
  }
  if (ek === 'sub' && ak === 'pres') {
    return { en: `At the end of a subordinate clause the prefix stays on the verb: ${want}.` };
  }
  const name = (k: string, p: string | undefined): string =>
    k === 'pres' || k === 'sub' ? `${PERSONS[p ?? ''] ?? ''} form` : (VERB_FORM_NAMES[k] ?? k);
  if (ek !== ak)
    return { en: `${got} is the ${name(ak, ap)}; here the ${name(ek, ep)} is needed: ${want}.` };
  return undefined;
}
