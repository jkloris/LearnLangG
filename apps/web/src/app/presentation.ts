import {
  ARTICLE_PICKER,
  TRANSLATE_WORD,
  type ArticlePickerExercise,
  type DomainEvent,
  type ErrorCode,
  type Exercise,
  type GradeResult,
  type ItemId,
  type LanguageOutcome,
  type LoadedTheme,
  type TranslateWordExercise,
} from '@sprachzoo/core';

/**
 * Turns core data into UI text. The UI chrome is in the base language
 * (English); target-language words come from the theme pack.
 */

export type Tone = 'info' | 'good' | 'bad';

export interface FeedEntry {
  readonly id: number;
  readonly day: number;
  readonly text: string;
  readonly tone: Tone;
}

export const ERROR_LABELS: Readonly<Record<ErrorCode, string>> = {
  WRONG_ARTICLE: 'wrong article',
  MISSING_ARTICLE: 'article missing',
  WRONG_CASE_ENDING: 'wrong case ending',
  WRONG_PLURAL: 'plural instead of singular (or the other way round)',
  WORD_ORDER: 'word order',
  UNKNOWN_WORD: 'not the word we were looking for',
  SPELLING_MINOR: 'small spelling slip',
  CAPITALISATION: 'capitalisation',
  WRONG_CONJUGATION: 'wrong verb form',
  COMPREHENSION: 'misread the text',
};

export const isTranslateWord = (e: Exercise): e is TranslateWordExercise =>
  e.typeId === TRANSLATE_WORD;
export const isArticlePicker = (e: Exercise): e is ArticlePickerExercise =>
  e.typeId === ARTICLE_PICKER;

/** Target-language name, e.g. "der Löwe". */
export function targetName(theme: LoadedTheme, itemId: ItemId): string {
  return theme.displayName({ itemId });
}

/** Base-language name, e.g. "the lion". */
export function baseName(theme: LoadedTheme, itemId: ItemId): string {
  return theme.displayName({ itemId }, theme.baseLang);
}

function entityItem(
  theme: LoadedTheme,
  kind: 'structure' | 'agent',
  id: string,
): ItemId | undefined {
  return (kind === 'structure' ? theme.structure(id) : theme.agent(id))?.itemId;
}

export function entityName(theme: LoadedTheme, kind: 'structure' | 'agent', id: string): string {
  const item = entityItem(theme, kind, id);
  return item === undefined ? id : targetName(theme, item);
}

const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

/** A feed line for a domain event, or null for events the feed doesn't show. */
export function describeEvent(
  e: DomainEvent,
  theme: LoadedTheme,
): { text: string; tone: Tone } | null {
  switch (e.type) {
    case 'built':
      return {
        text: `Built ${entityName(theme, 'structure', e.defId)}${e.quality > 1 ? ` (quality ×${e.quality})` : ''}`,
        tone: 'good',
      };
    case 'demolished':
      return { text: `Demolished ${entityName(theme, 'structure', e.defId)}`, tone: 'info' };
    case 'agentAdded':
      return { text: `Welcome, ${entityName(theme, 'agent', e.defId)}!`, tone: 'good' };
    case 'bought':
      return { text: `Bought ${e.amount} × ${resourceName(theme, e.resource)}`, tone: 'info' };
    case 'fed':
      return e.automatic
        ? { text: `Keeper fed ${e.agents} animal(s)`, tone: 'info' }
        : { text: `Fed ${e.agents} animal(s)`, tone: 'good' };
    case 'eventRaised':
      return { text: 'Something is happening in the zoo — see Events', tone: 'info' };
    case 'eventResolved':
      return e.appropriate
        ? { text: 'Good call!', tone: 'good' }
        : { text: 'That reaction didn’t fit (−satisfaction)', tone: 'bad' };
    case 'eventExpired':
      return { text: 'An event went unanswered', tone: 'bad' };
    case 'dayEnded':
      return {
        text: `Day ${e.day}: ${e.visitors} visitors, ${signed(e.income)} income, ${signed(-e.expenses)} upkeep`,
        tone: e.income >= e.expenses ? 'good' : 'bad',
      };
    case 'unlocked':
      return { text: `Unlocked: ${entityName(theme, e.kind, e.id)}!`, tone: 'good' };
    case 'buff':
      return { text: `Visitor appeal bonus now +${Math.round(e.value * 100)}%`, tone: 'good' };
    case 'commandDelayed':
      return { text: 'Understood — with a small error, so it takes a bit longer', tone: 'info' };
    case 'commandMisunderstood':
      return { text: 'Your staff misunderstood the command (it cost money)', tone: 'bad' };
    case 'commandFailed':
      return { text: `A delayed command could not be carried out (${e.error})`, tone: 'bad' };
  }
}

export function resourceName(theme: LoadedTheme, id: string): string {
  const def = theme.resource(id);
  return def ? targetName(theme, def.itemId) : id;
}

export function formatCost(theme: LoadedTheme, cost: Readonly<Record<string, number>>): string {
  const parts = Object.entries(cost).map(([id, n]) => `${n} ${resourceName(theme, id)}`);
  return parts.length > 0 ? parts.join(', ') : 'free';
}

/** "Day 3, 14:00" for a tick count. */
export function clockLabel(tick: number, dayTicks: number): string {
  const day = Math.floor(tick / dayTicks) + 1;
  const hour = Math.floor(((tick % dayTicks) / dayTicks) * 24);
  return `Day ${day}, ${String(hour).padStart(2, '0')}:00`;
}

export function percent(x: number): string {
  return `${Math.round(x * 100)}%`;
}

export function languageOutcomeOf(grade: GradeResult): LanguageOutcome {
  return { score: grade.score, severity: grade.severity };
}

/** "grammar.n-declension" → "n-declension (grammar)". */
export function conceptLabel(concept: string): string {
  const dot = concept.indexOf('.');
  return dot < 0 ? concept : `${concept.slice(dot + 1)} (${concept.slice(0, dot)})`;
}
