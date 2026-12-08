import { conceptId, type ConceptId, type ConceptSlot } from '@sprachzoo/core';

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
  articles: conceptId('grammar.articles'),
  adjectiveEndings: conceptId('grammar.adjective-endings'),
  separableVerbs: conceptId('grammar.separable-verbs'),
  prepositions: conceptId('grammar.prepositions'),
  subordinateClauses: conceptId('syntax.subordinate-clauses'),
  modalVerbs: conceptId('syntax.modal-verbs'),
  perfect: conceptId('grammar.perfect'),
  verbCases: conceptId('grammar.verb-cases'),
  preterite: conceptId('grammar.preterite'),
  future: conceptId('grammar.future'),
  pronouns: conceptId('grammar.pronouns'),
  possessives: conceptId('grammar.possessives'),
  reflexive: conceptId('grammar.reflexive-verbs'),
  comparison: conceptId('grammar.comparison'),
  twoWayPrepositions: conceptId('grammar.two-way-prepositions'),
} as const;
