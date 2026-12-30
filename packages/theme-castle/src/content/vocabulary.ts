import type { ThemePackInput } from '@sprachzoo/core';
import { lexicon, noun, phrase, verb, type ItemInput } from '@sprachzoo/lang-de';

/**
 * The castle's words. Words the zoo also uses come from the shared lexicon
 * (same id, same definition), so knowing Holz in one game counts in both.
 */

const n = noun;

export const castleWords = {
  burg: n('burg', 'Burg', 'f', 'Burgen', { sg: 'castle', pl: 'castles' }, 'castle'),
  stadt: n('stadt', 'Stadt', 'f', 'Städte', { sg: 'town', pl: 'towns' }, 'castle', {
    also: ['the city'],
  }),
  turm: n('turm', 'Turm', 'm', 'Türme', { sg: 'tower', pl: 'towers' }, 'castle', {
    genSg: 'Turms',
  }),
  strasse: n('strasse', 'Straße', 'f', 'Straßen', { sg: 'road', pl: 'roads' }, 'castle', {
    also: ['the street'],
  }),
  haus: n('haus', 'Haus', 'n', 'Häuser', { sg: 'house', pl: 'houses' }, 'castle'),
  bergfried: n('bergfried', 'Bergfried', 'm', 'Bergfriede', { sg: 'keep', pl: 'keeps' }, 'castle', {
    cefr: 'B1',
  }),
  festung: n(
    'festung',
    'Festung',
    'f',
    'Festungen',
    { sg: 'fortress', pl: 'fortresses' },
    'castle',
    {
      cefr: 'A2',
    },
  ),
  handelsstadt: n(
    'handelsstadt',
    'Handelsstadt',
    'f',
    'Handelsstädte',
    { sg: 'trade town', pl: 'trade towns' },
    'castle',
    {
      cefr: 'B1',
    },
  ),
  klosterstadt: n(
    'klosterstadt',
    'Klosterstadt',
    'f',
    'Klosterstädte',
    { sg: 'monastery town', pl: 'monastery towns' },
    'castle',
    {
      cefr: 'B1',
    },
  ),
  lager: n('lager', 'Lager', 'n', 'Lager', { sg: 'storehouse', pl: 'storehouses' }, 'castle', {
    cefr: 'A2',
    also: ['the store', 'the warehouse'],
  }),

  feld: n('feld', 'Feld', 'n', 'Felder', { sg: 'field', pl: 'fields' }, 'land'),
  wald: n('wald', 'Wald', 'm', 'Wälder', { sg: 'forest', pl: 'forests' }, 'land', {
    also: ['the woods'],
  }),
  huegel: n('huegel', 'Hügel', 'm', 'Hügel', { sg: 'hill', pl: 'hills' }, 'land', { cefr: 'A2' }),
  berg: n('berg', 'Berg', 'm', 'Berge', { sg: 'mountain', pl: 'mountains' }, 'land'),
  kachel: n('kachel', 'Kachel', 'f', 'Kacheln', { sg: 'tile', pl: 'tiles' }, 'land', {
    cefr: 'B1',
  }),

  eisen: n('eisen', 'Eisen', 'n', null, { sg: 'iron' }, 'goods', { cefr: 'A2' }),
  getreide: n('getreide', 'Getreide', 'n', null, { sg: 'grain' }, 'goods', {
    cefr: 'A2',
    also: ['the corn'],
  }),
  mehl: n('mehl', 'Mehl', 'n', null, { sg: 'flour' }, 'goods', { cefr: 'A2' }),
  gold: n('gold', 'Gold', 'n', null, { sg: 'gold' }, 'goods'),
  ware: n('ware', 'Ware', 'f', 'Waren', { sg: 'goods', pl: 'goods' }, 'trade', {
    cefr: 'B1',
    also: ['the product'],
  }),

  holzfaeller: n(
    'holzfaeller',
    'Holzfäller',
    'm',
    'Holzfäller',
    { sg: 'woodcutter', pl: 'woodcutters' },
    'work',
    {
      cefr: 'B1',
    },
  ),
  steinbruch: n(
    'steinbruch',
    'Steinbruch',
    'm',
    'Steinbrüche',
    { sg: 'quarry', pl: 'quarries' },
    'work',
    {
      cefr: 'B1',
    },
  ),
  mine: n('mine', 'Mine', 'f', 'Minen', { sg: 'mine', pl: 'mines' }, 'work', { cefr: 'A2' }),
  eisenmine: n(
    'eisenmine',
    'Eisenmine',
    'f',
    'Eisenminen',
    { sg: 'iron mine', pl: 'iron mines' },
    'work',
    {
      cefr: 'B1',
    },
  ),
  bauer: n('bauer', 'Bauer', 'm', 'Bauern', { sg: 'farmer', pl: 'farmers' }, 'work', {
    weak: true,
  }),
  hof: n('hof', 'Hof', 'm', 'Höfe', { sg: 'yard', pl: 'yards' }, 'work', {
    cefr: 'A2',
    also: ['the courtyard', 'the farm'],
  }),
  muehle: n('muehle', 'Mühle', 'f', 'Mühlen', { sg: 'mill', pl: 'mills' }, 'work', { cefr: 'A2' }),
  backhaus: n(
    'backhaus',
    'Backhaus',
    'n',
    'Backhäuser',
    { sg: 'bakehouse', pl: 'bakehouses' },
    'work',
    {
      cefr: 'B1',
      also: ['the bakery'],
    },
  ),
  waffe: n('waffe', 'Waffe', 'f', 'Waffen', { sg: 'weapon', pl: 'weapons' }, 'army', {
    cefr: 'A2',
  }),
  schmiede: n('schmiede', 'Schmiede', 'f', 'Schmieden', { sg: 'forge', pl: 'forges' }, 'work', {
    cefr: 'B1',
    also: ['the smithy'],
  }),
  waffenschmiede: n(
    'waffenschmiede',
    'Waffenschmiede',
    'f',
    'Waffenschmieden',
    { sg: 'weapon forge', pl: 'weapon forges' },
    'work',
    { cefr: 'B1', also: ['the armoury'] },
  ),
  bognerei: n('bognerei', 'Bognerei', 'f', 'Bognereien', { sg: 'bowyer', pl: 'bowyers' }, 'work', {
    cefr: 'B2',
    also: ["the bowyer's workshop"],
  }),
  kaserne: n('kaserne', 'Kaserne', 'f', 'Kasernen', { sg: 'barracks', pl: 'barracks' }, 'army', {
    cefr: 'B1',
  }),
  wache: n('wache', 'Wache', 'f', 'Wachen', { sg: 'guard', pl: 'guards' }, 'army', { cefr: 'A2' }),
  wachturm: n(
    'wachturm',
    'Wachturm',
    'm',
    'Wachtürme',
    { sg: 'watchtower', pl: 'watchtowers' },
    'army',
    {
      cefr: 'B1',
    },
  ),
  markt: n('markt', 'Markt', 'm', 'Märkte', { sg: 'market', pl: 'markets' }, 'trade'),
  platz: n('platz', 'Platz', 'm', 'Plätze', { sg: 'square', pl: 'squares' }, 'trade', {
    also: ['the place'],
  }),
  marktplatz: n(
    'marktplatz',
    'Marktplatz',
    'm',
    'Marktplätze',
    { sg: 'market square', pl: 'market squares' },
    'trade',
    {
      cefr: 'A2',
    },
  ),
  haendler: n('haendler', 'Händler', 'm', 'Händler', { sg: 'trader', pl: 'traders' }, 'trade', {
    cefr: 'A2',
    also: ['the merchant'],
  }),
  handel: n('handel', 'Handel', 'm', null, { sg: 'trade' }, 'trade', { cefr: 'B1' }),
  kloster: n(
    'kloster',
    'Kloster',
    'n',
    'Klöster',
    { sg: 'monastery', pl: 'monasteries' },
    'church',
    {
      cefr: 'A2',
      genSg: 'Klosters',
    },
  ),
  moench: n('moench', 'Mönch', 'm', 'Mönche', { sg: 'monk', pl: 'monks' }, 'church', {
    cefr: 'B1',
  }),
  buch: n('buch', 'Buch', 'n', 'Bücher', { sg: 'book', pl: 'books' }, 'church'),
  kirche: n('kirche', 'Kirche', 'f', 'Kirchen', { sg: 'church', pl: 'churches' }, 'church'),
  schule: n('schule', 'Schule', 'f', 'Schulen', { sg: 'school', pl: 'schools' }, 'church'),

  soldat: n('soldat', 'Soldat', 'm', 'Soldaten', { sg: 'soldier', pl: 'soldiers' }, 'army', {
    cefr: 'A2',
    weak: true,
  }),
  schwert: n('schwert', 'Schwert', 'n', 'Schwerter', { sg: 'sword', pl: 'swords' }, 'army', {
    cefr: 'A2',
  }),
  bogen: n('bogen', 'Bogen', 'm', 'Bögen', { sg: 'bow', pl: 'bows' }, 'army', { cefr: 'A2' }),
  schwertkaempfer: n(
    'schwertkaempfer',
    'Schwertkämpfer',
    'm',
    'Schwertkämpfer',
    { sg: 'swordsman', pl: 'swordsmen' },
    'army',
    { cefr: 'B1' },
  ),
  bogenschuetze: n(
    'bogenschuetze',
    'Bogenschütze',
    'm',
    'Bogenschützen',
    { sg: 'archer', pl: 'archers' },
    'army',
    {
      cefr: 'B1',
      weak: true,
    },
  ),
  ritter: n('ritter', 'Ritter', 'm', 'Ritter', { sg: 'knight', pl: 'knights' }, 'army', {
    cefr: 'A2',
  }),
  schild: n('schild', 'Schild', 'm', 'Schilde', { sg: 'shield', pl: 'shields' }, 'army', {
    cefr: 'A2',
  }),
  ruestung: n('ruestung', 'Rüstung', 'f', 'Rüstungen', { sg: 'armour', pl: 'armours' }, 'army', {
    cefr: 'B1',
    also: ['the armor'],
  }),
  raeuber: n('raeuber', 'Räuber', 'm', 'Räuber', { sg: 'robber', pl: 'robbers' }, 'army', {
    cefr: 'A2',
    also: ['the raider', 'the bandit'],
  }),
  feind: n('feind', 'Feind', 'm', 'Feinde', { sg: 'enemy', pl: 'enemies' }, 'army', { cefr: 'A2' }),
  graf: n('graf', 'Graf', 'm', 'Grafen', { sg: 'count', pl: 'counts' }, 'army', {
    cefr: 'B1',
    weak: true,
  }),
  spaeher: n('spaeher', 'Späher', 'm', 'Späher', { sg: 'scout', pl: 'scouts' }, 'army', {
    cefr: 'B1',
  }),
  angriff: n('angriff', 'Angriff', 'm', 'Angriffe', { sg: 'attack', pl: 'attacks' }, 'army', {
    cefr: 'A2',
  }),
  schlacht: n('schlacht', 'Schlacht', 'f', 'Schlachten', { sg: 'battle', pl: 'battles' }, 'army', {
    cefr: 'B1',
  }),
  brief: n('brief', 'Brief', 'm', 'Briefe', { sg: 'letter', pl: 'letters' }, 'army'),

  verteidigen: verb(
    'verteidigen',
    'verteidigen',
    { inf: 'defend', s: 'defends', past: 'defended' },
    'army',
    {
      cefr: 'B1',
      governs: 'acc',
    },
  ),
  angreifen: verb(
    'angreifen',
    'angreifen',
    { inf: 'attack', s: 'attacks', past: 'attacked' },
    'army',
    {
      cefr: 'B1',
      prefix: 'an',
      forms: { part: 'gegriffen' },
      governs: 'acc',
    },
  ),
  ernten: verb('ernten', 'ernten', { inf: 'harvest', s: 'harvests', past: 'harvested' }, 'land', {
    cefr: 'A2',
  }),
  schicken: verb('schicken', 'schicken', { inf: 'send', s: 'sends', past: 'sent' }, 'army', {
    cefr: 'A2',
  }),
  ausbilden: verb(
    'ausbilden',
    'ausbilden',
    { inf: 'train', s: 'trains', past: 'trained' },
    'army',
    {
      cefr: 'B1',
      prefix: 'aus',
    },
  ),
  erobern: verb(
    'erobern',
    'erobern',
    { inf: 'conquer', s: 'conquers', past: 'conquered' },
    'army',
    {
      cefr: 'B1',
      also: ['to take'],
    },
  ),
  kaempfen: verb('kaempfen', 'kämpfen', { inf: 'fight', s: 'fights', past: 'fought' }, 'army', {
    cefr: 'A2',
  }),

  imWald: phrase('im-wald', 'im Wald', 'in the forest', 'land', { cefr: 'A2' }),
  amHuegel: phrase('am-huegel', 'am Hügel', 'by the hill', 'land', { cefr: 'A2' }),
  amBerg: phrase('am-berg', 'am Berg', 'by the mountain', 'land', { cefr: 'A2' }),
  aufDemFeld: phrase('auf-dem-feld', 'auf dem Feld', 'in the field', 'land', { cefr: 'A2' }),
  inDerStadt: phrase('in-der-stadt', 'in der Stadt', 'in the town', 'castle', { cefr: 'A2' }),
} satisfies Record<string, ItemInput>;

/** Shared words the castle uses too. */
const shared = [
  lexicon.holz,
  lexicon.stein,
  lexicon.mauer,
  lexicon.tor,
  lexicon.geld,
  lexicon.wissen,
  lexicon.brot,
  lexicon.weg,
  lexicon.baum,
  lexicon.wasser,
  lexicon.bauernhof,
  lexicon.bauen,
  lexicon.reparieren,
];

export const items: ItemInput[] = [...shared, ...Object.values(castleWords)];

const idsOf = (topic: string): string[] =>
  items.filter((i) => i.tags.topics.includes(topic)).map((i) => i.id);

export const vocabSets: ThemePackInput['vocabSets'] = [
  {
    id: 'castle',
    name: { de: 'Burg und Stadt', en: 'Castle and town' },
    itemIds: [...idsOf('castle'), 'mauer', 'tor'],
  },
  { id: 'land', name: { de: 'Land', en: 'Land' }, itemIds: [...idsOf('land'), 'baum', 'weg'] },
  {
    id: 'goods',
    name: { de: 'Waren', en: 'Goods' },
    itemIds: [...idsOf('goods'), 'holz', 'stein', 'brot', 'geld', 'wissen', 'wasser'],
  },
  {
    id: 'work',
    name: { de: 'Arbeit', en: 'Work' },
    itemIds: [...idsOf('work'), 'bauernhof', 'bauen', 'reparieren'],
  },
  { id: 'army', name: { de: 'Heer', en: 'Army' }, itemIds: idsOf('army') },
  { id: 'trade', name: { de: 'Handel', en: 'Trade' }, itemIds: idsOf('trade') },
  {
    id: 'church',
    name: { de: 'Kloster und Schule', en: 'Monastery and school' },
    itemIds: idsOf('church'),
  },
];
