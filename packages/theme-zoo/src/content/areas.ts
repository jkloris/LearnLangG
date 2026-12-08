import type { ThemePackInput } from '@sprachzoo/core';
import { adjective, noun, verb, type ItemInput } from './helpers.js';
import { TIER } from './unlocks.js';
import { animals } from './vocabulary.js';

/**
 * New areas for the later game: a farm, a polar world, a tropical house and an
 * aquarium. Each is opened by research (knowledge, money, stars and its own
 * words) and brings its own home, a furnishing and animals that live only
 * there, several species together; each animal then needs its words too. The two houses are big
 * buildings, so they stay construction sites for several days of orders.
 */
interface Area {
  readonly id: string;
  readonly name: { readonly de: string; readonly en: string };
  readonly words: ItemInput[];
}

const farm: Area = {
  id: 'farm',
  name: { de: 'Auf dem Bauernhof', en: 'Farm' },
  words: [
    noun('bauernhof', 'Bauernhof', 'm', 'Bauernhöfe', { sg: 'farm', pl: 'farms' }, 'farm', {
      genSg: 'Bauernhofs',
    }),
    noun('stall', 'Stall', 'm', 'Ställe', { sg: 'barn', pl: 'barns' }, 'farm', {
      cefr: 'A2',
      genSg: 'Stalls',
      also: ['the stable', 'the shed'],
    }),
    noun('kuh', 'Kuh', 'f', 'Kühe', { sg: 'cow', pl: 'cows' }, 'farm'),
    noun('schwein', 'Schwein', 'n', 'Schweine', { sg: 'pig', pl: 'pigs' }, 'farm', {
      genSg: 'Schweins',
    }),
    noun('schaf', 'Schaf', 'n', 'Schafe', { sg: 'sheep', pl: 'sheep' }, 'farm', {
      genSg: 'Schafs',
    }),
    noun('ziege', 'Ziege', 'f', 'Ziegen', { sg: 'goat', pl: 'goats' }, 'farm', { cefr: 'A2' }),
    noun('huhn', 'Huhn', 'n', 'Hühner', { sg: 'chicken', pl: 'chickens' }, 'farm', {
      genSg: 'Huhns',
      also: ['the hen'],
    }),
    noun('milch', 'Milch', 'f', null, { sg: 'milk' }, 'farm'),
    noun('ei', 'Ei', 'n', 'Eier', { sg: 'egg', pl: 'eggs' }, 'farm', { genSg: 'Eis' }),
    noun('wolle', 'Wolle', 'f', null, { sg: 'wool' }, 'farm', { cefr: 'A2' }),
  ],
};

const polar: Area = {
  id: 'polar',
  name: { de: 'In der Polarwelt', en: 'Polar world' },
  words: [
    noun(
      'polarwelt',
      'Polarwelt',
      'f',
      'Polarwelten',
      { sg: 'polar world', pl: 'polar worlds' },
      'polar',
      { cefr: 'B1' },
    ),
    noun(
      'eisscholle',
      'Eisscholle',
      'f',
      'Eisschollen',
      { sg: 'ice floe', pl: 'ice floes' },
      'polar',
      { cefr: 'B1' },
    ),
    noun('eisbaer', 'Eisbär', 'm', 'Eisbären', { sg: 'polar bear', pl: 'polar bears' }, 'polar', {
      cefr: 'A2',
      weak: true,
    }),
    noun('robbe', 'Robbe', 'f', 'Robben', { sg: 'seal', pl: 'seals' }, 'polar', { cefr: 'A2' }),
    noun('walross', 'Walross', 'n', 'Walrosse', { sg: 'walrus', pl: 'walruses' }, 'polar', {
      cefr: 'B1',
      genSg: 'Walrosses',
    }),
    noun(
      'schneeeule',
      'Schneeeule',
      'f',
      'Schneeeulen',
      { sg: 'snowy owl', pl: 'snowy owls' },
      'polar',
      { cefr: 'B1' },
    ),
    verb('schwimmen', 'schwimmen', { inf: 'swim', s: 'swims', past: 'swum' }, 'polar', {
      forms: { part: 'geschwommen' },
      sein: true,
    }),
    verb('frieren', 'frieren', { inf: 'freeze', s: 'freezes', past: 'frozen' }, 'polar', {
      cefr: 'A2',
      forms: { part: 'gefroren' },
      also: ['to be cold', 'to feel cold'],
    }),
    noun('eisberg', 'Eisberg', 'm', 'Eisberge', { sg: 'iceberg', pl: 'icebergs' }, 'polar', {
      cefr: 'A2',
      genSg: 'Eisbergs',
    }),
    noun('fell', 'Fell', 'n', 'Felle', { sg: 'fur', pl: 'furs' }, 'polar', {
      cefr: 'A2',
      genSg: 'Fells',
      also: ['the coat', 'the pelt'],
    }),
  ],
};

const tropics: Area = {
  id: 'tropics',
  name: { de: 'Im Tropenhaus', en: 'Tropical house' },
  words: [
    noun(
      'tropenhaus',
      'Tropenhaus',
      'n',
      'Tropenhäuser',
      { sg: 'tropical house', pl: 'tropical houses' },
      'tropics',
      { cefr: 'B1', genSg: 'Tropenhauses' },
    ),
    noun('liane', 'Liane', 'f', 'Lianen', { sg: 'vine', pl: 'vines' }, 'tropics', {
      cefr: 'B1',
      also: ['the liana'],
    }),
    noun('schlange', 'Schlange', 'f', 'Schlangen', { sg: 'snake', pl: 'snakes' }, 'tropics'),
    noun('frosch', 'Frosch', 'm', 'Frösche', { sg: 'frog', pl: 'frogs' }, 'tropics', {
      genSg: 'Frosches',
    }),
    noun('faultier', 'Faultier', 'n', 'Faultiere', { sg: 'sloth', pl: 'sloths' }, 'tropics', {
      cefr: 'B1',
      genSg: 'Faultiers',
    }),
    noun(
      'schmetterling',
      'Schmetterling',
      'm',
      'Schmetterlinge',
      { sg: 'butterfly', pl: 'butterflies' },
      'tropics',
      { cefr: 'A2', genSg: 'Schmetterlings' },
    ),
    noun('insekt', 'Insekt', 'n', 'Insekten', { sg: 'insect', pl: 'insects' }, 'tropics', {
      cefr: 'A2',
      genSg: 'Insekts',
      also: ['the bug'],
    }),
    adjective('feucht', 'feucht', 'humid', 'tropics', { cefr: 'A2', also: ['damp', 'moist'] }),
    adjective('heiss', 'heiß', 'hot', 'tropics'),
    adjective('langsam', 'langsam', 'slow', 'tropics', { also: ['slowly'] }),
    adjective('bunt', 'bunt', 'colourful', 'tropics', { also: ['colorful'] }),
  ],
};

const sea: Area = {
  id: 'sea',
  name: { de: 'Im Aquarium', en: 'Aquarium' },
  words: [
    noun('aquarium', 'Aquarium', 'n', 'Aquarien', { sg: 'aquarium', pl: 'aquariums' }, 'sea', {
      cefr: 'A2',
      genSg: 'Aquariums',
    }),
    noun('koralle', 'Koralle', 'f', 'Korallen', { sg: 'coral', pl: 'corals' }, 'sea', {
      cefr: 'B1',
    }),
    noun('meer', 'Meer', 'n', 'Meere', { sg: 'sea', pl: 'seas' }, 'sea', {
      genSg: 'Meeres',
      also: ['the ocean'],
    }),
    noun('hai', 'Hai', 'm', 'Haie', { sg: 'shark', pl: 'sharks' }, 'sea', {
      cefr: 'A2',
      genSg: 'Hais',
    }),
    noun('qualle', 'Qualle', 'f', 'Quallen', { sg: 'jellyfish', pl: 'jellyfish' }, 'sea', {
      cefr: 'B1',
    }),
    noun(
      'schildkroete',
      'Schildkröte',
      'f',
      'Schildkröten',
      { sg: 'turtle', pl: 'turtles' },
      'sea',
      { cefr: 'A2', also: ['the tortoise'] },
    ),
    noun('krake', 'Krake', 'm', 'Kraken', { sg: 'octopus', pl: 'octopuses' }, 'sea', {
      cefr: 'B1',
      weak: true,
    }),
    verb('tauchen', 'tauchen', { inf: 'dive', s: 'dives', past: 'dived' }, 'sea', {
      cefr: 'A2',
      sein: true,
    }),
    noun('welle', 'Welle', 'f', 'Wellen', { sg: 'wave', pl: 'waves' }, 'sea', { cefr: 'A2' }),
    noun('muschel', 'Muschel', 'f', 'Muscheln', { sg: 'shell', pl: 'shells' }, 'sea', {
      cefr: 'A2',
      also: ['the seashell', 'the mussel'],
    }),
  ],
};

const AREAS = [farm, polar, tropics, sea];

export const areaItems: ItemInput[] = AREAS.flatMap((a) => a.words);

export const areaVocabSets: ThemePackInput['vocabSets'] = AREAS.map((a) => ({
  id: a.id,
  name: { de: a.name.de, en: `${a.name.en} (new area)` },
  itemIds: a.words.map((w) => w.id),
}));

/**
 * Every animal, old and new: the slot for events and placement quizzes, which
 * name the zoo's own residents (the animals vocabulary set has the first ones only).
 */
export const anyAnimal = (): { items: string[] } => ({
  items: [...animals.map((a) => a.id), ...areaAgents.map((a) => a.itemId)],
});

type StructureInput = ThemePackInput['structures'][number];

/** A home drawn as a fence, like the enclosure. */
const drawnHome = (
  id: string,
  ground: string,
  cost: number,
  upkeep: number,
  capacity: number,
): StructureInput => ({
  id,
  itemId: id,
  category: 'habitat',
  size: { w: 4, h: 4 },
  resizable: { min: { w: 3, h: 3 }, max: { w: 8, h: 8 } },
  outline: { minCells: 9, maxCells: 120 },
  ground,
  cost: { geld: cost },
  upkeep: { geld: upkeep },
  capacity,
  mixed: true,
  sprite: id,
  stats: { baseQuality: 55 },
});

/** A big house with its ground already laid: a long construction site. */
const house = (
  id: string,
  ground: string,
  cost: number,
  upkeep: number,
  capacity: number,
): StructureInput => ({
  id,
  itemId: id,
  category: 'habitat',
  size: { w: 6, h: 5 },
  ground,
  cost: { geld: cost },
  upkeep: { geld: upkeep },
  capacity,
  mixed: true,
  sprite: id,
  stats: { baseQuality: 70 },
});

export const areaStructures: ThemePackInput['structures'] = [
  drawnHome('bauernhof', 'gras', 2500, 60, 6),
  drawnHome('polarwelt', 'schnee', 5000, 150, 4),
  house('tropenhaus', 'erde', 15000, 300, 8),
  house('aquarium', 'wasser', 20000, 400, 10),
];

export const areaFurnishings: NonNullable<ThemePackInput['furnishings']> = [
  { id: 'stall', itemId: 'stall', cost: { geld: 600 }, sprite: 'f-stall' },
  { id: 'eisscholle', itemId: 'eisscholle', cost: { geld: 400 }, sprite: 'f-eisscholle' },
  { id: 'liane', itemId: 'liane', cost: { geld: 250 }, sprite: 'f-liane', natural: true },
  { id: 'koralle', itemId: 'koralle', cost: { geld: 500 }, sprite: 'f-koralle' },
];

type AgentInput = ThemePackInput['agents'][number];
type Needs = NonNullable<AgentInput['needs']>;

const animal = (
  id: string,
  home: string,
  cost: number,
  feedPerDay: number,
  consumes: string[],
  appeal: number,
  life: readonly [adultAge: number, lifespan: number, breedChance: number],
  needs: Needs,
): AgentInput => ({
  id,
  itemId: id,
  role: 'animal',
  cost: { geld: cost },
  upkeep: { futter: feedPerDay },
  housedIn: [home],
  consumes,
  sprite: id,
  stats: { appeal, adultAge: life[0], lifespan: life[1], breedChance: life[2] },
  needs,
});

const text = (de: string, en: string) => ({ de, en });

export const areaAgents: ThemePackInput['agents'] = [
  // ------------------------------------------------------------ farm
  animal('kuh', 'bauernhof', 1500, 4, ['gras', 'heu'], 5, [6, 60, 0.12], {
    space: 6,
    ground: { gras: 0.6 },
    furnishings: { stall: 1 },
    text: text(
      'Kühe fressen den ganzen Tag Gras und Heu. Nachts schlafen sie gern im Stall.',
      'Cows eat grass and hay all day long. At night they like sleeping in the barn.',
    ),
  }),
  animal('schwein', 'bauernhof', 1000, 3, ['gemuese', 'obst', 'karotte'], 4, [4, 50, 0.2], {
    space: 4,
    ground: { erde: 0.5 },
    furnishings: { stall: 1 },
    text: text(
      'Schweine wühlen gern in der Erde. Sie fressen Gemüse, Obst und Karotten.',
      'Pigs like rooting in the soil. They eat vegetables, fruit and carrots.',
    ),
  }),
  animal('schaf', 'bauernhof', 900, 3, ['gras', 'heu'], 4, [4, 50, 0.18], {
    space: 4,
    ground: { gras: 0.6 },
    furnishings: { stall: 1 },
    text: text(
      'Schafe leben gern zusammen auf einer grünen Wiese. Im Stall sind sie sicher.',
      'Sheep like living together on a green meadow. In the barn they are safe.',
    ),
  }),
  animal('ziege', 'bauernhof', 800, 2, ['heu', 'blatt', 'karotte'], 5, [3, 45, 0.2], {
    space: 3,
    ground: { erde: 0.3, gras: 0.3 },
    furnishings: { felsen: 1 },
    text: text(
      'Ziegen klettern gern auf Felsen. Sie fressen Heu, Blätter und Karotten.',
      'Goats like climbing on rocks. They eat hay, leaves and carrots.',
    ),
  }),
  animal('huhn', 'bauernhof', 300, 1, ['weizen'], 3, [2, 30, 0.25], {
    space: 1,
    ground: { erde: 0.3 },
    furnishings: { stall: 1 },
    text: text(
      'Hühner picken Weizen auf der Erde und legen jeden Morgen Eier im Stall.',
      'Chickens peck wheat on the ground and lay eggs in the barn every morning.',
    ),
  }),
  // ------------------------------------------------------------ polar world
  animal('eisbaer', 'polarwelt', 7000, 5, ['fisch', 'fleisch'], 12, [10, 70, 0.06], {
    space: 8,
    ground: { schnee: 0.4, wasser: 0.3 },
    furnishings: { eisscholle: 1 },
    text: text(
      'Eisbären lieben die Kälte. Sie schwimmen im eiskalten Wasser und ruhen sich auf einer Eisscholle aus.',
      'Polar bears love the cold. They swim in icy water and rest on an ice floe.',
    ),
  }),
  animal('robbe', 'polarwelt', 3000, 3, ['fisch'], 8, [5, 40, 0.15], {
    space: 4,
    ground: { wasser: 0.5, schnee: 0.2 },
    furnishings: { eisscholle: 1 },
    text: text(
      'Robben schwimmen schnell. Danach liegen sie gern auf einer Eisscholle in der Sonne.',
      'Seals swim fast. Afterwards they like lying on an ice floe in the sun.',
    ),
  }),
  animal('walross', 'polarwelt', 5000, 5, ['fisch'], 9, [10, 80, 0.06], {
    space: 7,
    ground: { wasser: 0.4, schnee: 0.3 },
    furnishings: { felsen: 1 },
    text: text(
      'Walrosse sind schwer und laut. Sie liegen zusammen auf Felsen am Wasser.',
      'Walruses are heavy and loud. They lie together on rocks by the water.',
    ),
  }),
  animal('schneeeule', 'polarwelt', 2000, 1, ['fleisch'], 6, [3, 40, 0.12], {
    space: 3,
    ground: { schnee: 0.5 },
    furnishings: { baum: 1 },
    text: text(
      'Schneeeulen sind weiß wie der Schnee. Sie sitzen still auf einem Baum und frieren nie.',
      'Snowy owls are as white as snow. They sit quietly in a tree and are never cold.',
    ),
  }),
  // ------------------------------------------------------------ tropical house
  animal('schlange', 'tropenhaus', 2500, 1, ['fleisch'], 8, [4, 50, 0.1], {
    space: 2,
    ground: { erde: 0.4, sand: 0.2 },
    furnishings: { felsen: 1, liane: 1 },
    text: text(
      'Schlangen mögen es warm und feucht. Sie liegen auf warmen Felsen oder hängen an einer Liane.',
      'Snakes like it warm and humid. They lie on warm rocks or hang from a vine.',
    ),
  }),
  animal('frosch', 'tropenhaus', 500, 1, ['insekt'], 5, [2, 20, 0.25], {
    space: 1,
    ground: { wasser: 0.3 },
    furnishings: { busch: 1 },
    text: text(
      'Frösche leben am Wasser. Sie springen weit und fangen Insekten.',
      'Frogs live by the water. They jump far and catch insects.',
    ),
  }),
  animal('faultier', 'tropenhaus', 3500, 2, ['blatt', 'obst'], 9, [6, 60, 0.06], {
    space: 3,
    ground: { erde: 0.3 },
    furnishings: { liane: 2, baum: 1 },
    text: text(
      'Faultiere sind sehr langsam. Sie hängen den ganzen Tag an einer Liane und schlafen viel.',
      'Sloths are very slow. They hang from a vine all day and sleep a lot.',
    ),
  }),
  animal('schmetterling', 'tropenhaus', 300, 1, ['obst'], 6, [1, 15, 0.3], {
    space: 1,
    ground: { gras: 0.3 },
    furnishings: { busch: 2 },
    text: text(
      'Schmetterlinge sind bunt. Sie fliegen von Busch zu Busch und trinken den Saft von süßem Obst.',
      'Butterflies are colourful. They fly from bush to bush and drink the juice of sweet fruit.',
    ),
  }),
  // ------------------------------------------------------------ aquarium
  animal('hai', 'aquarium', 9000, 4, ['fisch', 'fleisch'], 13, [10, 90, 0.04], {
    space: 10,
    ground: { wasser: 0.8 },
    furnishings: { felsen: 1 },
    text: text(
      'Haie schwimmen immer. Sie brauchen sehr viel Wasser und fressen Fisch und Fleisch.',
      'Sharks are always swimming. They need a great deal of water and eat fish and meat.',
    ),
  }),
  animal('qualle', 'aquarium', 1200, 1, ['fisch'], 7, [1, 20, 0.3], {
    space: 2,
    ground: { wasser: 0.9 },
    furnishings: { koralle: 1 },
    text: text(
      'Quallen schweben langsam durch das Wasser. Sie brauchen fast nur Wasser.',
      'Jellyfish drift slowly through the water. They need almost nothing but water.',
    ),
  }),
  animal('schildkroete', 'aquarium', 2500, 2, ['gemuese', 'blatt'], 8, [10, 100, 0.05], {
    space: 4,
    ground: { wasser: 0.5, sand: 0.2 },
    furnishings: { felsen: 1 },
    text: text(
      'Schildkröten schwimmen ruhig durch das Meer und legen ihre Eier in den Sand.',
      'Turtles swim calmly through the sea and lay their eggs in the sand.',
    ),
  }),
  animal('krake', 'aquarium', 3000, 2, ['fisch'], 9, [3, 30, 0.12], {
    space: 3,
    ground: { wasser: 0.7 },
    furnishings: { koralle: 1, felsen: 1 },
    text: text(
      'Kraken sind sehr klug. Sie verstecken sich zwischen Korallen und Felsen.',
      'Octopuses are very clever. They hide between corals and rocks.',
    ),
  }),
];

const words = (items: string[], min: number) => ({ kind: 'words' as const, items, min });
/** Grammar map: each area also needs a grammar topic at about 60 % right. */
const grammar = (concept: string) => ({ kind: 'grammar' as const, concept, min: 0.6 });

/** Opening an area: knowledge and money, stars, and the area's first words. */
export const areaResearch: NonNullable<ThemePackInput['research']> = [
  {
    id: 'bauernhof',
    unlocks: [
      { kind: 'structure', id: 'bauernhof' },
      { kind: 'furnishing', id: 'stall' },
    ],
    cost: { wissen: 20, geld: 4000 },
    requires: [
      { kind: 'rating', min: 2 },
      words(['bauernhof', 'stall', 'kuh', 'huhn', 'milch', 'ei'], TIER.first),
      grammar('grammar.articles'),
    ],
  },
  {
    id: 'polarwelt',
    unlocks: [
      { kind: 'structure', id: 'polarwelt' },
      { kind: 'furnishing', id: 'eisscholle' },
    ],
    cost: { wissen: 40, geld: 10000 },
    requires: [
      { kind: 'rating', min: 3 },
      words(['polarwelt', 'eisscholle', 'eis', 'schnee', 'kaelte', 'frieren'], TIER.second),
      grammar('grammar.case'),
    ],
  },
  {
    id: 'tropenhaus',
    unlocks: [
      { kind: 'structure', id: 'tropenhaus' },
      { kind: 'furnishing', id: 'liane' },
    ],
    cost: { wissen: 60, geld: 15000 },
    requires: [
      { kind: 'rating', min: 4 },
      words(['tropenhaus', 'liane', 'feucht', 'heiss', 'regen', 'warm'], TIER.known),
      grammar('grammar.two-way-prepositions'),
    ],
  },
  {
    id: 'aquarium',
    unlocks: [
      { kind: 'structure', id: 'aquarium' },
      { kind: 'furnishing', id: 'koralle' },
    ],
    cost: { wissen: 80, geld: 25000 },
    requires: [
      { kind: 'rating', min: 5 },
      words(['aquarium', 'koralle', 'meer', 'tauchen', 'glas', 'wasser'], TIER.known),
      grammar('grammar.perfect'),
    ],
  },
];

/** Each animal of an area: the area opened, and its own words. */
const resident = (id: string, area: string, items: string[], min: number) => ({
  id,
  unlocks: [{ kind: 'agent' as const, id }],
  requires: [{ kind: 'research' as const, id: area }, words(items, min)],
});

export const areaUnlockRules: ThemePackInput['unlockRules'] = [
  resident('kuh', 'bauernhof', ['kuh', 'milch', 'gras', 'stall'], TIER.first),
  resident('huhn', 'bauernhof', ['huhn', 'ei', 'weizen'], TIER.first),
  resident('schwein', 'bauernhof', ['schwein', 'erde', 'gemuese', 'karotte'], TIER.first),
  resident('schaf', 'bauernhof', ['schaf', 'wolle', 'gras', 'heu'], TIER.second),
  resident('ziege', 'bauernhof', ['ziege', 'felsen', 'heu', 'blatt'], TIER.second),
  resident('robbe', 'polarwelt', ['robbe', 'fisch', 'schwimmen', 'eisscholle'], TIER.second),
  resident('schneeeule', 'polarwelt', ['schneeeule', 'schnee', 'baum', 'frieren'], TIER.second),
  resident('walross', 'polarwelt', ['walross', 'felsen', 'laut', 'kaelte'], TIER.known),
  resident(
    'eisbaer',
    'polarwelt',
    ['eisbaer', 'eisscholle', 'kaelte', 'frieren', 'schwimmen'],
    TIER.known,
  ),
  resident('frosch', 'tropenhaus', ['frosch', 'insekt', 'wasser', 'feucht'], TIER.second),
  resident('schmetterling', 'tropenhaus', ['schmetterling', 'bunt', 'busch', 'obst'], TIER.second),
  resident('schlange', 'tropenhaus', ['schlange', 'gefaehrlich', 'warm', 'liane'], TIER.known),
  resident('faultier', 'tropenhaus', ['faultier', 'langsam', 'liane', 'schlafen'], TIER.known),
  resident('qualle', 'aquarium', ['qualle', 'meer', 'wasser'], TIER.second),
  resident(
    'schildkroete',
    'aquarium',
    ['schildkroete', 'sand', 'ei', 'meer', 'langsam'],
    TIER.known,
  ),
  resident('krake', 'aquarium', ['krake', 'koralle', 'tauchen', 'meer'], TIER.known),
  resident('hai', 'aquarium', ['hai', 'gefaehrlich', 'meer', 'tauchen', 'fisch'], TIER.well),
];

type Asset = ThemePackInput['assets'][string];
const mark = (color: string, label: string): Asset => ({
  kind: 'shape',
  shape: 'circle',
  color,
  label,
});

/** Coloured shapes until pixel art arrives. */
export const areaAssets: ThemePackInput['assets'] = {
  bauernhof: { kind: 'shape', shape: 'square', color: '#c8d98a' },
  polarwelt: { kind: 'shape', shape: 'square', color: '#dbeaf2' },
  tropenhaus: { kind: 'shape', shape: 'square', color: '#3f8f5a', label: 'TH' },
  aquarium: { kind: 'shape', shape: 'square', color: '#2f6fb2', label: 'Aq' },
  'f-stall': { kind: 'shape', shape: 'triangle', color: '#9b3b2b' },
  'f-eisscholle': { kind: 'shape', shape: 'hexagon', color: '#e6f3fa' },
  'f-liane': { kind: 'shape', shape: 'diamond', color: '#3f7f2a' },
  'f-koralle': { kind: 'shape', shape: 'star', color: '#f07a6a' },
  kuh: mark('#f2f2f2', 'Ku'),
  schwein: mark('#f2a7b5', 'Sw'),
  schaf: mark('#eeeadf', 'Sf'),
  ziege: mark('#b9a27a', 'Zi'),
  huhn: mark('#f6f0e0', 'Hu'),
  eisbaer: mark('#f4f7fa', 'Eb'),
  robbe: mark('#7d8a94', 'Ro'),
  walross: mark('#8a6a50', 'Wa'),
  schneeeule: mark('#fbfbfb', 'Se'),
  schlange: mark('#5c8a2e', 'Sl'),
  frosch: mark('#4fbf3a', 'Fr'),
  faultier: mark('#8a7358', 'Fa'),
  schmetterling: mark('#e86ad0', 'Sm'),
  hai: mark('#6b7f94', 'Hai'),
  qualle: mark('#c7a0f0', 'Qu'),
  schildkroete: mark('#5f8a4a', 'Sk'),
  krake: mark('#d05a4a', 'Kr'),
};
