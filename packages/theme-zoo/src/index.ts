import {
  loadTheme,
  type ActivityPackInput,
  type BreedingPackInput,
  type CardGamePackInput,
  type LoadedTheme,
  type ThemePackInput,
} from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';
import { commands } from './content/commands.js';
import { directions, goals, reports } from './content/daily.js';
import { descriptors } from './content/descriptors.js';
import { drills } from './content/drills.js';
import {
  areaAgents,
  areaAssets,
  areaFurnishings,
  areaItems,
  areaResearch,
  areaStructures,
  areaUnlockRules,
  areaVocabSets,
} from './content/areas.js';
import { assets, groundSprites, image, skinSprites } from './content/assets.js';
import {
  agents,
  balancing,
  furnishings,
  resources,
  skins,
  structures,
  terrains,
} from './content/entities.js';
import { achievements, announcements, research } from './content/progress.js';
import { placements } from './content/placements.js';
import { eisItems, eisLabor } from './content/eis-labor.js';
import { farbschlaege, zuchtItems, zuchtkaefig } from './content/farbschlaege.js';
import { eventTemplates } from './content/events.js';
import { kartenspiel } from './content/kartenspiel.js';
import { unlockRules } from './content/unlocks.js';
import { items, vocabSets } from './content/vocabulary.js';

function withSprite<T extends object>(def: T, sprite: string | undefined): T {
  return sprite === undefined ? def : { ...def, sprite };
}

/** Raw zoo pack data (German for English speakers). Validate with `loadZooTheme`. */
export const zooPack: ThemePackInput = {
  id: 'zoo',
  version: '0.7.0',
  name: { de: 'Sprachzoo', en: 'Language Zoo' },
  languages: { target: 'de', base: 'en' },
  items: [...items, ...areaItems, ...eisItems, ...zuchtItems],
  vocabSets: [
    ...vocabSets,
    ...areaVocabSets,
    {
      id: 'zucht',
      name: { de: 'Zucht und Farben', en: 'Breeding and colours' },
      itemIds: zuchtItems.map((i) => i.id),
    },
  ],
  resources,
  structures: [...structures, ...areaStructures],
  agents: [...agents, ...areaAgents],
  descriptors,
  eventTemplates,
  unlockRules: [...unlockRules, ...areaUnlockRules],
  commands,
  drills,
  terrains: terrains?.map((t) => withSprite(t, groundSprites[t.id])),
  furnishings: [...(furnishings ?? []), ...areaFurnishings, zuchtkaefig],
  placements,
  reports,
  goals,
  directions,
  research: [...(research ?? []), ...areaResearch],
  skins: skins?.map((s) => (skinSprites[s.id] ? { ...s, sprites: skinSprites[s.id] } : s)),
  achievements,
  announcements,
  assets: { ...assets, ...areaAssets, 'f-zuchtkaefig': image('f-zuchtkaefig', '#96969f') },
  balancing,
};

/** Counter activities hosted by zoo structures (raw; the game validates them). */
export const zooActivities: readonly ActivityPackInput[] = [eisLabor];

/** Species bred for colour varieties (raw; the game validates them). */
export const zooBreeding: readonly BreedingPackInput[] = [farbschlaege];

/** The café card game: deck, sleeves, stickers and prizes (raw; the game validates it). */
export const zooCardGame: CardGamePackInput = kartenspiel;

export {
  sleeveName,
  sleeveRarityName,
  sleeveSvg,
  stickerSvg,
  type DrawOptions,
} from './collectables.js';

/** Validates and loads the zoo pack. Throws with every issue listed if the content is broken. */
export function loadZooTheme(): LoadedTheme {
  const result = loadTheme(zooPack, germanProfile);
  if (!result.ok) {
    throw new Error(`zoo theme pack is invalid:\n- ${result.issues.join('\n- ')}`);
  }
  return result.theme;
}
