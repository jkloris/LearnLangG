import type { WordItem } from '@sprachzoo/core';

/**
 * Verb form keys:
 * - `inf` (aufräumen), `prefix` (auf, or empty for unprefixed verbs)
 * - `pres.<person>`: finite present, prefix split off (räumt)
 * - `sub.<person>`: present in a subordinate clause, prefix attached (aufräumt)
 * - `imp.sg` / `imp.pl` / `imp.formal`: imperative, prefix split off (räum / räumt / räumen)
 * - `part`: past participle (aufgeräumt); a stored `part` leaves out the prefix (gerufen)
 *
 * Features: `prefix` (separable prefix), `aux` (`sein` for verbs that take
 * sein in the Perfekt; haben otherwise), `governs` (what the verb's object
 * is: `acc`, `dat`, `dat+acc`, or a preposition with its case, `auf+acc`).
 */
export const PERSONS = ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'] as const;
export type Person = (typeof PERSONS)[number];

/** Forms a pack may store for irregular verbs; everything else is derived. */
export const STORABLE_VERB_FORMS = [
  ...PERSONS.map((p) => `pres.${p}`),
  'imp.sg',
  'imp.pl',
  'part',
] as const;

/**
 * Prefixes that never take "ge-" in the participle and never split off.
 * Not ge- (geben, gehen are simple verbs): gehören, gefallen … store `part`.
 */
const INSEPARABLE = /^(be|emp|ent|er|miss|ver|zer)/u;

/** Foreign verbs on -ieren (reparieren), not simple ones (frieren, zieren). */
const IEREN = /[aeiouäöü][^aeiouäöü]*ieren$/u;

/**
 * Stem that needs a linking "e" before -st/-t: ends in d/t, or in m/n after a
 * consonant other than l/r/h/m/n (öffnen → öffnet, atmen → atmet).
 */
function needsLinkingE(stem: string): boolean {
  return /[dt]$/u.test(stem) || /[^aeiouäöülrhmn][mn]$/u.test(stem);
}

export function conjugateVerb(item: WordItem): Record<string, string> {
  const prefix = item.features.prefix ?? '';
  const stored = item.forms ?? {};
  const inf = item.lemma;
  const base = prefix && inf.startsWith(prefix) ? inf.slice(prefix.length) : inf;

  // -ern/-eln verbs keep the -er/-el and take only -n (füttern → wir füttern).
  const lnr = /[eä](r|l)n$/u.test(base);
  const stem = lnr ? base.slice(0, -1) : base.replace(/e?n$/u, '');
  const linking = !lnr && needsLinkingE(stem) ? 'e' : '';
  const sibilant = /[sßxz]$/u.test(stem);

  const derived: Record<Person, string> = {
    '1sg': `${stem}e`,
    '2sg': sibilant ? `${stem}t` : `${stem}${linking}st`,
    '3sg': `${stem}${linking}t`,
    '1pl': base,
    '2pl': `${stem}${linking}t`,
    '3pl': base,
  };
  const forms: Record<string, string> = { inf, prefix };
  for (const p of PERSONS) {
    const finite = stored[`pres.${p}`] ?? derived[p];
    forms[`pres.${p}`] = finite;
    forms[`sub.${p}`] = prefix + finite;
  }

  const impSg = stored['imp.sg'] ?? (lnr ? `${stem}e` : linking ? `${stem}e` : stem);
  forms['imp.sg'] = impSg;
  forms['imp.pl'] = stored['imp.pl'] ?? forms['pres.2pl'] ?? '';
  forms['imp.formal'] = base;

  const regularPart =
    IEREN.test(base) || INSEPARABLE.test(base) ? `${stem}${linking}t` : `ge${stem}${linking}t`;
  forms.part = prefix + (stored.part ?? regularPart);
  return forms;
}

export const AUXILIARIES: Readonly<Record<'haben' | 'sein', Readonly<Record<Person, string>>>> = {
  haben: {
    '1sg': 'habe',
    '2sg': 'hast',
    '3sg': 'hat',
    '1pl': 'haben',
    '2pl': 'habt',
    '3pl': 'haben',
  },
  sein: { '1sg': 'bin', '2sg': 'bist', '3sg': 'ist', '1pl': 'sind', '2pl': 'seid', '3pl': 'sind' },
};

/** The Perfekt helper verb: sein if the verb says so, else haben. */
export function auxOf(item: WordItem): 'haben' | 'sein' {
  return item.features.aux === 'sein' ? 'sein' : 'haben';
}

/** Valid `governs` values: acc, dat, dat+acc, or <preposition>+acc|dat. */
export const GOVERNS = /^(acc|dat|dat\+acc|[a-zäöüß]+\+(acc|dat))$/u;

/** The regular forms, ignoring stored irregular ones: the learner's likely over-regularisation. */
export function regularVerbForms(item: WordItem): Record<string, string> {
  return conjugateVerb({ ...item, forms: {} });
}
