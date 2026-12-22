import type { LanguageEnv } from '../language/exercise.js';
import type { WordItem } from '../language/items.js';
import { articleFor } from '../language/profile.js';
import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import { WORD_CHOICE, type WordChoiceExercise } from '../exercises/word-choice.js';
import type { StudyCard } from './study.js';

/**
 * The theme's own words as cards: shown and graded like custom cards, but
 * their answers go to the learner model (they count for the zoo too).
 */

export const APP_PREFIX = 'app:';

export const isAppCard = (cardId: string): boolean => cardId.startsWith(APP_PREFIX);

export const appItemId = (cardId: string): string => cardId.slice(APP_PREFIX.length);

function meaningOf(item: WordItem, env: LanguageEnv): string {
  return (item.translations[env.baseLang] ?? []).join('/') || item.id;
}

export function appStudyCard(item: WordItem, env: LanguageEnv): StudyCard {
  const article = articleFor(item, env.target);
  const meaning = meaningOf(item, env);
  return {
    card: {
      id: `${APP_PREFIX}${item.id}`,
      deckId: 'app',
      target: item.lemma,
      base: meaning,
      createdAt: 0,
      updatedAt: 0,
    },
    target: { display: item.lemma, answers: [item.lemma], notes: [] },
    base: { raw: meaning, meaning, articles: article ? [article] : [] },
    cls: item.tags.pos === 'noun' ? 'noun' : item.tags.pos === 'verb' ? 'verb' : 'other',
  };
}

/**
 * A choice question about a theme word in a set direction: `fromTarget`
 * shows the word and offers meanings, `toTarget` the reverse. Wrong options
 * share the part of speech and never mean the same.
 */
export function appChoiceExercise(
  item: WordItem,
  direction: 'toTarget' | 'fromTarget',
  env: LanguageEnv,
  rng: Rng,
  newId: IdGenerator,
  count = 4,
): WordChoiceExercise {
  const citation = (w: WordItem) => env.target.citationForm(w);
  const meaning = (w: WordItem) => w.translations[env.baseLang]?.[0] ?? w.id;
  const label = (w: WordItem) => (direction === 'fromTarget' ? meaning(w) : citation(w));
  const taken = new Set([label(item).toLowerCase(), meaning(item).toLowerCase()]);
  const candidates = rng.shuffle(
    env.items.words().filter((w) => w.id !== item.id && w.translations[env.baseLang] !== undefined),
  );
  candidates.sort(
    (a, b) => Number(b.tags.pos === item.tags.pos) - Number(a.tags.pos === item.tags.pos),
  );
  const others: WordItem[] = [];
  for (const w of candidates) {
    const keyLabel = label(w).toLowerCase();
    const keyMeaning = meaning(w).toLowerCase();
    if (taken.has(keyLabel) || taken.has(keyMeaning)) continue;
    taken.add(keyLabel);
    taken.add(keyMeaning);
    others.push(w);
    if (others.length >= count - 1) break;
  }
  const options = rng.shuffle([item, ...others]).map((w) => ({ itemId: w.id, text: label(w) }));
  return {
    id: newId(),
    typeId: WORD_CHOICE,
    itemIds: [item.id],
    prompt: {
      word: direction === 'fromTarget' ? citation(item) : meaning(item),
      direction: direction === 'fromTarget' ? 'target' : 'base',
      options,
    },
    solution: { itemId: item.id, answer: label(item) },
    hints: [],
    difficulty: 0.5,
  };
}
