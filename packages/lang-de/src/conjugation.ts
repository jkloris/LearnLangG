import type { WordItem } from '@sprachzoo/core';

/**
 * Verb form keys:
 * - `inf` (aufräumen), `prefix` (auf, or empty for unprefixed verbs)
 * - `pres.<person>`: finite present, prefix split off (räumt)
 * - `sub.<person>`: present in a subordinate clause, prefix attached (aufräumt)
 * - `imp.sg` / `imp.pl` / `imp.formal`: imperative, prefix split off (räum / räumt / räumen)
 * - `part`: past participle (aufgeräumt); a stored `part` leaves out the prefix (gerufen)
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

/** Prefixes that never take "ge-" in the participle and never split off. */
const INSEPARABLE = /^(be|emp|ent|er|ge|miss|ver|zer)/u;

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
    base.endsWith('ieren') || INSEPARABLE.test(base)
      ? `${stem}${linking}t`
      : `ge${stem}${linking}t`;
  forms.part = prefix + (stored.part ?? regularPart);
  return forms;
}
