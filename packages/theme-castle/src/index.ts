import {
  CastleContent,
  loadTheme,
  type CastlePackInput,
  type LoadedTheme,
  type ThemePackInput,
} from '@sprachzoo/core';
import { germanProfile } from '@sprachzoo/lang-de';
import { castlePack } from './content/castle.js';
import { drills } from './content/drills.js';
import { items, vocabSets } from './content/vocabulary.js';

export { castlePack } from './content/castle.js';

/** The castle's language content (German for English speakers): words and drills. */
export const castleThemePack: ThemePackInput = {
  id: 'castle',
  version: '0.1.0',
  name: { de: 'Sprachburg', en: 'Language Castle' },
  languages: { target: 'de', base: 'en' },
  items,
  vocabSets,
  resources: [],
  structures: [],
  agents: [],
  eventTemplates: [],
  unlockRules: [],
  drills,
  assets: {},
  balancing: {},
};

export interface LoadedCastle {
  readonly theme: LoadedTheme;
  readonly content: CastleContent;
}

/** Validates both packs: the words and drills, and the castle's world against them. */
export function loadCastleTheme(
  pack: ThemePackInput = castleThemePack,
  castle: CastlePackInput = castlePack,
): LoadedCastle {
  const theme = loadTheme(pack, germanProfile);
  if (!theme.ok) throw new Error(`castle theme: ${theme.issues.join('\n')}`);
  const content = CastleContent.load(castle, theme.theme);
  if (!content.ok) throw new Error(`castle pack: ${content.issues.join('\n')}`);
  return { theme: theme.theme, content: content.content };
}
