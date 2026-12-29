import {
  achievementLine,
  announcement,
  goalView,
  localText,
  topicOf,
  ARTICLE_PICKER,
  GAP_FILL,
  SENTENCE_BUILDER,
  TRANSLATE_WORD,
  WORD_CHOICE,
  WORD_FORM,
  TABLE_FILL,
  type TableFillExercise,
  type WordFormExercise,
  type GapFillExercise,
  type SentenceBuilderExercise,
  type WordChoiceExercise,
  type ArticlePickerExercise,
  type CareKind,
  type CommandAction,
  type CommandOption,
  type DomainEvent,
  type EntityKind,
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
import { zooCardGame } from '@sprachzoo/theme-zoo';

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
  WRONG_FORM: 'wrong form of the word',
  COMPREHENSION: 'misread the text',
};

export const isTranslateWord = (e: Exercise): e is TranslateWordExercise =>
  e.typeId === TRANSLATE_WORD;
export const isArticlePicker = (e: Exercise): e is ArticlePickerExercise =>
  e.typeId === ARTICLE_PICKER;
/** A gap to fill: a grammar sentence, or a word form ("mit [dem Löwen]"). */
export const isGapFill = (e: Exercise): e is GapFillExercise =>
  e.typeId === GAP_FILL || e.typeId === WORD_FORM;
export const isWordForm = (e: Exercise): e is WordFormExercise => e.typeId === WORD_FORM;
export const isTableFill = (e: Exercise): e is TableFillExercise => e.typeId === TABLE_FILL;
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

function entityItem(theme: LoadedTheme, kind: EntityKind, id: string): ItemId | undefined {
  switch (kind) {
    case 'structure':
      return theme.structure(id)?.itemId;
    case 'agent':
      return theme.agent(id)?.itemId;
    case 'furnishing':
      return theme.furnishing(id)?.itemId;
    case 'skin':
      return theme.pack.skins.find((s) => s.id === id)?.itemId;
  }
}

export function entityName(theme: LoadedTheme, kind: EntityKind, id: string): string {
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
  construct: '🚧',
  addAgent: '🐾',
  hire: '👷',
  buy: '🛒',
  upgrade: '⬆',
  show: '🎪',
  relocate: '🚚',
};

/** The short, fixed list of things to order: each groups some kinds of order. */
export type VerbId =
  | 'feed'
  | 'care'
  | 'routine'
  | 'build'
  | 'upgrade'
  | 'show'
  | 'relocate'
  | 'addAgent'
  | 'hire'
  | 'buy';

export interface OrderVerb {
  readonly id: VerbId;
  /** Target-language verb, as on a staff notice board. */
  readonly de: string;
  readonly en: string;
  readonly icon: string;
}

export const ORDER_VERBS: readonly OrderVerb[] = [
  { id: 'feed', de: 'Füttern', en: 'Feed', icon: '🍖' },
  { id: 'care', de: 'Pflegen', en: 'Care', icon: '🧹' },
  { id: 'routine', de: 'Arbeitsplan', en: 'Routine', icon: '🔁' },
  { id: 'build', de: 'Bauen', en: 'Build', icon: '🏗️' },
  { id: 'upgrade', de: 'Ausbauen', en: 'Upgrade', icon: '⬆' },
  { id: 'show', de: 'Vorführen', en: 'Show', icon: '🎪' },
  { id: 'relocate', de: 'Umziehen', en: 'Move', icon: '🚚' },
  { id: 'addAgent', de: 'Tiere kaufen', en: 'Buy animals', icon: '🐾' },
  { id: 'hire', de: 'Einstellen', en: 'Hire', icon: '👷' },
  { id: 'buy', de: 'Bestellen', en: 'Order supplies', icon: '🛒' },
];

/** Which verb each kind of order belongs to (every kind has one). */
export const VERB_OF: Readonly<Record<CommandAction, VerbId>> = {
  feed: 'feed',
  water: 'care',
  clean: 'care',
  vet: 'care',
  enrich: 'care',
  calm: 'care',
  feedRoutine: 'routine',
  waterRoutine: 'routine',
  cleanRoutine: 'routine',
  construct: 'build',
  build: 'build',
  upgrade: 'upgrade',
  show: 'show',
  relocate: 'relocate',
  addAgent: 'addAgent',
  hire: 'hire',
  buy: 'buy',
};

/** What a care or routine order does, in a word (the verb alone doesn't say). */
const KIND_WORD: Partial<Readonly<Record<CommandAction, string>>> = {
  water: 'Wasser',
  clean: 'Putzen',
  vet: 'Tierarzt',
  enrich: 'Spielzeug',
  calm: 'Ruhe',
  feedRoutine: 'Füttern',
  waterRoutine: 'Wasser',
  cleanRoutine: 'Putzen',
};

/** A structure by name, numbered when the zoo has several of its kind ("das Gehege 2"). */
export function placeName(theme: LoadedTheme, uid: string, state: GameState | undefined): string {
  const s = state?.structures.find((x) => x.uid === uid);
  if (!s) return uid;
  const same = state?.structures.filter((x) => x.defId === s.defId) ?? [];
  const name = entityName(theme, 'structure', s.defId);
  return same.length > 1 ? `${name} ${same.indexOf(s) + 1}` : name;
}

/** What and where an order is about, for picking it from a list ("Wasser · der Löwe · das Gehege 2"). */
export function orderLabel(
  theme: LoadedTheme,
  o: CommandOption,
  state: GameState | undefined,
): string {
  const thing = targetName(theme, o.targetItem);
  const a = o.action;
  const parts: string[] = [];
  const word = KIND_WORD[o.kind];
  if (word) parts.push(word);
  switch (a.type) {
    case 'relocate':
      parts.push(thing, `${placeName(theme, a.from, state)} → ${placeName(theme, a.to, state)}`);
      break;
    case 'construct':
    case 'upgrade':
      parts.push(placeName(theme, a.uid, state));
      break;
    case 'build':
      parts.push(`neu: ${thing}`);
      break;
    default:
      parts.push(thing);
      if (o.homeUid !== undefined) parts.push(placeName(theme, o.homeUid, state));
  }
  return parts.join(' · ');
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

/** An animal's name (bred species), else its kind. */
function animalName(state: GameState | undefined, uid: string): string {
  return state?.agents.find((a) => a.uid === uid)?.name ?? 'The animal';
}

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
        text: `New ${e.uid === null ? 'in the zoo' : 'in the enclosure'}: ${f ? targetName(theme, f.itemId) : e.item}`,
        tone: 'good',
      };
    }
    case 'landBought':
      return { text: 'New land bought: the zoo is bigger now.', tone: 'good' };
    case 'drafted':
      return null;
    case 'demolished':
      return { text: `Demolished ${entityName(theme, 'structure', e.defId)}`, tone: 'info' };
    case 'siteStarted':
      return {
        text: `Construction site: ${entityName(theme, 'structure', e.defId)}. Order the workers to build it (${e.work} ${e.work === 1 ? 'order' : 'orders'}, 📋 Orders).`,
        tone: 'info',
      };
    case 'siteProgress':
      return {
        text: `The workers build on: ${entityName(theme, 'structure', e.defId)} (${e.left} more)`,
        tone: 'info',
      };
    case 'constructed':
      return { text: `${entityName(theme, 'structure', e.defId)} is finished!`, tone: 'good' };
    case 'showHeld':
      return {
        text: `Feeding show! Today +${Math.round(e.visitors * 100)} % visitors from shows.`,
        tone: 'good',
      };
    case 'relocated':
      return {
        text: `${entityName(theme, 'agent', e.agent)} moved into their new home (${e.count}).`,
        tone: 'good',
      };
    case 'agentAdded':
      return { text: `Welcome, ${entityName(theme, 'agent', e.defId)}!`, tone: 'good' };
    case 'agentBorn':
      if (e.name !== undefined) {
        return {
          text: `${e.name} hatched!${e.newLook ? ' A colour variety you hadn’t bred before.' : ''}`,
          tone: 'good',
        };
      }
      return { text: news(theme, 'born', e.defId, 'A baby was born!'), tone: 'good' };
    case 'paired':
      return {
        text: `${animalName(state, e.a)} and ${animalName(state, e.b)} are in a breeding cage now.`,
        tone: 'good',
      };
    case 'unpaired':
      return { text: `${animalName(state, e.uid)} left the breeding cage.`, tone: 'info' };
    case 'animalMoved':
      return {
        text: `${animalName(state, e.uid)} moved to another enclosure.`,
        tone: 'info',
      };
    case 'recorded':
      return { text: `${animalName(state, e.uid)} is in the stud book now.`, tone: 'good' };
    case 'sentAway': {
      const money = theme.pack.resources.find((r) => r.role === 'money')?.id;
      const paid = money && e.reward > 0 ? ` (+${formatCost(theme, { [money]: e.reward })})` : '';
      return {
        text: `${e.name} left for ${e.zoo === undefined ? 'another zoo' : 'the zoo that wrote'}${paid}.`,
        tone: 'good',
      };
    }
    case 'luckyEgg':
      return { text: 'Lucky egg! Chicks are on the way tonight.', tone: 'good' };
    case 'offerReceived':
      return { text: 'A letter from another zoo arrived (see breeding).', tone: 'info' };
    case 'offerExpired':
      return { text: 'A zoo’s letter has expired.', tone: 'info' };
    case 'agentDied':
      return {
        text: `${news(theme, 'died', e.defId, 'An animal died.')} (${DEATH_CAUSE[e.cause]})`,
        tone: 'bad',
      };
    case 'agentSold':
      return {
        text: `${news(theme, 'sold', e.defId, 'Animal sold.')} (${formatCost(theme, e.price)})`,
        tone: 'info',
      };
    case 'upgraded':
      return {
        text: `${entityName(theme, 'structure', e.defId)} is now level ${e.level}`,
        tone: 'good',
      };
    case 'achieved':
      return {
        text: `Achievement: ${achievementLine(theme, e.id)?.text ?? e.id} (${formatCost(theme, e.reward)})`,
        tone: 'good',
      };
    case 'researched':
      return { text: `Research done: ${researchName(theme, e.id)}`, tone: 'good' };
    case 'academyDone':
      return e.knowledge > 0
        ? {
            text: `Academy: +${e.knowledge} ${resourceName(theme, knowledgeId(theme) ?? '')}`,
            tone: 'good',
          }
        : null;
    case 'sponsorGained':
      return { text: news(theme, 'sponsor', e.defId, 'A new sponsor!'), tone: 'good' };
    case 'sponsorLost':
      return {
        text: `The sponsor of ${entityName(theme, 'agent', e.defId)} has left — keep the animals happy and their home good`,
        tone: 'bad',
      };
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
        text: `Day ${e.day}: ${e.visitors} visitors, ${signed(e.income)} income${incomeParts(e.breakdown)}, ${signed(-e.expenses)} upkeep`,
        tone: e.income >= e.expenses ? 'good' : 'bad',
      };
    case 'rated':
      return e.best
        ? {
            text: `Your zoo now has ${stars(e.stars)} — a new best! New buildings open up, and you may buy more land.`,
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
    case 'served':
      // The counter shows its own reactions.
      return null;
    case 'cardsStarted':
    case 'packOpened':
      // The café and the shop show these themselves.
      return null;
    case 'cardsEnded':
      return {
        text: `Card game over: +${e.jetons} Jetons${e.refund > 0 ? ` and ${e.refund} money back for the win` : ''}`,
        tone: e.won ? 'good' : 'info',
      };
    case 'prizeBought':
      return { text: `Bought: ${prizeName(e.prize)}`, tone: 'info' };
    case 'boostUsed':
      return { text: `${prizeName(e.prize)} used`, tone: 'good' };
  }
}

/** A card game prize by its German name. */
function prizeName(id: string): string {
  return zooCardGame.prizes?.find((p) => p.id === id)?.name.target ?? id;
}

export const INCOME_LABELS: Readonly<Record<string, string>> = {
  tickets: 'tickets',
  shops: 'shops',
  donations: 'donations',
  sponsors: 'sponsors',
};

function incomeParts(b: Readonly<Record<string, number>> | undefined): string {
  if (!b) return '';
  const parts = Object.entries(b)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${INCOME_LABELS[k] ?? k} ${n}`);
  return parts.length > 1 ? ` (${parts.join(' · ')})` : '';
}

const DEATH_CAUSE: Readonly<Record<'hunger' | 'illness' | 'age', string>> = {
  hunger: 'it went hungry for too long',
  illness: 'it was ill and not treated',
  age: 'old age',
};

/** The pack's news line for a key (German), or a plain fallback. */
function news(theme: LoadedTheme, key: string, defId: string, fallback: string): string {
  return announcement(theme, key, defId)?.text ?? fallback;
}

export function knowledgeId(theme: LoadedTheme): string | undefined {
  return theme.pack.resources.find((r) => r.role === 'knowledge')?.id;
}

/** A research project by what it unlocks ("der Papagei", "die Hecke"). */
export function researchName(theme: LoadedTheme, id: string): string {
  const r = theme.pack.research.find((x) => x.id === id);
  if (!r) return id;
  return r.unlocks.map((u) => entityName(theme, u.kind, u.id)).join(', ');
}

/** A big moment worth a celebration: goals, milestones, new things, babies. */
export interface Celebration {
  readonly icon: string;
  /** Base-language headline. */
  readonly title: string;
  /** Target-language line and its translation. */
  readonly de?: string;
  readonly en?: string;
  readonly detail?: string;
}

const UNLOCK_KIND: Readonly<Record<EntityKind, string>> = {
  structure: 'New building',
  agent: 'New animal',
  furnishing: 'New for enclosures',
  skin: 'New look',
};

export function celebrationFor(
  e: DomainEvent,
  theme: LoadedTheme,
  state?: GameState,
): Celebration | null {
  switch (e.type) {
    case 'goalCompleted': {
      const g = state ? goalView(state, theme) : undefined;
      return {
        icon: '📜',
        title: 'Goal reached!',
        ...(g ? { de: g.text, en: g.translation } : {}),
        detail: formatCost(theme, e.reward),
      };
    }
    case 'achieved': {
      const line = achievementLine(theme, e.id);
      return {
        icon: '🏆',
        title: 'Achievement',
        ...(line ? { de: line.text, en: line.translation } : {}),
        detail: formatCost(theme, e.reward),
      };
    }
    case 'researched':
      return { icon: '🔬', title: 'Research done', de: researchName(theme, e.id) };
    case 'unlocked': {
      const item = entityItem(theme, e.kind, e.id);
      return {
        icon: '🔓',
        title: UNLOCK_KIND[e.kind],
        de: entityName(theme, e.kind, e.id),
        ...(item ? { en: baseName(theme, item) } : {}),
      };
    }
    case 'rated':
      return e.best
        ? {
            icon: '⭐',
            title: `${stars(e.stars)} — a new best!`,
            detail: 'New buildings open up, and you may buy more land.',
          }
        : null;
    case 'agentBorn': {
      const line = announcement(theme, 'born', e.defId);
      return {
        icon: '🍼',
        title: 'A baby!',
        ...(line ? { de: line.text, en: line.translation } : {}),
      };
    }
    case 'sponsorGained': {
      const line = announcement(theme, 'sponsor', e.defId);
      return {
        icon: '🤝',
        title: 'New sponsor',
        ...(line ? { de: line.text, en: line.translation } : {}),
        detail: 'Pays every evening while the animals stay happy.',
      };
    }
    default:
      return null;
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
  'grammar.perfect': 'Perfekt (hat gefüttert, ist gelaufen)',
  'grammar.verb-cases': 'Which case a verb takes (helfen + dative)',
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
export function conceptLabel(concept: string, theme?: LoadedTheme): string {
  const topic = theme ? topicOf(theme.profile, concept) : undefined;
  const named = topic ? localText(topic.name, 'en') : undefined;
  if (named !== undefined) return named;
  const known = CONCEPT_NAMES[concept];
  if (known !== undefined) return known;
  const dot = concept.indexOf('.');
  return dot < 0 ? concept : `${concept.slice(dot + 1)} (${concept.slice(0, dot)})`;
}
