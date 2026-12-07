import {
  ARTICLE_PICKER,
  GAP_FILL,
  SENTENCE_BUILDER,
  TRANSLATE_WORD,
  WORD_CHOICE,
  type GapFillExercise,
  type SentenceBuilderExercise,
  type WordChoiceExercise,
  type ArticlePickerExercise,
  type CareKind,
  type CommandAction,
  type DomainEvent,
  type ErrorCode,
  type Exercise,
  type GameState,
  type RoutineKind,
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
export const isGapFill = (e: Exercise): e is GapFillExercise => e.typeId === GAP_FILL;
export const isWordChoice = (e: Exercise): e is WordChoiceExercise => e.typeId === WORD_CHOICE;
export const isSentenceBuilder = (e: Exercise): e is SentenceBuilderExercise =>
  e.typeId === SENTENCE_BUILDER;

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

/** "★★★☆☆" for 3 of 5 stars. */
/** A small icon per kind of order, so the list can be scanned quickly. */
export const COMMAND_ICONS: Readonly<Record<CommandAction, string>> = {
  feed: '🍖',
  water: '💧',
  clean: '🧹',
  vet: '🩺',
  enrich: '🧸',
  calm: '😴',
  feedRoutine: '🔁',
  waterRoutine: '🔁',
  cleanRoutine: '🔁',
  build: '🏗️',
  addAgent: '🐾',
  hire: '👷',
  buy: '🛒',
};

/** The icon for a command template (by its id). */
export function commandIcon(theme: LoadedTheme, templateId: string): string {
  const action = theme.pack.commands.find((c) => c.id === templateId)?.action;
  return action ? COMMAND_ICONS[action] : '•';
}

export const stars = (n: number): string => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));

const signed = (n: number): string => (n >= 0 ? `+${n}` : `${n}`);

const CARE_DONE: Readonly<Record<CareKind, string>> = {
  water: 'Fresh water given',
  clean: 'Enclosure cleaned',
  vet: 'The vet came',
  enrich: 'New toys given',
  calm: 'Animals left in peace',
};

export const ROUTINE_DONE: Readonly<Record<RoutineKind, string>> = {
  feed: 'Feeding',
  water: 'Fresh water',
  clean: 'Cleaning',
};

const ROUTINE_SKIPPED: Readonly<Record<string, string>> = {
  noStaff: 'no keeper time left — hire keepers',
  cannotAfford: 'not enough food or money',
};

/** A home by what lives there ("der Löwe"), else by what it is. */
export function homeName(theme: LoadedTheme, uid: string, state: GameState | undefined): string {
  const resident = state?.agents.find((a) => a.homeUid === uid);
  if (resident) return entityName(theme, 'agent', resident.defId);
  const s = state?.structures.find((x) => x.uid === uid);
  return s ? entityName(theme, 'structure', s.defId) : uid;
}

/** A feed line for a domain event, or null for events the feed doesn't show. */
export function describeEvent(
  e: DomainEvent,
  theme: LoadedTheme,
  state?: GameState,
): { text: string; tone: Tone } | null {
  switch (e.type) {
    case 'built':
      // Path tiles are reported per stretch (see ZooActions.buildPath).
      if (theme.structure(e.defId)?.category === 'path') return null;
      return {
        text: `Built ${entityName(theme, 'structure', e.defId)}${e.quality > 1 ? ` (quality ×${e.quality})` : ''}`,
        tone: 'good',
      };
    case 'painted':
      return null;
    case 'moved': {
      const s = state?.structures.find((x) => x.uid === e.uid);
      const def = s ? theme.structure(s.defId) : undefined;
      const name = def ? targetName(theme, def.itemId) : 'It';
      return { text: `${name}: ${e.resized ? 'new size' : 'moved'}`, tone: 'info' };
    }
    case 'furnished': {
      const f = theme.furnishing(e.item);
      return {
        text: `New in the enclosure: ${f ? targetName(theme, f.itemId) : e.item}`,
        tone: 'good',
      };
    }
    case 'demolished':
      return { text: `Demolished ${entityName(theme, 'structure', e.defId)}`, tone: 'info' };
    case 'agentAdded':
      return { text: `Welcome, ${entityName(theme, 'agent', e.defId)}!`, tone: 'good' };
    case 'bought':
      return { text: `Bought ${e.amount} × ${resourceName(theme, e.resource)}`, tone: 'info' };
    case 'fed':
      return { text: `Fed ${e.agents} animal(s)`, tone: 'good' };
    case 'cared':
      return { text: `${CARE_DONE[e.kind]} (${e.agents} animal(s))`, tone: 'good' };
    case 'eventRaised':
      return { text: 'Something is happening in the zoo — see Events', tone: 'info' };
    case 'eventResolved':
      if (!e.understood)
        return { text: 'Nobody understood your reply — nothing happened', tone: 'bad' };
      return e.appropriate
        ? { text: 'Good call!', tone: 'good' }
        : { text: 'That reaction didn’t fit (−satisfaction)', tone: 'bad' };
    case 'routineSet':
      return {
        text: `New routine: ${ROUTINE_DONE[e.kind].toLowerCase()} every morning (${homeName(theme, e.homeUid, state)})`,
        tone: 'good',
      };
    case 'routineDropped':
      return { text: `Routine stopped (${homeName(theme, e.homeUid, state)})`, tone: 'info' };
    case 'routinesDone':
      if (e.skipped.length === 0)
        return { text: `Morning routines: ${e.done} job(s) done`, tone: 'good' };
      return {
        text: `Morning routines: ${e.done} done, ${e.skipped.length} skipped (${[
          ...new Set(e.skipped.map((x) => ROUTINE_SKIPPED[x.error] ?? x.error)),
        ].join(', ')})`,
        tone: 'bad',
      };
    case 'orderUnderstood':
    case 'goalSet':
    case 'questionAnswered':
      return null;
    case 'goalCompleted':
      return {
        text: `The director is pleased: goal reached (${formatCost(theme, e.reward)})`,
        tone: 'good',
      };
    case 'goalMissed':
      return { text: 'Yesterday’s goal from the director was missed', tone: 'bad' };
    case 'questionRaised':
      return { text: 'A visitor is asking the way — see Events', tone: 'info' };
    case 'questionExpired':
      return { text: 'A visitor got lost and left unhappy', tone: 'bad' };
    case 'eventExpired':
      return { text: 'An event went unanswered', tone: 'bad' };
    case 'dayEnded':
      return {
        text: `Day ${e.day}: ${e.visitors} visitors, ${signed(e.income)} income, ${signed(-e.expenses)} upkeep`,
        tone: e.income >= e.expenses ? 'good' : 'bad',
      };
    case 'rated':
      return e.best
        ? {
            text: `Your zoo now has ${stars(e.stars)} — a new best! More land and buildings open up.`,
            tone: 'good',
          }
        : { text: `Zoo rating: ${stars(e.stars)}`, tone: e.stars >= 3 ? 'info' : 'bad' };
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

const CONCEPT_NAMES: Readonly<Record<string, string>> = {
  vocabulary: 'Vocabulary',
  'grammar.gender': 'Noun gender (der/die/das)',
  'grammar.case': 'Cases (den / dem / des)',
  'grammar.articles': 'Articles (der / ein)',
  'grammar.n-declension': 'Weak nouns (den Löwen)',
  'grammar.adjective-endings': 'Adjective endings',
  'grammar.conjugation': 'Verb forms',
  'grammar.separable-verbs': 'Separable verbs (räumt … auf)',
  'grammar.prepositions': 'Prepositions (im / ins, mit + dative)',
  'syntax.word-order': 'Word order',
  'syntax.verb-second': 'Verb in second place',
  'syntax.subordinate-clauses': 'Verb at the end (weil, dass, wenn)',
  'syntax.modal-verbs': 'Modal verbs (müssen … füttern)',
  'syntax.questions': 'Questions',
  'syntax.negation': 'Negation',
  'morphology.plural': 'Plurals',
  'orthography.noun-capitalisation': 'Capital letters for nouns',
  'orthography.umlaut': 'Umlauts (ä ö ü)',
  'orthography.spelling': 'Spelling',
};

/** A readable name for a concept id, e.g. "grammar.case" → "Cases (den / dem / des)". */
export function conceptLabel(concept: string): string {
  const known = CONCEPT_NAMES[concept];
  if (known !== undefined) return known;
  const dot = concept.indexOf('.');
  return dot < 0 ? concept : `${concept.slice(dot + 1)} (${concept.slice(0, dot)})`;
}
