import { loadTheme, type LoadedTheme, type ThemePackInput } from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';
import { commands } from './content/commands.js';
import { directions, goals, reports } from './content/daily.js';
import { descriptors } from './content/descriptors.js';
import { drills } from './content/drills.js';
import { assets, groundSprites, skinSprites } from './content/assets.js';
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
import { eventTemplates } from './content/events.js';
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
  items,
  vocabSets,
  resources,
  structures,
  agents,
  descriptors,
  eventTemplates,
  unlockRules,
  commands,
  drills,
  terrains: terrains?.map((t) => withSprite(t, groundSprites[t.id])),
  furnishings,
  placements,
  reports,
  goals,
  directions,
  research,
  skins: skins?.map((s) => (skinSprites[s.id] ? { ...s, sprites: skinSprites[s.id] } : s)),
  achievements,
  announcements,
  assets,
  balancing,
};

/** Validates and loads the zoo pack. Throws with every issue listed if the content is broken. */
export function loadZooTheme(): LoadedTheme {
  const result = loadTheme(zooPack, germanProfile);
  if (!result.ok) {
    throw new Error(`zoo theme pack is invalid:\n- ${result.issues.join('\n- ')}`);
  }
  return result.theme;
}
