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

export const structures: ThemePackInput['structures'] = [
  {
    id: 'gehege',
    itemId: 'gehege',
    category: 'habitat',
    size: { w: 4, h: 4 },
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
  {
    id: 'weg',
    itemId: 'weg',
    category: 'path',
    size: { w: 1, h: 1 },
    cost: { geld: 20 },
    upkeep: {},
    sprite: 'weg',
    stats: {},
  },
];

const animal = (
  id: string,
  cost: number,
  feedPerDay: number,
  consumes: string[],
  appeal: number,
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
});

export const agents: ThemePackInput['agents'] = [
  animal('loewe', 4000, 3, ['fleisch'], 9),
  animal('elefant', 6000, 8, ['heu', 'obst', 'gemuese'], 10),
  animal('pinguin', 2500, 2, ['fisch'], 7),
  animal('affe', 2000, 2, ['obst', 'banane', 'blatt'], 8),
  animal('giraffe', 5000, 5, ['blatt', 'heu'], 9),
  animal('zebra', 2500, 4, ['gras', 'heu'], 6),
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
  'res-geld': { kind: 'shape', shape: 'circle', color: '#e0b000', label: '€' },
  'res-futter': { kind: 'shape', shape: 'diamond', color: '#9b7b3a', label: 'F' },
  'res-zufriedenheit': { kind: 'shape', shape: 'star', color: '#f06aa0' },
};

export const balancing: ThemePackInput['balancing'] = {
  // A calmer day: 2.5 minutes at 1×, and one event or visitor at a time.
  'day.lengthMs': 150000,
  'event.maxOpen': 1,
  'ticket.price': 15,
  'visitors.basePerDay': 40,
  'minigame.qualityBonus': 0.2,
  'event.chancePerDay': 1.5,
  'agent.hungerPerDay': 30,
  'resource.lowThreshold.futter': 40,
  'resource.lowThreshold.geld': 1500,
  'resource.price.futter': 2,
};
