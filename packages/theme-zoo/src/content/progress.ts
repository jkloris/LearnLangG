import type { ThemePackInput } from '@sprachzoo/core';
import { TIER } from './unlocks.js';

const words = (items: string[], min: number) => ({ kind: 'words' as const, items, min });

/**
 * Research in the academy: paid with Wissen (earned by learning), it brings
 * new species, furnishings and looks. Each project also needs its words
 * learned; bigger animals also need stars.
 */
export const research: ThemePackInput['research'] = [
  {
    id: 'spendenbox',
    unlocks: [{ kind: 'structure', id: 'spendenbox' }],
    cost: { wissen: 5 },
    requires: [words(['spendenbox', 'geld', 'zufrieden', 'preis'], TIER.first)],
  },
  { id: 'hecke', unlocks: [{ kind: 'skin', id: 'hecke' }], cost: { wissen: 8 } },
  { id: 'strohdach', unlocks: [{ kind: 'skin', id: 'strohdach' }], cost: { wissen: 8 } },
  {
    id: 'papagei',
    unlocks: [{ kind: 'agent', id: 'papagei' }],
    cost: { wissen: 15 },
    requires: [words(['papagei', 'obst', 'laut', 'busch', 'baum'], TIER.second)],
  },
  {
    id: 'teich',
    unlocks: [{ kind: 'furnishing', id: 'teich' }],
    cost: { wissen: 10 },
    requires: [words(['teich', 'wasser', 'fisch', 'trinken'], TIER.first)],
  },
  {
    id: 'hoehle',
    unlocks: [{ kind: 'furnishing', id: 'hoehle' }],
    cost: { wissen: 12 },
    requires: [words(['hoehle', 'felsen', 'stein', 'schlafen', 'muede'], TIER.second)],
  },
  {
    id: 'bambuszaun',
    unlocks: [{ kind: 'skin', id: 'bambuszaun' }],
    cost: { wissen: 12 },
    requires: [{ kind: 'research', id: 'hecke' }],
  },
  {
    id: 'ziegeldach',
    unlocks: [{ kind: 'skin', id: 'ziegeldach' }],
    cost: { wissen: 12 },
    requires: [{ kind: 'research', id: 'strohdach' }],
  },
  {
    id: 'steinmauer',
    unlocks: [{ kind: 'skin', id: 'steinmauer' }],
    cost: { wissen: 15 },
    requires: [{ kind: 'research', id: 'bambuszaun' }],
  },
  {
    id: 'krokodil',
    unlocks: [{ kind: 'agent', id: 'krokodil' }],
    cost: { wissen: 25 },
    requires: [
      { kind: 'rating', min: 2 },
      { kind: 'research', id: 'teich' },
      words(['krokodil', 'gefaehrlich', 'wasser', 'sand', 'fisch', 'fleisch'], TIER.known),
    ],
  },
  {
    id: 'tiger',
    unlocks: [{ kind: 'agent', id: 'tiger' }],
    cost: { wissen: 30 },
    requires: [
      { kind: 'rating', min: 3 },
      { kind: 'research', id: 'hoehle' },
      words(['tiger', 'fleisch', 'hoehle', 'gefaehrlich', 'gras', 'wuetend'], TIER.known),
    ],
  },
  {
    id: 'baer',
    unlocks: [{ kind: 'agent', id: 'baer' }],
    cost: { wissen: 30 },
    requires: [
      { kind: 'rating', min: 3 },
      { kind: 'research', id: 'hoehle' },
      words(['baer', 'fisch', 'hoehle', 'schlafen', 'obst', 'kaelte'], TIER.known),
    ],
  },
  {
    id: 'nashorn',
    unlocks: [{ kind: 'agent', id: 'nashorn' }],
    cost: { wissen: 50 },
    requires: [
      { kind: 'rating', min: 4 },
      words(['nashorn', 'gross', 'erde', 'gras', 'heu', 'gefaehrlich', 'alt'], TIER.well),
    ],
  },
];

type AchievementInput = NonNullable<ThemePackInput['achievements']>[number];

const achievement = (
  id: string,
  metric: string,
  min: number,
  reward: Record<string, number>,
  cefr: AchievementInput['cefr'],
  de: string,
  en: string,
): AchievementInput => ({ id, metric, min, reward, cefr, text: { de, en } });

/** Milestones, each with a German title and a reward. */
export const achievements: ThemePackInput['achievements'] = [
  achievement(
    'erste-tiere',
    'residents',
    1,
    { geld: 300 },
    'A1',
    'Die ersten Tiere',
    'The first animals',
  ),
  achievement(
    'vielfalt',
    'species',
    3,
    { geld: 1000 },
    'A2',
    'Bunte Vielfalt',
    'Colourful variety',
  ),
  achievement(
    'arche',
    'species',
    6,
    { geld: 3000, wissen: 10 },
    'A2',
    'Eine kleine Arche',
    'A little ark',
  ),
  achievement(
    'grosse-familie',
    'residents',
    15,
    { geld: 2000 },
    'A2',
    'Eine große Familie',
    'A big family',
  ),
  achievement(
    'nachwuchs',
    'counter.births',
    1,
    { geld: 500, zufriedenheit: 5 },
    'B1',
    'Der erste Nachwuchs',
    'The first offspring',
  ),
  achievement(
    'kinderstube',
    'counter.births',
    5,
    { geld: 1500 },
    'B1',
    'Eine volle Kinderstube',
    'A full nursery',
  ),
  achievement('stern-zwei', 'stars', 2, { wissen: 5 }, 'A1', 'Zwei Sterne!', 'Two stars!'),
  achievement('stern-drei', 'stars', 3, { wissen: 10 }, 'A1', 'Drei Sterne!', 'Three stars!'),
  achievement(
    'stern-fuenf',
    'stars',
    5,
    { geld: 10000 },
    'A1',
    'Ein Zoo mit fünf Sternen',
    'A five-star zoo',
  ),
  achievement(
    'traumgehege',
    'habitat',
    90,
    { geld: 800 },
    'B1',
    'Ein Traumgehege',
    'A dream enclosure',
  ),
  achievement(
    'tausend-besucher',
    'counter.visitors',
    1000,
    { geld: 1500 },
    'A2',
    'Tausend Besucher',
    'A thousand visitors',
  ),
  achievement(
    'zehntausend-besucher',
    'counter.visitors',
    10000,
    { geld: 5000 },
    'A2',
    'Zehntausend Besucher',
    'Ten thousand visitors',
  ),
  achievement(
    'erste-patenschaft',
    'sponsored',
    1,
    { zufriedenheit: 5 },
    'B1',
    'Die erste Patenschaft',
    'The first sponsorship',
  ),
  achievement(
    'fleissig',
    'counter.academy',
    5,
    { wissen: 5 },
    'A2',
    'Fleißig in der Akademie',
    'Hard-working in the academy',
  ),
  achievement(
    'forscher',
    'researched',
    3,
    { geld: 1000 },
    'B1',
    'Junge Forscher',
    'Young researchers',
  ),
  achievement(
    'gelehrte',
    'researched',
    8,
    { geld: 3000 },
    'B1',
    'Ein Zoo voller Wissen',
    'A zoo full of knowledge',
  ),
  achievement('chef', 'counter.orders', 50, { geld: 1000 }, 'A2', 'Ein guter Chef', 'A good boss'),
  achievement(
    'wegweiser',
    'counter.questions',
    10,
    { zufriedenheit: 5 },
    'B1',
    'Immer den richtigen Weg',
    'Always the right way',
  ),
  achievement(
    'direktor',
    'counter.goals',
    10,
    { geld: 2000 },
    'B1',
    'Liebling des Direktors',
    "The director's favourite",
  ),
  achievement(
    'ausbau',
    'counter.upgrades',
    3,
    { geld: 800 },
    'B1',
    'Alles wird besser',
    'Everything gets better',
  ),
  achievement('reich', 'counter.earned', 50000, { wissen: 10 }, 'A2', 'Volle Kasse', 'A full till'),
];

/** News lines about life in the zoo (slot `animal` is the species). */
export const announcements: ThemePackInput['announcements'] = {
  born: {
    de: 'Bei {animal:dat.pl.def} gibt es Nachwuchs!',
    en: 'The {animal:pl} have a baby!',
  },
  died: {
    de: 'Traurige Nachricht: Ein Tier bei {animal:dat.pl.def} ist gestorben.',
    en: 'Sad news: one of the {animal:pl} has died.',
  },
  sold: {
    de: 'Ein anderer Zoo hat ein Tier von {animal:dat.pl.def} gekauft.',
    en: 'Another zoo has bought one of the {animal:pl}.',
  },
  sponsor: {
    de: 'Eine Firma übernimmt die Patenschaft für {animal:acc.pl.def}!',
    en: 'A company is sponsoring the {animal:pl}!',
  },
  upgraded: {
    de: 'Der Ausbau ist fertig. Die Besucher freuen sich.',
    en: 'The expansion is finished. The visitors are pleased.',
  },
};
