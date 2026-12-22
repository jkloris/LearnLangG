import type { CardGrammar } from '@sprachzoo/core';

/** What the card importer looks for in German word lists. */
export const GERMAN_CARD_GRAMMAR: CardGrammar = {
  articles: ['der', 'die', 'das'],
  pluralMarkers: ['Pl.', 'Plural:'],
  numberNotes: ['kein Plural', 'nur Plural'],
  reflexive: 'sich',
  particles: [
    'an',
    'auf',
    'aus',
    'bei',
    'durch',
    'für',
    'gegen',
    'in',
    'mit',
    'nach',
    'über',
    'um',
    'unter',
    'von',
    'vor',
    'zu',
  ],
};
