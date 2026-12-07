import type { ThemePackInput } from '@sprachzoo/core';

/**
 * Progress comes from German: each animal and building opens when its words
 * are learned (mean mastery of the listed words), and bigger things also need
 * stars. Open from the start: Löwe, Affe, Gehege, Weg, Bank, keepers and
 * visitors. Research (progress.ts) asks for words as well as knowledge.
 *
 * Mastery grows with right answers spread over days (a word answered right
 * once is about 0.1, twice on two days about 0.4), so the tiers below mean
 * roughly: practised once, practised twice, known, well known.
 */
type Rule = ThemePackInput['unlockRules'][number];
type Kind = Rule['unlocks'][number]['kind'];

export const TIER = { first: 0.15, second: 0.25, known: 0.35, well: 0.45 } as const;

const rule = (kind: Kind, id: string, words: string[], min: number, stars?: number): Rule => ({
  id,
  unlocks: [{ kind, id }],
  requires: [
    { kind: 'words', items: words, min },
    ...(stars ? [{ kind: 'rating' as const, min: stars }] : []),
  ],
});

export const unlockRules: ThemePackInput['unlockRules'] = [
  // ------------------------------------------------------------ animals
  rule('agent', 'zebra', ['zebra', 'gras', 'heu', 'unterstand', 'regen'], TIER.first),
  rule('agent', 'giraffe', ['giraffe', 'blatt', 'baum', 'gross', 'erde'], TIER.second, 2),
  rule('agent', 'pinguin', ['pinguin', 'fisch', 'schnee', 'eis', 'kalt', 'wasser'], TIER.second, 2),
  rule(
    'agent',
    'elefant',
    ['elefant', 'heu', 'obst', 'gemuese', 'wasser', 'erde', 'gross'],
    TIER.known,
    3,
  ),

  // ------------------------------------------------------------ staff
  rule('agent', 'tierarzt', ['tierarzt', 'krank', 'gesund', 'untersuchen'], TIER.known, 3),

  // ------------------------------------------------------------ first buildings
  rule(
    'structure',
    'futterstand',
    ['futterstand', 'futter', 'fuettern', 'geben', 'bringen'],
    TIER.first,
  ),
  rule(
    'structure',
    'toilette',
    ['toilette', 'sauber', 'schmutzig', 'putzen', 'aufraeumen'],
    TIER.first,
  ),
  rule('structure', 'wegweiser', ['wegweiser', 'weg', 'eingang', 'tor'], TIER.first),

  // ------------------------------------------------------------ two stars
  rule(
    'structure',
    'kiosk',
    ['kiosk', 'hungrig', 'durstig', 'kaufen', 'teuer', 'brot'],
    TIER.second,
    2,
  ),
  rule('structure', 'eisstand', ['eisstand', 'eis', 'kalt', 'warm', 'lecker'], TIER.second, 2),
  rule('structure', 'cafe', ['cafe', 'brot', 'apfel', 'lecker', 'frisch', 'preis'], TIER.second, 2),
  rule(
    'structure',
    'spielplatz',
    ['spielplatz', 'spielen', 'spielzeug', 'laut', 'froehlich'],
    TIER.second,
    2,
  ),
  rule('structure', 'pflasterweg', ['pflasterweg', 'stein', 'weg', 'bauen'], TIER.second, 2),

  // ------------------------------------------------------------ three stars
  rule(
    'structure',
    'souvenirladen',
    ['souvenirladen', 'kaufen', 'teuer', 'preis', 'schoen', 'geld'],
    TIER.known,
    3,
  ),
  rule(
    'structure',
    'buehne',
    ['buehne', 'laut', 'aufgeregt', 'besucher', 'schoen', 'erfolg'],
    TIER.known,
    3,
  ),
  rule('structure', 'holzsteg', ['holzsteg', 'holz', 'wasser', 'teich', 'bauen'], TIER.known, 3),

  // ------------------------------------------------------------ four and five stars
  rule(
    'structure',
    'streichelzoo',
    ['streichelzoo', 'jung', 'klein', 'ruhig', 'nervoes', 'aengstlich', 'gluecklich'],
    TIER.well,
    4,
  ),
  rule(
    'structure',
    'zoobahn',
    ['zoobahn', 'eingang', 'tor', 'oeffnen', 'schliessen', 'metall', 'gross'],
    TIER.well,
    5,
  ),
];
