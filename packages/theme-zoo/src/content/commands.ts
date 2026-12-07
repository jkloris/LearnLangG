import type { ThemePackInput } from '@sprachzoo/core';

// Concept ids (defined by @sprachzoo/lang-de).
const CASE = 'grammar.case';
const ADJ = 'grammar.adjective-endings';
const V2 = 'syntax.verb-second';
const SUBCLAUSE = 'syntax.subordinate-clauses';
const MODAL = 'syntax.modal-verbs';
const PREP = 'grammar.prepositions';

/**
 * Orders given as German sentences built from word tiles, mostly A2–B1. For
 * each order the game picks one sentence per day, weighted by the learner's
 * level. `{target}` is what the order is about; `mood` slots only apply when
 * the animals really are in that state, `food` slots get something they eat.
 * Distractors are wrong verb forms. Small slips (order, endings) delay the
 * order, wrong words make staff misunderstand it.
 */
export const commands: ThemePackInput['commands'] = [
  // ------------------------------------------------------------ feed
  {
    id: 'feed-imperative',
    action: 'feed',
    cefr: 'A1',
    text: { de: 'Füttere {target:acc.pl.def}!', en: 'Feed the {target:pl}!' },
    distractors: ['Füttern', 'Füttert'],
  },
  {
    // Verb-second: the adverb comes first, so the verb must come before "wir".
    id: 'feed-now',
    action: 'feed',
    cefr: 'A2',
    text: { de: 'Jetzt füttern wir {target:acc.pl.def}.', en: 'Now we feed the {target:pl}.' },
    concepts: [V2],
    distractors: ['füttere', 'füttert'],
  },
  {
    // Dative receiver + accusative thing: "Gib den Affen Bananen!"
    id: 'feed-give',
    action: 'feed',
    cefr: 'A2',
    text: {
      de: 'Gib {target:dat.pl.def} {food:some}!',
      en: 'Give the {target:pl} some {food:some}!',
    },
    slots: { food: { set: 'food' } },
    concepts: [CASE],
    distractors: ['Gibt', 'Geben'],
  },
  {
    id: 'feed-hungry',
    action: 'feed',
    cefr: 'B1',
    text: {
      de: 'Gib den {mood:dat.pl.def@target} {target:dat.pl} {food:some}!',
      en: 'Give the {mood} {target:pl} some {food:some}!',
    },
    slots: { mood: { items: ['hungrig'] }, food: { set: 'food' } },
    concepts: [CASE, ADJ],
    distractors: ['Gibt', 'Geben'],
  },
  {
    id: 'feed-because',
    action: 'feed',
    cefr: 'B1',
    text: {
      de: 'Weil {target:nom.pl.def} {mood} sind, füttern wir sie jetzt.',
      en: 'Because the {target:pl} are {mood}, we are feeding them now.',
    },
    slots: { mood: { items: ['hungrig'] } },
    concepts: [SUBCLAUSE],
    distractors: ['füttert', 'sein'],
  },
  {
    id: 'feed-must',
    action: 'feed',
    cefr: 'B1',
    text: {
      de: 'Wir müssen {target:acc.pl.def} jetzt füttern.',
      en: 'We have to feed the {target:pl} now.',
    },
    concepts: [MODAL],
    distractors: ['muss', 'gefüttert'],
  },

  // ------------------------------------------------------------ build
  {
    id: 'build',
    action: 'build',
    cefr: 'A1',
    text: { de: 'Baue {target:acc.sg.indef}!', en: 'Build one more {target:sg}!' },
    distractors: ['Bauen', 'Baut'],
  },
  {
    id: 'build-new',
    action: 'build',
    cefr: 'A2',
    text: {
      de: 'Bau bitte {target:art.acc.sg.indef} {adj:acc.sg.indef@target} {target:acc.sg}!',
      en: 'Please build a {adj} {target:sg}!',
    },
    slots: { adj: { items: ['neu', 'gross'] } },
    concepts: [ADJ],
    distractors: ['Baut', 'Bauen'],
  },
  {
    id: 'build-so-that',
    action: 'build',
    cefr: 'B1',
    text: {
      de: 'Bau {target:acc.sg.indef}, damit mehr Besucher kommen!',
      en: 'Build a {target:sg} so that more visitors come!',
    },
    concepts: [SUBCLAUSE],
    distractors: ['Baut', 'kommt'],
  },

  // ------------------------------------------------------------ animals
  {
    // n-declension shows here: "einen Löwen".
    id: 'buy-animal',
    action: 'addAgent',
    cefr: 'A2',
    text: { de: 'Kaufe {target:acc.sg.indef}!', en: 'Buy one more {target:sg}!' },
    distractors: ['Kaufen', 'Kauft'],
  },
  {
    id: 'buy-young',
    action: 'addAgent',
    cefr: 'B1',
    text: {
      de: 'Kauf bitte {target:art.acc.sg.indef} {age:acc.sg.indef@target} {target:acc.sg}!',
      en: 'Please buy a {age} {target:sg}!',
    },
    slots: { age: { items: ['jung'] } },
    concepts: [ADJ],
    distractors: ['Kauft', 'Kaufen'],
  },
  {
    id: 'buy-would-like',
    action: 'addAgent',
    cefr: 'B1',
    text: {
      de: 'Wir möchten {target:acc.sg.indef} für das Gehege kaufen.',
      en: 'We would like to buy a {target:sg} for the enclosure.',
    },
    concepts: [MODAL],
    distractors: ['möchte', 'kauft'],
  },

  // ------------------------------------------------------------ supplies
  {
    id: 'order-supplies',
    action: 'buy',
    cefr: 'A2',
    text: { de: 'Bestelle mehr {target}!', en: 'Order more {target:sg}!' },
    distractors: ['Bestellen', 'Bestellt'],
  },
  {
    id: 'order-supplier',
    action: 'buy',
    cefr: 'B1',
    text: {
      de: 'Bestell bitte beim Lieferanten hundert Kilo {target}!',
      en: 'Please order a hundred kilos of {target:sg} from the supplier!',
    },
    concepts: [PREP],
    distractors: ['Bestellt', 'Bestellen'],
  },
];
