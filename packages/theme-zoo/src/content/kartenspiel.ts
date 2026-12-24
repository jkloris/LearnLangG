import type { BoostPhrasing, CardGamePackInput } from '@sprachzoo/core';

/**
 * Das Kartenspiel im Café: a dungeon of word cards (French suits with their
 * German names). Jetons buy packs in the Souvenirladen (sleeves, stickers,
 * rare birds) and prizes: helpers for a game, and boosts for the zoo that
 * work once a sentence ordering them is built.
 */

const ANIMALS = [
  'affe',
  'baer',
  'eisbaer',
  'elefant',
  'faultier',
  'frosch',
  'giraffe',
  'hai',
  'huhn',
  'krake',
  'krokodil',
  'kuh',
  'loewe',
  'nashorn',
  'papagei',
  'pinguin',
  'qualle',
  'robbe',
  'schaf',
  'schildkroete',
  'schlange',
  'schmetterling',
  'schneeeule',
  'schwein',
  'tiger',
  'walross',
  'zebra',
  'ziege',
];

const ORDER = ['syntax.modal-verbs', 'syntax.word-order'];
const CASE = ['grammar.case', 'grammar.articles'];

const say = (
  level: BoostPhrasing['level'],
  text: string,
  en: string,
  concepts: string[],
  slips: string[] = [],
): BoostPhrasing => ({ level, text, en, concepts, slips });

export const kartenspiel: CardGamePackInput = {
  id: 'kartenspiel',
  name: { target: 'Kartenspiel', base: 'Card game' },
  hosts: ['cafe'],
  shops: ['souvenirladen'],
  suits: [
    {
      id: 'pik',
      role: 'monster',
      name: 'Pik',
      symbol: '♠',
      color: '#22252b',
      ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    },
    {
      id: 'kreuz',
      role: 'monster',
      name: 'Kreuz',
      symbol: '♣',
      color: '#22252b',
      ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    },
    {
      id: 'karo',
      role: 'weapon',
      name: 'Karo',
      symbol: '♦',
      color: '#c8312f',
      ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    },
    {
      id: 'herz',
      role: 'potion',
      name: 'Herz',
      symbol: '♥',
      color: '#c8312f',
      ranks: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    },
  ],
  rankNames: { 11: 'Bube', 12: 'Dame', 13: 'König', 14: 'Ass' },
  joker: { name: 'Joker', symbol: '★', color: '#6b3fa0' },
  sleeves: {
    palettes: [
      {
        name: 'dunkelblau',
        colors: ['#1d3557', '#274c77'],
        inks: [
          { name: 'golden', color: '#e9c46a' },
          { name: 'weiß', color: '#f1f1ee' },
          { name: 'hellblau', color: '#8ecae6' },
        ],
      },
      {
        name: 'dunkelrot',
        colors: ['#7a1f2b', '#9b2c3a'],
        inks: [
          { name: 'golden', color: '#e9c46a' },
          { name: 'schwarz', color: '#2b1b1e' },
          { name: 'weiß', color: '#f4ece6' },
        ],
      },
      {
        name: 'grün',
        colors: ['#2d6a4f', '#40916c'],
        inks: [
          { name: 'gelb', color: '#f2d660' },
          { name: 'hellgrün', color: '#95d5b2' },
          { name: 'weiß', color: '#f0f5ee' },
        ],
      },
      {
        name: 'schwarz',
        colors: ['#1b1b1e', '#2c2c31'],
        inks: [
          { name: 'silbern', color: '#c9ccd1' },
          { name: 'golden', color: '#e9c46a' },
          { name: 'rot', color: '#d64545' },
        ],
      },
      {
        name: 'weiß',
        colors: ['#f4f1ea', '#e6e0d4'],
        inks: [
          { name: 'blau', color: '#3a6ea5' },
          { name: 'rot', color: '#c8312f' },
          { name: 'grau', color: '#8a8a8a' },
        ],
      },
      {
        name: 'gelb',
        colors: ['#f2c14e', '#f6d37a'],
        inks: [
          { name: 'braun', color: '#7a4e2a' },
          { name: 'rot', color: '#c8312f' },
          { name: 'weiß', color: '#fffaf0' },
        ],
      },
      {
        name: 'braun',
        colors: ['#6b4226', '#8a5a36'],
        inks: [
          { name: 'beigefarben', color: '#e8d5b5' },
          { name: 'golden', color: '#e9c46a' },
          { name: 'grün', color: '#7fb069' },
        ],
      },
      {
        name: 'grau',
        colors: ['#5c6370', '#727a87'],
        inks: [
          { name: 'gelb', color: '#f2d660' },
          { name: 'weiß', color: '#f1f1ee' },
          { name: 'hellblau', color: '#8ecae6' },
        ],
      },
      {
        name: 'türkisfarben',
        colors: ['#1a7f86', '#2a9d8f'],
        inks: [
          { name: 'weiß', color: '#f1f1ee' },
          { name: 'golden', color: '#e9c46a' },
          { name: 'dunkelblau', color: '#1d3557' },
        ],
      },
      {
        name: 'dunkelgrün',
        colors: ['#1b4332', '#245c43'],
        inks: [
          { name: 'golden', color: '#e9c46a' },
          { name: 'hellgrün', color: '#95d5b2' },
          { name: 'rot', color: '#d64545' },
        ],
      },
    ],
    patterns: [
      { id: 'punkte', name: 'Punkten' },
      { id: 'streifen', name: 'Streifen' },
      { id: 'sterne', name: 'Sternen' },
      { id: 'wellen', name: 'Wellen' },
      { id: 'rauten', name: 'Rauten' },
      { id: 'karos', name: 'Karos' },
      { id: 'pfoten', name: 'Pfoten' },
      { id: 'blaetter', name: 'Blättern' },
    ],
    borders: [
      { id: 'schmal', name: 'einem schmalen Rand' },
      { id: 'doppelt', name: 'einem doppelten Rand' },
      { id: 'kordel', name: 'einem Kordelrand' },
      { id: 'gestrichelt', name: 'einem gestrichelten Rand' },
      { id: 'ecken', name: 'verzierten Ecken' },
    ],
    emblems: ANIMALS,
    finishes: ['matt', 'bunt', 'metallisch', 'schimmernd'],
  },
  stickers: ANIMALS,
  prizes: [
    // Helpers: one use in a game.
    {
      id: 'tipp',
      name: { target: 'der Tipp', base: 'Hint' },
      info: 'Takes away two wrong options, or shows the first letter when typing.',
      price: 3,
      effect: { kind: 'hint' },
    },
    {
      id: 'blick',
      name: { target: 'der Blick', base: 'Peek' },
      info: 'Shows the next card of the dungeon before you choose.',
      price: 4,
      effect: { kind: 'peek' },
    },
    {
      id: 'zweite-chance',
      name: { target: 'die zweite Chance', base: 'Second chance' },
      info: 'A wrong answer may be tried once more.',
      price: 6,
      effect: { kind: 'secondChance' },
    },
    // Boosts for the zoo: they work once the order is built in German.
    {
      id: 'futterlieferung',
      name: { target: 'die Futterlieferung', base: 'Feed delivery' },
      info: '200 feed delivered for free.',
      price: 8,
      effect: { kind: 'resource', resource: 'futter', amount: 200 },
      phrasings: [
        say(
          'A2',
          'Bitte liefern Sie heute zweihundert Kilo Futter.',
          'Please deliver two hundred kilos of feed today.',
          ['grammar.conjugation', 'syntax.word-order'],
          ['liefert', 'Kilos'],
        ),
        say(
          'A2',
          'Wir brauchen dringend eine Futterlieferung für den Zoo.',
          'We urgently need a feed delivery for the zoo.',
          CASE,
          ['einen', 'dem'],
        ),
        say(
          'B1',
          'Könnten Sie das Futter bis morgen früh liefern?',
          'Could you deliver the feed by tomorrow morning?',
          ORDER,
          ['können', 'geliefert'],
        ),
        say(
          'B1',
          'Der Lieferwagen soll das Futter direkt zum Lager bringen.',
          'The van is to bring the feed straight to the store.',
          [...ORDER, 'grammar.prepositions'],
          ['zur', 'bringt'],
        ),
      ],
    },
    {
      id: 'werbeplakat',
      name: { target: 'das Werbeplakat', base: 'Poster' },
      info: 'More visitors today (as a feeding show).',
      price: 12,
      effect: { kind: 'visitors', share: 0.15 },
      phrasings: [
        say(
          'A2',
          'Häng das Plakat bitte neben den Eingang.',
          'Please hang the poster next to the entrance.',
          ['grammar.two-way-prepositions', 'grammar.case'],
          ['dem', 'hängt'],
        ),
        say(
          'A2',
          'Das neue Plakat zeigt unsere Tiere.',
          'The new poster shows our animals.',
          ['grammar.adjective-endings', 'grammar.conjugation'],
          ['neuen', 'zeigen'],
        ),
        say(
          'B1',
          'Wir hängen Plakate auf, damit mehr Besucher kommen.',
          'We put up posters so that more visitors come.',
          ['syntax.subordinate-clauses', 'grammar.separable-verbs'],
          ['kommt', 'auf'],
        ),
        say(
          'B1',
          'Die Plakate sollen in der ganzen Stadt hängen.',
          'The posters should hang all over the town.',
          ['syntax.modal-verbs', 'grammar.two-way-prepositions'],
          ['die', 'hängt'],
        ),
      ],
    },
    {
      id: 'tierarztbesuch',
      name: { target: 'der Tierarztbesuch', base: 'Vet visit' },
      info: 'The vet heals every sick animal.',
      price: 10,
      effect: { kind: 'healAll' },
      phrasings: [
        say(
          'A2',
          'Rufen Sie bitte sofort den Tierarzt an.',
          'Please call the vet at once.',
          ['grammar.separable-verbs', 'grammar.case'],
          ['dem', 'anrufen'],
        ),
        say(
          'A2',
          'Der Tierarzt untersucht heute alle kranken Tiere.',
          'The vet examines all the sick animals today.',
          ['grammar.adjective-endings', 'syntax.verb-second'],
          ['kranke', 'untersuchen'],
        ),
        say(
          'B1',
          'Der Tierarzt kommt, weil einige Tiere krank sind.',
          'The vet comes because some animals are ill.',
          ['syntax.subordinate-clauses', 'syntax.word-order'],
          ['ist', 'wird'],
        ),
        say(
          'B1',
          'Kann der Tierarzt heute Nachmittag vorbeikommen?',
          'Can the vet come by this afternoon?',
          ['syntax.modal-verbs', 'grammar.separable-verbs'],
          ['kommt', 'vorbei'],
        ),
      ],
    },
    {
      id: 'aushilfe',
      name: { target: 'die Aushilfe', base: 'Temporary helper' },
      info: 'Three more jobs for your keepers today.',
      price: 10,
      effect: { kind: 'work', amount: 3 },
      phrasings: [
        say(
          'A2',
          'Heute hilft uns eine Aushilfe im Zoo.',
          'Today a temporary helper helps us in the zoo.',
          ['syntax.verb-second', 'grammar.case'],
          ['uns', 'helfen'],
        ),
        say(
          'A2',
          'Die Aushilfe füttert am Nachmittag die Tiere.',
          'The helper feeds the animals in the afternoon.',
          ['grammar.conjugation', 'syntax.verb-second'],
          ['füttern', 'den'],
        ),
        say(
          'B1',
          'Wir stellen für einen Tag eine Aushilfe ein.',
          'We take on a temporary helper for one day.',
          ['grammar.separable-verbs', 'grammar.case'],
          ['einem', 'einstellen'],
        ),
        say(
          'B1',
          'Mit einer Aushilfe schaffen die Pfleger mehr Arbeit.',
          'With a helper the keepers manage more work.',
          ['grammar.prepositions', 'grammar.case'],
          ['eine', 'schafft'],
        ),
      ],
    },
    {
      id: 'gluecksei',
      name: { target: 'das Glücksei', base: 'Lucky egg' },
      info: 'A pair in a breeding cage has a chick the next evening.',
      price: 15,
      effect: { kind: 'luckyEgg' },
      phrasings: [
        say(
          'A2',
          'Das Paar im Zuchtkäfig bekommt bald ein Küken.',
          'The pair in the breeding cage will soon have a chick.',
          ['grammar.case', 'syntax.verb-second'],
          ['einen', 'bekommen'],
        ),
        say(
          'B1',
          'Morgen Abend schlüpft ein Küken aus dem Ei.',
          'Tomorrow evening a chick hatches from the egg.',
          ['syntax.verb-second', 'grammar.prepositions'],
          ['das', 'schlüpfen'],
        ),
        say(
          'B1',
          'Legt das Ei vorsichtig in das warme Nest.',
          'Put the egg carefully into the warm nest.',
          ['grammar.two-way-prepositions', 'grammar.adjective-endings'],
          ['dem', 'warmen'],
        ),
      ],
    },
    // Found in packs only.
    {
      id: 'partnervogel',
      name: { target: 'der Vogel aus dem Partnerzoo', base: 'Bird from a partner zoo' },
      info: 'A parrot from a partner zoo moves in. Its genes are a surprise.',
      effect: { kind: 'creature', agent: 'papagei' },
      phrasings: [
        say(
          'A2',
          'Ein Papagei aus dem Partnerzoo zieht bei uns ein.',
          'A parrot from the partner zoo moves in with us.',
          ['grammar.separable-verbs', 'grammar.prepositions'],
          ['den', 'einzieht'],
        ),
        say(
          'B1',
          'Der neue Papagei braucht einen Platz im Gehege.',
          'The new parrot needs a place in the enclosure.',
          ['grammar.adjective-endings', 'grammar.case'],
          ['neuen', 'ein'],
        ),
        say(
          'B1',
          'Bringt den Vogel bitte vorsichtig in das Gehege.',
          'Please bring the bird carefully into the enclosure.',
          ['grammar.two-way-prepositions', 'grammar.case'],
          ['dem', 'der'],
        ),
      ],
    },
  ],
  rareItems: ['partnervogel'],
};
