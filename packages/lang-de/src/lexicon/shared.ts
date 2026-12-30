import { noun, verb, type ItemInput } from './words.js';

/**
 * Words used by more than one theme pack, defined once with one id, so an
 * answer about Holz in the castle and in the zoo trains the same word.
 * Topics stay as the zoo had them (its vocab sets and statistics use them).
 */
export const lexicon = {
  wasser: noun('wasser', 'Wasser', 'n', null, { sg: 'water' }, 'food'),
  brot: noun('brot', 'Brot', 'n', 'Brote', { sg: 'bread', pl: 'loaves' }, 'food', { mass: true }),
  baum: noun('baum', 'Baum', 'm', 'Bäume', { sg: 'tree', pl: 'trees' }, 'weather'),
  weg: noun('weg', 'Weg', 'm', 'Wege', { sg: 'path', pl: 'paths' }, 'building', {
    also: ['the way'],
  }),
  holz: noun('holz', 'Holz', 'n', null, { sg: 'wood' }, 'building'),
  stein: noun('stein', 'Stein', 'm', 'Steine', { sg: 'stone', pl: 'stones' }, 'building'),
  mauer: noun('mauer', 'Mauer', 'f', 'Mauern', { sg: 'wall', pl: 'walls' }, 'building', {
    cefr: 'A2',
  }),
  tor: noun('tor', 'Tor', 'n', 'Tore', { sg: 'gate', pl: 'gates' }, 'building'),
  geld: noun('geld', 'Geld', 'n', null, { sg: 'money' }, 'building'),
  wissen: noun('wissen', 'Wissen', 'n', null, { sg: 'knowledge' }, 'building', {
    cefr: 'A2',
    genSg: 'Wissens',
  }),
  bauernhof: noun(
    'bauernhof',
    'Bauernhof',
    'm',
    'Bauernhöfe',
    { sg: 'farm', pl: 'farms' },
    'farm',
    {
      genSg: 'Bauernhofs',
    },
  ),
  bauen: verb('bauen', 'bauen', { inf: 'build', s: 'builds', past: 'built' }, 'care'),
  reparieren: verb(
    'reparieren',
    'reparieren',
    { inf: 'repair', s: 'repairs', past: 'repaired' },
    'care',
    {
      cefr: 'A2',
      also: ['to fix'],
    },
  ),
} satisfies Record<string, ItemInput>;
