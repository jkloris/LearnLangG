import type { ThemePackInput } from '@sprachzoo/core';

export const resources: ThemePackInput['resources'] = [
  { id: 'geld', itemId: 'geld', role: 'money', initial: 20000, sprite: 'res-geld' },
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
    // Drawn to any size from 3×3 to 8×8; cost and capacity are for 4×4.
    id: 'gehege',
    itemId: 'gehege',
    category: 'habitat',
    size: { w: 4, h: 4 },
    resizable: { min: { w: 3, h: 3 }, max: { w: 8, h: 8 } },
    ground: 'gras',
    cost: { geld: 2000 },
    upkeep: { geld: 20 },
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
    upkeep: { geld: 5 },
    sprite: 'futterstand',
    stats: { feedAssist: 1 },
  },
  {
    id: 'kiosk',
    itemId: 'kiosk',
    category: 'shop',
    size: { w: 2, h: 2 },
    cost: { geld: 1500 },
    upkeep: { geld: 15 },
    sprite: 'kiosk',
    stats: { incomePerVisitor: 4, satisfaction: 2 },
  },
  visitorBuilding('cafe', 'shop', { w: 3, h: 2 }, 3000, 30, {
    incomePerVisitor: 5,
    satisfaction: 2,
  }),
  visitorBuilding('eisstand', 'shop', { w: 1, h: 1 }, 800, 8, {
    incomePerVisitor: 2,
    satisfaction: 1,
  }),
  visitorBuilding('souvenirladen', 'shop', { w: 2, h: 2 }, 2500, 20, { incomePerVisitor: 6 }),
  visitorBuilding('spielplatz', 'attraction', { w: 3, h: 3 }, 2500, 15, {
    appeal: 5,
    satisfaction: 2,
  }),
  visitorBuilding('buehne', 'attraction', { w: 3, h: 2 }, 3500, 30, {
    appeal: 7,
    satisfaction: 1,
  }),
  visitorBuilding('streichelzoo', 'attraction', { w: 3, h: 3 }, 4000, 40, { appeal: 8 }),
  visitorBuilding('zoobahn', 'attraction', { w: 4, h: 2 }, 8000, 60, {
    appeal: 12,
    satisfaction: 3,
  }),
  visitorBuilding('bank', 'amenity', { w: 1, h: 1 }, 100, 0, { satisfaction: 1 }),
  visitorBuilding('toilette', 'amenity', { w: 1, h: 1 }, 600, 5, { satisfaction: 3 }),
  visitorBuilding('wegweiser', 'amenity', { w: 1, h: 1 }, 150, 0, { satisfaction: 1 }),
  // Paths connect everything to the entrance (bottom middle); nicer ones please visitors.
  path('weg', 20, 0),
  path('pflasterweg', 40, 1),
  path('holzsteg', 60, 2),
];

/** Ground inside enclosures, bought per cell. */
export const terrains: ThemePackInput['terrains'] = [
  { id: 'gras', itemId: 'gras', color: '#8fc36a', cost: { geld: 10 } },
  { id: 'erde', itemId: 'erde', color: '#9a7650', cost: { geld: 10 } },
  { id: 'sand', itemId: 'sand', color: '#e8d394', cost: { geld: 15 } },
  { id: 'stein', itemId: 'stein', color: '#a3a3a3', cost: { geld: 20 } },
  { id: 'wasser', itemId: 'wasser', color: '#4f9bd9', cost: { geld: 40 } },
  { id: 'schnee', itemId: 'schnee', color: '#f1f6fa', cost: { geld: 30 } },
];

/** Things to put into enclosures. */
export const furnishings: ThemePackInput['furnishings'] = [
  { id: 'baum', itemId: 'baum', cost: { geld: 300 }, sprite: 'f-baum' },
  { id: 'busch', itemId: 'busch', cost: { geld: 120 }, sprite: 'f-busch' },
  { id: 'felsen', itemId: 'felsen', cost: { geld: 200 }, sprite: 'f-felsen' },
  { id: 'teich', itemId: 'teich', cost: { geld: 600 }, sprite: 'f-teich' },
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
  stats: { appeal },
  needs,
});

/**
 * Each species' needs, read in German in the enclosure panel: cells of space
 * per animal, shares of ground, and furnishings. They make the habitat score.
 */
export const agents: ThemePackInput['agents'] = [
  animal('loewe', 4000, 3, ['fleisch'], 9, {
    space: 6,
    ground: { sand: 0.4, gras: 0.3 },
    furnishings: { felsen: 1, baum: 1 },
    text: {
      de: 'Löwen brauchen viel Platz mit Sand und Gras. Sie liegen gern auf einem Felsen oder im Schatten unter einem Baum.',
      en: 'Lions need lots of space with sand and grass. They like lying on a rock or in the shade under a tree.',
    },
  }),
  animal('elefant', 6000, 8, ['heu', 'obst', 'gemuese'], 10, {
    space: 10,
    ground: { erde: 0.4, wasser: 0.15 },
    furnishings: { baum: 2 },
    text: {
      de: 'Elefanten brauchen sehr viel Platz und Erde. Sie baden gern im Wasser und fressen die Blätter von den Bäumen.',
      en: 'Elephants need a great deal of space and soil. They like bathing in water and eat the leaves from the trees.',
    },
  }),
  animal('pinguin', 2500, 2, ['fisch'], 7, {
    space: 3,
    ground: { wasser: 0.4, schnee: 0.3 },
    furnishings: { felsen: 1 },
    text: {
      de: 'Pinguine schwimmen den ganzen Tag. Sie brauchen viel Wasser, Schnee und einen Felsen zum Ausruhen.',
      en: 'Penguins swim all day long. They need lots of water, snow and a rock to rest on.',
    },
  }),
  animal('affe', 2000, 2, ['obst', 'banane', 'blatt'], 8, {
    space: 4,
    ground: { gras: 0.5 },
    furnishings: { baum: 2, klettergeruest: 1 },
    text: {
      de: 'Affen klettern sehr gern. Sie brauchen Bäume, ein Klettergerüst und Gras.',
      en: 'Monkeys love climbing. They need trees, a climbing frame and grass.',
    },
  }),
  animal('giraffe', 5000, 5, ['blatt', 'heu'], 9, {
    space: 8,
    ground: { gras: 0.5, erde: 0.2 },
    furnishings: { baum: 2 },
    text: {
      de: 'Giraffen sind sehr groß und brauchen viel Platz. Sie fressen die Blätter von hohen Bäumen.',
      en: 'Giraffes are very tall and need lots of space. They eat the leaves from tall trees.',
    },
  }),
  animal('zebra', 2500, 4, ['gras', 'heu'], 6, {
    space: 6,
    ground: { gras: 0.6 },
    furnishings: { unterstand: 1 },
    text: {
      de: 'Zebras laufen gern über Gras. Wenn es regnet, stehen sie unter einem Unterstand.',
      en: 'Zebras like running over grass. When it rains, they stand under a shelter.',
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
    upkeep: { geld: 60 },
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
};

export const balancing: ThemePackInput['balancing'] = {
  // A calmer day: 2.5 minutes at 1×, and one event or visitor at a time.
  'day.lengthMs': 150000,
  'event.maxOpen': 1,
  // Land opens with the zoo rating: 18 columns at one star, 3 more per star.
  'land.baseWidth': 18,
  'land.perStar': 3,
  'ticket.price': 15,
  'visitors.basePerDay': 40,
  'minigame.qualityBonus': 0.2,
  'event.chancePerDay': 1.5,
  'agent.hungerPerDay': 30,
  'resource.lowThreshold.futter': 40,
  'resource.lowThreshold.geld': 1500,
  'resource.price.futter': 2,
};
