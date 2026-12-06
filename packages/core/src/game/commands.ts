import type { Rng } from '../shared/rng.js';
import type { IdGenerator } from '../shared/ids.js';
import type { ItemId } from '../language/ids.js';
import type { LearningItem } from '../language/items.js';
import {
  SENTENCE_BUILDER,
  type Distractor,
  type SentenceBuilderExercise,
  type SentenceTile,
} from '../exercises/sentence-builder.js';
import { COMMAND_SLOT, commandTargets, type CommandTarget } from '../theme/commands.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import {
  baseFormResolver,
  capitalizeFirst,
  parseTemplate,
  renderTemplate,
  targetFormResolver,
} from '../theme/template.js';
import type { CommandTemplate } from '../theme/theme-pack.js';
import { fits, findFreeSpot } from './rules.js';
import type { GameAction, GameState } from './state.js';

/** One order the player can give right now. */
export interface CommandOption {
  readonly id: string;
  readonly templateId: string;
  /** Base-language instruction, e.g. "Feed the lions!" */
  readonly instruction: string;
  readonly targetItem: ItemId;
  readonly action: GameAction;
}

const BUY_AMOUNT = 100;

/** Words only: tiles carry no punctuation. */
function words(text: string): string[] {
  return text
    .split(/\s+/u)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((w) => w.length > 0);
}

/** The concrete action a command would trigger, or null if it isn't possible now. */
function actionFor(
  template: CommandTemplate,
  target: CommandTarget,
  state: GameState,
  theme: LoadedTheme,
): GameAction | null {
  switch (template.action) {
    case 'feed': {
      // The hungriest home of that species.
      const homes = state.structures
        .map((s) => ({ s, occ: state.agents.filter((a) => a.homeUid === s.uid) }))
        .filter(({ occ }) => occ.length > 0 && occ.every((a) => a.defId === target.id))
        .map(({ s, occ }) => ({
          uid: s.uid,
          hunger: occ.reduce((sum, a) => sum + (a.stats.hunger ?? 0), 0) / occ.length,
        }))
        .sort((a, b) => b.hunger - a.hunger);
      const home = homes[0];
      return home ? { type: 'feed', homeUid: home.uid } : null;
    }
    case 'addAgent': {
      const def = theme.agent(target.id);
      if (!def || !state.unlocked.agents.includes(def.id)) return null;
      const home = state.structures.find((s) => {
        const occ = state.agents.filter((a) => a.homeUid === s.uid);
        return (
          def.housedIn.includes(s.defId) &&
          occ.length < (theme.structure(s.defId)?.capacity ?? 0) &&
          occ.every((a) => a.defId === def.id)
        );
      });
      return home ? { type: 'addAgent', agent: def.id, homeUid: home.uid } : null;
    }
    case 'build': {
      if (!state.unlocked.structures.includes(target.id)) return null;
      const spot = findFreeSpot(state, theme, target.id);
      return spot ? { type: 'build', structure: target.id, ...spot } : null;
    }
    case 'buy':
      return { type: 'buy', resource: target.id, amount: BUY_AMOUNT };
  }
}

/** Every command that makes sense in the current state. */
export function commandOptions(state: GameState, theme: LoadedTheme): CommandOption[] {
  const options: CommandOption[] = [];
  for (const template of theme.pack.commands) {
    for (const target of commandTargets(theme.pack, template.action)) {
      const action = actionFor(template, target, state, theme);
      if (!action) continue;
      const item = theme.items.require(target.itemId);
      const base = template.text[theme.baseLang];
      const rendered =
        base === undefined
          ? undefined
          : renderTemplate(
              base,
              { [COMMAND_SLOT]: item },
              baseFormResolver(theme.baseLang),
              theme.baseLang,
            );
      options.push({
        id: `${template.id}:${target.id}`,
        templateId: template.id,
        instruction: rendered?.ok ? rendered.text : template.id,
        targetItem: target.itemId,
        action,
      });
    }
  }
  return options;
}

/** Still valid? (State may have changed since the option was listed.) */
export function commandStillPossible(
  option: CommandOption,
  state: GameState,
  theme: LoadedTheme,
): boolean {
  const a = option.action;
  if (a.type === 'build') {
    const def = theme.structure(a.structure);
    return def !== undefined && fits(state, theme, def, a.x, a.y);
  }
  if (a.type === 'feed') return state.structures.some((s) => s.uid === a.homeUid);
  return true;
}

/**
 * Turns a command into a word-tile exercise: the sentence's words plus
 * distractors (more at higher difficulty): other forms of the target word
 * (case/number slips), wrong verb forms from the pack, and the same form of
 * another target (a different word).
 */
export function commandExercise(
  option: CommandOption,
  theme: LoadedTheme,
  rng: Rng,
  newId: IdGenerator,
  difficulty: number,
): SentenceBuilderExercise {
  const template = theme.pack.commands.find((c) => c.id === option.templateId);
  const source = template?.text[theme.targetLang];
  if (!template || source === undefined) throw new Error(`unknown command "${option.templateId}"`);
  const item = theme.items.require(option.targetItem);
  const resolve = targetFormResolver(theme.profile);
  const locale = theme.targetLang;
  const key = (s: string): string => theme.profile.normalize(s).strict;

  const tokens: SentenceTile[] = [];
  const slotWords: {
    form: string | undefined;
    capitalize: boolean;
    pos: number;
    count: number;
  }[] = [];
  let sentence = '';
  for (const t of parseTemplate(source)) {
    if (t.kind === 'text') {
      sentence += t.text;
      for (const w of words(t.text)) tokens.push({ text: w });
      continue;
    }
    const value = resolve(item, t.form);
    if (value === undefined) throw new Error(`"${item.id}" has no form "${t.form ?? ''}"`);
    const text = t.capitalize ? capitalizeFirst(value, locale) : value;
    sentence += text;
    const slotText = words(text);
    slotText.forEach((w, pos) => {
      slotWords.push({
        form: t.form,
        capitalize: t.capitalize && pos === 0,
        pos,
        count: slotText.length,
      });
      tokens.push({ text: w, itemId: item.id });
    });
  }

  const taken = new Set(tokens.map((t) => key(t.text)));
  const pool: Distractor[] = [];
  const offer = (d: Distractor): void => {
    const k = key(d.text);
    if (taken.has(k)) return;
    taken.add(k);
    pool.push(d);
  };

  // Other forms of the target, word by word (e.g. "ein" / "einem" for "einen").
  const forms = allForms(item, theme);
  const formWords = rng.shuffle(
    slotWords.flatMap((sw) =>
      forms
        .map(words)
        .filter((fw) => fw.length === sw.count)
        .map((fw) => fw[sw.pos])
        .filter((w): w is string => w !== undefined)
        .map((w) => (sw.capitalize ? capitalizeFirst(w, locale) : w)),
    ),
  );
  const formLimit = 1 + Math.round(2 * difficulty);
  let formCount = 0;
  for (const w of formWords) {
    if (formCount >= formLimit) break;
    const before = pool.length;
    offer({ text: w, itemId: item.id, kind: 'form' });
    if (pool.length > before) formCount++;
  }

  // Wrong verb forms from the pack.
  for (const w of rng.shuffle(template.distractors).slice(0, difficulty >= 0.5 ? 2 : 1)) {
    offer({ text: w, kind: 'conjugation' });
  }

  // The same form of a different target.
  const others = commandTargets(theme.pack, template.action).filter((t) => t.itemId !== item.id);
  const other = others.length > 0 ? rng.pick(others) : undefined;
  const lastSlot = slotWords.at(-1);
  if (other && lastSlot) {
    const otherValue = resolve(theme.items.require(other.itemId), lastSlot.form);
    const w = otherValue === undefined ? undefined : words(otherValue).at(-1);
    if (w !== undefined) offer({ text: w, itemId: other.itemId, kind: 'other' });
  }

  return {
    id: newId(),
    typeId: SENTENCE_BUILDER,
    itemIds: [item.id],
    prompt: {
      instruction: option.instruction,
      tiles: rng.shuffle([...tokens.map((t) => t.text), ...pool.map((d) => d.text)]),
    },
    solution: { tokens, sentence: sentence.trim(), distractors: pool },
    hints: [],
    difficulty,
  };
}

function allForms(item: LearningItem, theme: LoadedTheme): string[] {
  if (item.kind !== 'word') return [];
  const forms = theme.profile.inflect ? theme.profile.inflect(item) : (item.forms ?? {});
  return [item.lemma, ...Object.values(forms)];
}
