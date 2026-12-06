import type { ThemePackInput } from '@sprachzoo/core';

/**
 * Orders given as German sentences built from word tiles. `{target}` is what
 * the order is about; distractors are wrong verb forms. Mistakes matter:
 * small slips (word order, endings) delay the order, wrong words make staff
 * misunderstand it.
 */
export const commands: ThemePackInput['commands'] = [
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
    distractors: ['füttere', 'füttert'],
  },
  {
    id: 'build',
    action: 'build',
    cefr: 'A1',
    text: { de: 'Baue {target:acc.sg.indef}!', en: 'Build one more {target:sg}!' },
    distractors: ['Bauen', 'Baut'],
  },
  {
    // n-declension shows here: "einen Löwen".
    id: 'buy-animal',
    action: 'addAgent',
    cefr: 'A2',
    text: { de: 'Kaufe {target:acc.sg.indef}!', en: 'Buy one more {target:sg}!' },
    distractors: ['Kaufen', 'Kauft'],
  },
  {
    id: 'order-supplies',
    action: 'buy',
    cefr: 'A2',
    text: { de: 'Bestelle mehr {target}!', en: 'Order more {target:sg}!' },
    distractors: ['Bestellen', 'Bestellt'],
  },
];
