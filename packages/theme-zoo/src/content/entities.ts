import type { ThemePackInput } from '@sprachzoo/core';

export const resources: ThemePackInput['resources'] = [
  { id: 'geld', itemId: 'geld', role: 'money', initial: 7000, sprite: 'res-geld' },
  // Earned in the academy, spent on research.
  { id: 'wissen', itemId: 'wissen', role: 'knowledge', initial: 0, min: 0, sprite: 'res-wissen' },
  { id: 'futter', itemId: 'futter', role: 'food', initial: 200, min: 0, sprite: 'res-futter' },
  {
    id: 'zufriedenheit',
    itemId: 'zufriedenheit',
    role: 'satisfaction',
    initial: 50,
    min: 0,
    max: 100,
    sprite: 'res-zufriedenheit',
  },
];

type StructureInput = ThemePackInput['structures'][number];

/** A building for visitors: shop, attraction or amenity. */
const visitorBuilding = (
  id: string,
  category: 'shop' | 'attraction' | 'amenity',
  size: { w: number; h: number },
  cost: number,
  upkeep: number,
  stats: Record<string, number>,
): StructureInput => ({
  id,
  itemId: id,
  category,
  size,
  cost: { geld: cost },
  upkeep: upkeep > 0 ? { geld: upkeep } : {},
  sprite: id,
  stats,
});

const path = (id: string, cost: number, comfort: number): StructureInput => ({
  id,
  itemId: id,
  category: 'path',
  size: { w: 1, h: 1 },
  cost: { geld: cost },
  upkeep: {},
  sprite: id,
  stats: { comfort },
});

export const structures: ThemePackInput['structures'] = [
  {
    // Drawn as a fence of posts (9 to 120 cells); cost and capacity are for 16 cells.
    // Older zoos have rectangles (3×3 to 8×8), which can still be resized.
    id: 'gehege',
    itemId: 'gehege',
    category: 'habitat',
    size: { w: 4, h: 4 },
    resizable: { min: { w: 3, h: 3 }, max: { w: 8, h: 8 } },
    outline: { minCells: 9, maxCells: 120 },
    ground: 'gras',
    cost: { geld: 2000 },
    upkeep: { geld: 80 },
    capacity: 4,
    sprite: 'gehege',
    stats: { baseQuality: 50 },
  },
  {
    id: 'futterstand',
    itemId: 'futterstand',
    category: 'feeding',
    size: { w: 1, h: 1 },
    cost: { geld: 500 },
    upkeep: { geld: 20 },
    sprite: 'futterstand',
    stats: { feedAssist: 1 },
  },
  {
    id: 'kiosk',
    itemId: 'kiosk',
    category: 'shop',
    size: { w: 2, h: 2 },
    cost: { geld: 1500 },
    upkeep: { geld: 50 },
    sprite: 'kiosk',
    stats: { incomePerVisitor: 4, satisfaction: 2 },
  },
  visitorBuilding('cafe', 'shop', { w: 3, h: 2 }, 3000, 90, {
    incomePerVisitor: 5,
    satisfaction: 2,
  }),
  visitorBuilding('eisstand', 'shop', { w: 1, h: 1 }, 800, 30, {
    incomePerVisitor: 2,
    satisfaction: 1,
  }),
  visitorBuilding('souvenirladen', 'shop', { w: 2, h: 2 }, 2500, 70, { incomePerVisitor: 6 }),
  visitorBuilding('spielplatz', 'attraction', { w: 3, h: 3 }, 2500, 60, {
    appeal: 5,
    satisfaction: 2,
  }),
  visitorBuilding('buehne', 'attraction', { w: 3, h: 2 }, 3500, 100, {
    appeal: 7,
    satisfaction: 1,
  }),
  visitorBuilding('streichelzoo', 'attraction', { w: 3, h: 3 }, 4000, 120, { appeal: 8 }),
  visitorBuilding('zoobahn', 'attraction', { w: 4, h: 2 }, 8000, 180, {
    appeal: 12,
    satisfaction: 3,
  }),
  visitorBuilding('bank', 'amenity', { w: 1, h: 1 }, 100, 0, { satisfaction: 1 }),
  visitorBuilding('toilette', 'amenity', { w: 1, h: 1 }, 600, 20, { satisfaction: 3 }),
  visitorBuilding('wegweiser', 'amenity', { w: 1, h: 1 }, 150, 0, { satisfaction: 1 }),
  // Happy visitors drop coins in: worth more the more satisfied they are.
  visitorBuilding('spendenbox', 'amenity', { w: 1, h: 1 }, 400, 0, { donation: 2 }),
  // Paths connect everything to the entrance (bottom middle); nicer ones please visitors.
  path('weg', 20, 0),
  path('pflasterweg', 40, 1),
  path('holzsteg', 60, 2),
];

/** Ground for enclosures and anywhere on the zoo's land, bought per cell. */
export const terrains: ThemePackInput['terrains'] = [
  { id: 'gras', itemId: 'gras', color: '#8fc36a', cost: { geld: 10 } },
  { id: 'erde', itemId: 'erde', color: '#9a7650', cost: { geld: 10 } },
  { id: 'sand', itemId: 'sand', color: '#e8d394', cost: { geld: 15 } },
  { id: 'stein', itemId: 'stein', color: '#a3a3a3', cost: { geld: 20 } },
  { id: 'wasser', itemId: 'wasser', color: '#4f9bd9', cost: { geld: 40 } },
  { id: 'schnee', itemId: 'schnee', color: '#f1f6fa', cost: { geld: 30 } },
];

/** Things to put into enclosures; natural ones may also stand anywhere on the land. */
export const furnishings: ThemePackInput['furnishings'] = [
  { id: 'baum', itemId: 'baum', cost: { geld: 300 }, sprite: 'f-baum', natural: true, appeal: 0.4 },
  {
    id: 'busch',
    itemId: 'busch',
    cost: { geld: 120 },
    sprite: 'f-busch',
    natural: true,
    appeal: 0.2,
  },
  {
    id: 'felsen',
    itemId: 'felsen',
    cost: { geld: 200 },
    sprite: 'f-felsen',
    natural: true,
    appeal: 0.2,
  },
  {
    id: 'teich',
    itemId: 'teich',
    cost: { geld: 600 },
    sprite: 'f-teich',
    natural: true,
    appeal: 0.6,
  },
  { id: 'hoehle', itemId: 'hoehle', cost: { geld: 800 }, sprite: 'f-hoehle' },
  { id: 'klettergeruest', itemId: 'klettergeruest', cost: { geld: 700 }, sprite: 'f-kletter' },
  { id: 'unterstand', itemId: 'unterstand', cost: { geld: 500 }, sprite: 'f-unterstand' },
  { id: 'spielzeug', itemId: 'spielzeug', cost: { geld: 150 }, sprite: 'f-spielzeug' },
];

type Needs = NonNullable<ThemePackInput['agents'][number]['needs']>;

const animal = (
  id: string,
  cost: number,
  feedPerDay: number,
  consumes: string[],
  appeal: number,
  life: readonly [adultAge: number, lifespan: number, breedChance: number],
  needs: Needs,
): ThemePackInput['agents'][number] => ({
  id,
  itemId: id,
  role: 'animal',
  cost: { geld: cost },
  upkeep: { futter: feedPerDay },
  housedIn: ['gehege'],
  consumes,
  sprite: id,
  stats: { appeal, adultAge: life[0], lifespan: life[1], breedChance: life[2] },
  needs,
});

/**
 * Each species' needs, read in German in the enclosure panel: cells of space
 * per animal, shares of ground, and furnishings. They make the habitat score.
 */
export const agents: ThemePackInput['agents'] = [
  animal('loewe', 4000, 3, ['fleisch'], 9, [8, 60, 0.12], {
    space: 6,
    ground: { sand: 0.4, gras: 0.3 },
    furnishings: { felsen: 1, baum: 1 },
    text: {
      de: 'Löwen brauchen viel Platz mit Sand und Gras. Sie liegen gern auf einem Felsen oder im Schatten unter einem Baum.',
      en: 'Lions need lots of space with sand and grass. They like lying on a rock or in the shade under a tree.',
    },
  }),
  animal('elefant', 6000, 8, ['heu', 'obst', 'gemuese'], 10, [15, 100, 0.05], {
    space: 10,
    ground: { erde: 0.4, wasser: 0.15 },
    furnishings: { baum: 2 },
    text: {
      de: 'Elefanten brauchen sehr viel Platz und Erde. Sie baden gern im Wasser und fressen die Blätter von den Bäumen.',
      en: 'Elephants need a great deal of space and soil. They like bathing in water and eat the leaves from the trees.',
    },
  }),
  animal('pinguin', 2500, 2, ['fisch'], 7, [5, 40, 0.2], {
    space: 3,
    ground: { wasser: 0.4, schnee: 0.3 },
    furnishings: { felsen: 1 },
    text: {
      de: 'Pinguine schwimmen den ganzen Tag. Sie brauchen viel Wasser, Schnee und einen Felsen zum Ausruhen.',
      en: 'Penguins swim all day long. They need lots of water, snow and a rock to rest on.',
    },
  }),
  animal('affe', 2000, 2, ['obst', 'banane', 'blatt'], 8, [6, 50, 0.15], {
    space: 4,
    ground: { gras: 0.5 },
    furnishings: { baum: 2, klettergeruest: 1 },
    text: {
      de: 'Affen klettern sehr gern. Sie brauchen Bäume, ein Klettergerüst und Gras.',
      en: 'Monkeys love climbing. They need trees, a climbing frame and grass.',
    },
  }),
  animal('giraffe', 5000, 5, ['blatt', 'heu'], 9, [10, 70, 0.08], {
    space: 8,
    ground: { gras: 0.5, erde: 0.2 },
    furnishings: { baum: 2 },
    text: {
      de: 'Giraffen sind sehr groß und brauchen viel Platz. Sie fressen die Blätter von hohen Bäumen.',
      en: 'Giraffes are very tall and need lots of space. They eat the leaves from tall trees.',
    },
  }),
  animal('zebra', 2500, 4, ['gras', 'heu'], 6, [6, 50, 0.15], {
    space: 6,
    ground: { gras: 0.6 },
    furnishings: { unterstand: 1 },
    text: {
      de: 'Zebras laufen gern über Gras. Wenn es regnet, stehen sie unter einem Unterstand.',
      en: 'Zebras like running over grass. When it rains, they stand under a shelter.',
    },
  }),
  // Unlocked by research in the academy.
  animal('papagei', 1500, 1, ['obst'], 6, [4, 45, 0.18], {
    space: 2,
    ground: { gras: 0.3 },
    furnishings: { baum: 2, busch: 1 },
    text: {
      de: 'Papageien sind bunt und laut. Sie sitzen gern in Bäumen und verstecken sich im Busch.',
      en: 'Parrots are colourful and loud. They like sitting in trees and hiding in the bush.',
    },
  }),
  animal('krokodil', 3500, 3, ['fleisch', 'fisch'], 8, [10, 80, 0.06], {
    space: 6,
    ground: { wasser: 0.5, sand: 0.3 },
    furnishings: { felsen: 1 },
    text: {
      de: 'Krokodile liegen still im Wasser oder in der Sonne auf dem Sand. Ein warmer Felsen ist ideal.',
      en: 'Crocodiles lie still in the water or in the sun on the sand. A warm rock is ideal.',
    },
  }),
  animal('tiger', 4500, 3, ['fleisch'], 10, [8, 55, 0.1], {
    space: 7,
    ground: { gras: 0.4, wasser: 0.1 },
    furnishings: { baum: 1, hoehle: 1 },
    text: {
      de: 'Tiger schwimmen gern, anders als viele Katzen. Sie brauchen Gras, etwas Wasser und eine Höhle für den Tag.',
      en: 'Tigers like swimming, unlike many cats. They need grass, some water and a cave for the day.',
    },
  }),
  animal('baer', 4000, 4, ['fisch', 'obst', 'fleisch'], 9, [9, 70, 0.08], {
    space: 7,
    ground: { erde: 0.4, wasser: 0.1 },
    furnishings: { hoehle: 1, baum: 1 },
    text: {
      de: 'Bären fressen fast alles. Im Winter schlafen sie in einer Höhle, im Sommer fangen sie Fische im Wasser.',
      en: 'Bears eat almost anything. In winter they sleep in a cave, in summer they catch fish in the water.',
    },
  }),
  animal('nashorn', 7000, 7, ['gras', 'heu'], 11, [14, 90, 0.05], {
    space: 10,
    ground: { erde: 0.4, wasser: 0.1 },
    furnishings: { unterstand: 1 },
    text: {
      de: 'Nashörner sind schwer und stark. Sie wälzen sich gern im Schlamm aus Erde und Wasser.',
      en: 'Rhinos are heavy and strong. They like rolling in mud made of soil and water.',
    },
  }),
  {
    id: 'besucher',
    itemId: 'besucher',
    role: 'visitor',
    cost: {},
    upkeep: {},
    housedIn: [],
    consumes: [],
    sprite: 'besucher',
    stats: { spendPerVisit: 25 },
  },
  {
    id: 'tierpfleger',
    itemId: 'tierpfleger',
    role: 'staff',
    cost: { geld: 500 },
    upkeep: { geld: 150 },
    housedIn: [],
    consumes: [],
    sprite: 'tierpfleger',
    stats: { carePerDay: 4 },
  },
];

/** Placeholder art: coloured shapes. */
export const assets: ThemePackInput['assets'] = {
  loewe: { kind: 'shape', shape: 'circle', color: '#d9a441', label: 'Lö' },
  elefant: { kind: 'shape', shape: 'circle', color: '#8c8c8c', label: 'El' },
  pinguin: { kind: 'shape', shape: 'circle', color: '#2b2b40', label: 'Pi' },
  affe: { kind: 'shape', shape: 'circle', color: '#8b5a2b', label: 'Af' },
  giraffe: { kind: 'shape', shape: 'circle', color: '#e8c35a', label: 'Gi' },
  zebra: { kind: 'shape', shape: 'circle', color: '#f2f2f2', label: 'Ze' },
  papagei: { kind: 'shape', shape: 'circle', color: '#2fbf4a', label: 'Pa' },
  krokodil: { kind: 'shape', shape: 'circle', color: '#4f6b2f', label: 'Kr' },
  tiger: { kind: 'shape', shape: 'circle', color: '#e8772e', label: 'Ti' },
  baer: { kind: 'shape', shape: 'circle', color: '#6b4226', label: 'Bä' },
  nashorn: { kind: 'shape', shape: 'circle', color: '#9aa0a6', label: 'Na' },
  besucher: { kind: 'shape', shape: 'triangle', color: '#4a90d9', label: 'B' },
  tierpfleger: { kind: 'shape', shape: 'triangle', color: '#3c8d40', label: 'TP' },
  gehege: { kind: 'shape', shape: 'square', color: '#d8c38a' },
  futterstand: { kind: 'shape', shape: 'hexagon', color: '#c0703a', label: 'F' },
  kiosk: { kind: 'shape', shape: 'square', color: '#d94a6a', label: 'K' },
  weg: { kind: 'shape', shape: 'square', color: '#c9b79c' },
  pflasterweg: { kind: 'shape', shape: 'square', color: '#a9a39a' },
  holzsteg: { kind: 'shape', shape: 'square', color: '#a0703c' },
  cafe: { kind: 'shape', shape: 'square', color: '#7b4f2c', label: 'Ca' },
  eisstand: { kind: 'shape', shape: 'square', color: '#f2a7c3', label: 'Ei' },
  souvenirladen: { kind: 'shape', shape: 'square', color: '#7a5bc4', label: 'So' },
  spielplatz: { kind: 'shape', shape: 'square', color: '#f0c419', label: 'Sp' },
  buehne: { kind: 'shape', shape: 'square', color: '#b22a4a', label: 'Bü' },
  streichelzoo: { kind: 'shape', shape: 'square', color: '#c9a36b', label: 'St' },
  zoobahn: { kind: 'shape', shape: 'square', color: '#2a6fb2', label: 'Zb' },
  bank: { kind: 'shape', shape: 'square', color: '#8b5a2b', label: 'B' },
  toilette: { kind: 'shape', shape: 'square', color: '#5fa8b8', label: 'WC' },
  wegweiser: { kind: 'shape', shape: 'diamond', color: '#d9b25a', label: 'W' },
  spendenbox: { kind: 'shape', shape: 'hexagon', color: '#e0b000', label: '€' },
  'f-baum': { kind: 'shape', shape: 'circle', color: '#2f7d32' },
  'f-busch': { kind: 'shape', shape: 'circle', color: '#5aa84a' },
  'f-felsen': { kind: 'shape', shape: 'diamond', color: '#7d7d7d' },
  'f-teich': { kind: 'shape', shape: 'circle', color: '#2f7fc9' },
  'f-hoehle': { kind: 'shape', shape: 'triangle', color: '#5b4a3a' },
  'f-kletter': { kind: 'shape', shape: 'hexagon', color: '#b5651d' },
  'f-unterstand': { kind: 'shape', shape: 'triangle', color: '#a0522d' },
  'f-spielzeug': { kind: 'shape', shape: 'star', color: '#e94e77' },
  'res-geld': { kind: 'shape', shape: 'circle', color: '#e0b000', label: '€' },
  'res-futter': { kind: 'shape', shape: 'diamond', color: '#9b7b3a', label: 'F' },
  'res-zufriedenheit': { kind: 'shape', shape: 'star', color: '#f06aa0' },
  'res-wissen': { kind: 'shape', shape: 'diamond', color: '#5b6ee1', label: 'W' },
};

/** Looks for enclosures (fence) and shops (roof), researched in the academy. */
export const skins: ThemePackInput['skins'] = [
  { id: 'hecke', itemId: 'hecke', appliesTo: ['gehege'], color: '#3f7f3a', cost: { geld: 300 } },
  {
    id: 'steinmauer',
    itemId: 'steinmauer',
    appliesTo: ['gehege'],
    color: '#8d8a84',
    accent: '#6d6a64',
    cost: { geld: 600 },
  },
  {
    id: 'bambuszaun',
    itemId: 'bambuszaun',
    appliesTo: ['gehege'],
    color: '#c9b458',
    accent: '#8a7a2c',
    cost: { geld: 450 },
  },
  {
    id: 'strohdach',
    itemId: 'strohdach',
    appliesTo: ['kiosk', 'cafe', 'eisstand', 'souvenirladen'],
    color: '#d6b25e',
    cost: { geld: 250 },
  },
  {
    id: 'ziegeldach',
    itemId: 'ziegeldach',
    appliesTo: ['kiosk', 'cafe', 'eisstand', 'souvenirladen'],
    color: '#b5482f',
    cost: { geld: 400 },
  },
];

export const balancing: ThemePackInput['balancing'] = {
  // A calmer day: 2.5 minutes at 1×, and one event or visitor at a time.
  'day.lengthMs': 150000,
  'event.maxOpen': 1,
  // A big map you pan and zoom; land is bought in 8×8 parcels next to your own.
  // You start with 2×3 parcels at the entrance; each best star allows 2 purchases.
  'map.width': 64,
  'map.height': 48,
  'land.parcel': 8,
  'land.startCols': 2,
  'land.startRows': 3,
  'land.price': 3000,
  'land.priceGrowth': 0.3,
  'land.perStar': 2,
  // Stars need several species, good homes and things for visitors: about 3
  // species for two stars, a full and varied zoo for five. Species need words.
  'rating.star2': 55,
  'rating.star3': 85,
  'rating.star4': 115,
  'rating.star5': 145,
  // More appeal keeps bringing visitors (up to 12× the base), so new animals pay.
  'visitors.cap': 12,
  // Variety draws visitors: each further animal of a species counts 70 % of the one before.
  'appeal.sameSpecies': 0.7,
  'ticket.price': 10,
  'visitors.basePerDay': 20,
  'minigame.qualityBonus': 0.2,
  'event.chancePerDay': 1.5,
  'agent.hungerPerDay': 30,
  'resource.lowThreshold.futter': 40,
  'resource.lowThreshold.geld': 1500,
  'resource.price.futter': 6,
};
