import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import type { SentenceBuilderExercise } from '../exercises/sentence-builder.js';
import type { ItemId } from '../language/ids.js';
import type { Cefr } from '../language/items.js';
import {
  COMMAND_SLOT,
  commandTargets,
  templateFits,
  type CommandTarget,
} from '../theme/commands.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { CommandAction, CommandTemplate, Slot } from '../theme/theme-pack.js';
import { slotCandidates } from '../theme/validate.js';
import { matchesDescriptors } from './events.js';
import { upgradeCost } from './economy.js';
import { areaOf, capacityOf, findFreeSpot, fits, houseProblem } from './layout.js';
import { renderBase, tileExercise, type Bindings } from './sentences.js';
import {
  CARE_KINDS,
  type AgentInstance,
  type CareKind,
  type GameAction,
  type GameState,
  type RoutineKind,
  type StructureInstance,
} from './state.js';
import { balanceOf } from './balance.js';

/** One order the player can give right now: an action for one target (a home, a site, a kind). */
export interface CommandOption {
  readonly id: string;
  readonly templateId: string;
  /** The template's action: what kind of order it is. */
  readonly kind: CommandAction;
  /** Base-language instruction, e.g. "Give the hungry lions some meat!" */
  readonly instruction: string;
  readonly targetItem: ItemId;
  /** Every slot's item, `target` included. */
  readonly bindings: Bindings;
  readonly cefr: Cefr;
  readonly action: GameAction;
  /** The structure the order is about (a home, site or building), if any. */
  readonly homeUid?: string;
}

const BUY_AMOUNT = 100;

/** Deterministic string hash (FNV-1a), for choices that must not flicker. */
export function stableHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function stablePick<T>(list: readonly T[], seed: string): T | undefined {
  return list.length === 0 ? undefined : list[stableHash(seed) % list.length];
}

interface Subject {
  readonly action: GameAction;
  /** Residents the order is about (to bind mood words and food). */
  readonly residents: readonly AgentInstance[];
  readonly homeUid?: string;
}

function occupants(state: GameState, uid: string): AgentInstance[] {
  return state.agents.filter((a) => a.homeUid === uid);
}

/** The 	arget animals of a home (a shared house has others too). */
function residentsOf(state: GameState, uid: string, target: CommandTarget): AgentInstance[] {
  return occupants(state, uid).filter((a) => a.defId === target.id);
}

const canAfford = (state: GameState, cost: Readonly<Record<string, number>>): boolean =>
  Object.entries(cost).every(([id, n]) => (state.resources[id] ?? 0) >= n);

const mean = (occ: readonly AgentInstance[], stat: string): number =>
  occ.reduce((sum, a) => sum + (a.stats[stat] ?? 0), 0) / occ.length;

/**
 * How much a home needs each kind of care (0..100), and from which need on the
 * order is offered (so the list only shows what makes sense).
 */
const CARE_NEED: Readonly<
  Record<CareKind, { need: (occ: AgentInstance[], s: StructureInstance) => number; from: number }>
> = {
  water: { need: (occ) => mean(occ, 'thirst'), from: 30 },
  clean: { need: (_, s) => 100 - s.condition, from: 20 },
  vet: { need: (occ) => 100 - Math.min(...occ.map((a) => a.stats.health ?? 100)), from: 20 },
  enrich: { need: (occ) => 100 - mean(occ, 'happiness'), from: 40 },
  calm: { need: (occ) => mean(occ, 'stress'), from: 40 },
};

/** The homes where `target` animals live (shared houses too), neediest first. */
function homesOf(
  state: GameState,
  target: CommandTarget,
  need: (occ: AgentInstance[], s: StructureInstance) => number,
): { uid: string; need: number }[] {
  return state.structures
    .map((s) => ({ s, occ: occupants(state, s.uid) }))
    .filter(({ occ }) => occ.some((a) => a.defId === target.id))
    .map(({ s, occ }) => ({ uid: s.uid, need: need(occ, s) }))
    .sort((a, b) => b.need - a.need || a.uid.localeCompare(b.uid));
}

const ROUTINE_OF = {
  feedRoutine: 'feed',
  waterRoutine: 'water',
  cleanRoutine: 'clean',
} as const satisfies Record<string, RoutineKind>;

const isCare = (action: string): action is CareKind =>
  (CARE_KINDS as readonly string[]).includes(action);

/** An order about the `target` animals of one home. */
function atHome(state: GameState, target: CommandTarget, uid: string, action: GameAction): Subject {
  return { action, residents: residentsOf(state, uid, target), homeUid: uid };
}

/**
 * Every concrete thing a command could be about now (each home, site or
 * building it applies to), the most pressing first; empty if none.
 */
function subjectsFor(
  template: CommandTemplate,
  target: CommandTarget,
  state: GameState,
  theme: LoadedTheme,
): Subject[] {
  const kind = template.action;
  if (isCare(kind)) {
    const { need, from } = CARE_NEED[kind];
    return homesOf(state, target, need)
      .filter((h) => h.need >= from)
      .map((h) => atHome(state, target, h.uid, { type: 'care', homeUid: h.uid, kind }));
  }
  switch (kind) {
    case 'feedRoutine':
    case 'waterRoutine':
    case 'cleanRoutine': {
      const routine = ROUTINE_OF[kind];
      if ((state.practice[routine] ?? 0) < balanceOf(theme.pack).routineAfter) return [];
      return homesOf(state, target, () => 0)
        .filter((h) => !state.routines.some((r) => r.homeUid === h.uid && r.kind === routine))
        .map((h) =>
          atHome(state, target, h.uid, { type: 'setRoutine', homeUid: h.uid, kind: routine }),
        );
    }
    case 'feed':
      return homesOf(state, target, (occ) => mean(occ, 'hunger')).map((h) =>
        atHome(state, target, h.uid, { type: 'feed', homeUid: h.uid }),
      );
    case 'hire': {
      const def = theme.agent(target.id);
      if (!def || !state.unlocked.agents.includes(def.id)) return [];
      return [{ action: { type: 'addAgent', agent: def.id }, residents: [] }];
    }
    case 'addAgent': {
      const def = theme.agent(target.id);
      if (!def || !state.unlocked.agents.includes(def.id)) return [];
      return state.structures
        .filter((s) => houseProblem(state, theme, def.id, s) === null)
        .map((home) => ({
          action: { type: 'addAgent', agent: def.id, homeUid: home.uid },
          residents: occupants(state, home.uid),
          homeUid: home.uid,
        }));
    }
    case 'build': {
      if (!state.unlocked.structures.includes(target.id)) return [];
      const spot = findFreeSpot(state, theme, target.id);
      return spot
        ? [{ action: { type: 'build', structure: target.id, ...spot }, residents: [] }]
        : [];
    }
    case 'buy':
      return [{ action: { type: 'buy', resource: target.id, amount: BUY_AMOUNT }, residents: [] }];
    case 'construct':
      // Oldest site first (most likely the one the player is waiting for).
      return state.structures
        .filter((s) => s.defId === target.id && s.site !== undefined)
        .map((site) => ({
          action: { type: 'construct', uid: site.uid },
          residents: [],
          homeUid: site.uid,
        }));
    case 'upgrade':
      // Finished ones of this kind the zoo can afford to improve.
      return state.structures
        .filter((x) => {
          const cost =
            x.defId === target.id && x.site === undefined ? upgradeCost(theme, x) : undefined;
          return cost !== undefined && canAfford(state, cost);
        })
        .map((x) => ({ action: { type: 'upgrade', uid: x.uid }, residents: [], homeUid: x.uid }));
    case 'show': {
      const shown = state.today.shows ?? [];
      return homesOf(state, target, () => 0)
        .filter((h) => !shown.includes(h.uid))
        .map((h) => atHome(state, target, h.uid, { type: 'show', homeUid: h.uid }));
    }
    case 'relocate':
      return relocations(state, theme, target);
  }
}

/**
 * Moving `target` animals into a bigger home: for each home they live in, an
 * empty one of the right kind with room for all of them, larger than theirs
 * (the largest).
 */
function relocations(state: GameState, theme: LoadedTheme, target: CommandTarget): Subject[] {
  return homesOf(state, target, () => 0).flatMap(({ uid }): Subject[] => {
    const from = state.structures.find((s) => s.uid === uid);
    if (!from) return [];
    const moving = residentsOf(state, uid, target);
    const to = state.structures
      .filter(
        (s) =>
          s.uid !== uid &&
          occupants(state, s.uid).length === 0 &&
          houseProblem(state, theme, target.id, s) === null &&
          capacityOf(theme, s) >= moving.length &&
          areaOf(theme, s) > areaOf(theme, from),
      )
      .sort((a, b) => areaOf(theme, b) - areaOf(theme, a))[0];
    return to
      ? [
          {
            action: { type: 'relocate', agent: target.id, from: uid, to: to.uid },
            residents: moving,
            homeUid: to.uid,
          },
        ]
      : [];
  });
}

/**
 * Binds a command's extra slots to the situation: mood words must describe the
 * residents (else the template doesn't apply), food slots get something they
 * eat, anything else a stable choice. Null if a slot can't be filled truthfully.
 */
function bindCommand(
  template: CommandTemplate,
  target: CommandTarget,
  subject: Subject,
  theme: LoadedTheme,
  seed: string,
): Record<string, ItemId> | null {
  const sets = new Map(theme.pack.vocabSets.map((s) => [s.id, s]));
  const described = new Set<string>(theme.pack.descriptors.map((d) => d.itemId));
  const def = theme.agent(target.id);
  const eats = new Set<string>(def?.consumes ?? []);
  const out: Record<string, ItemId> = { [COMMAND_SLOT]: target.itemId };
  for (const [name, slot] of Object.entries<Slot>(template.slots)) {
    const candidates = slotCandidates(slot, sets);
    let pool: readonly ItemId[] = candidates;
    if (candidates.some((c) => described.has(c))) {
      pool = candidates.filter(
        (c) =>
          subject.residents.length > 0 &&
          subject.residents.some((a) => matchesDescriptors(theme, c, a)),
      );
    } else if (candidates.some((c) => eats.has(c))) {
      pool = candidates.filter((c) => eats.has(c));
    }
    const chosen = stablePick(pool, `${seed}:${name}`);
    if (chosen === undefined) return null;
    out[name] = chosen;
  }
  return out;
}

/** Orders of some kinds come only with a better zoo (the best rating reached). */
const starsReached = (state: GameState, t: CommandTemplate): boolean =>
  t.minStars === undefined || state.bestStars >= t.minStars;

const CEFR_ORDER: readonly Cefr[] = ['A1', 'A2', 'B1', 'B2'];

/**
 * How often content at `level` should appear for a learner at `learner`:
 * at or just below the level → full weight; one above → rarer; far below
 * (too easy) or far above → rare.
 */
export function levelWeight(level: Cefr, learner: Cefr): number {
  const gap = CEFR_ORDER.indexOf(level) - CEFR_ORDER.indexOf(learner);
  if (gap === 0 || gap === -1) return 1;
  if (gap === 1) return 0.35;
  return gap < -1 ? 0.25 : 0.1;
}

/**
 * Every order that makes sense now: one per action and concrete target (each
 * home, site or building; a kind where there is no place, like hiring). The
 * sentence for it is picked among the fitting templates by level, stable until
 * the next order (so the list doesn't change under the player's mouse).
 */
export function commandOptions(
  state: GameState,
  theme: LoadedTheme,
  learner: Cefr = 'B1',
  dayTicks = 24,
): CommandOption[] {
  const day = Math.floor(state.tick / dayTicks);
  const options: CommandOption[] = [];
  const byAction = new Map<string, CommandTemplate[]>();
  for (const t of theme.pack.commands) {
    if (!starsReached(state, t)) continue;
    byAction.set(t.action, [...(byAction.get(t.action) ?? []), t]);
  }
  for (const [action, templates] of byAction) {
    const first = templates[0];
    if (!first) continue;
    for (const target of commandTargets(theme.pack, first.action)) {
      for (const subject of subjectsFor(first, target, state, theme)) {
        const where = subject.homeUid === undefined ? '' : `:${subject.homeUid}`;
        const seed = `${day}:${action}:${target.id}${where}`;
        const fitting = templates.flatMap((template) => {
          if (!templateFits(template, target.id)) return [];
          const bindings = bindCommand(template, target, subject, theme, `${seed}:${template.id}`);
          return bindings ? [{ template, bindings }] : [];
        });
        const total = fitting.reduce((s, f) => s + levelWeight(f.template.cefr, learner), 0);
        const pick = (orders: number): number => {
          let roll = ((stableHash(`${seed}:${orders}`) % 10_000) / 10_000) * total;
          const i = fitting.findIndex((f) => (roll -= levelWeight(f.template.cefr, learner)) < 0);
          return i < 0 ? fitting.length - 1 : i;
        };
        // A new sentence after every order given, never the one the order before had.
        const orders = state.counters.orders ?? 0;
        let index = pick(orders);
        if (fitting.length > 1 && index === pick(orders - 1)) index = (index + 1) % fitting.length;
        const chosen = fitting[index];
        if (!chosen) continue;
        options.push(toOption(chosen.template, target, chosen.bindings, subject, theme));
      }
    }
  }
  return options;
}

function toOption(
  template: CommandTemplate,
  target: CommandTarget,
  bindings: Bindings,
  subject: Subject,
  theme: LoadedTheme,
): CommandOption {
  return {
    id: `${template.id}:${target.id}${subject.homeUid === undefined ? '' : `:${subject.homeUid}`}`,
    templateId: template.id,
    kind: template.action,
    instruction: renderBase(theme, template.text[theme.baseLang], bindings),
    targetItem: target.itemId,
    bindings,
    cefr: template.cefr,
    action: subject.action,
    ...(subject.homeUid !== undefined ? { homeUid: subject.homeUid } : {}),
  };
}

/**
 * A specific command for a specific target kind, if it applies now (tests,
 * event replies), about the most pressing place.
 */
export function commandOption(
  state: GameState,
  theme: LoadedTheme,
  templateId: string,
  targetId: string,
  dayTicks = 24,
): CommandOption | undefined {
  const template = theme.pack.commands.find((t) => t.id === templateId);
  const target = template
    ? commandTargets(theme.pack, template.action).find((t) => t.id === targetId)
    : undefined;
  if (!template || !target || !starsReached(state, template) || !templateFits(template, targetId)) {
    return undefined;
  }
  const [subject] = subjectsFor(template, target, state, theme);
  if (!subject) return undefined;
  const day = Math.floor(state.tick / dayTicks);
  const seed = `${day}:${template.action}:${target.id}:${template.id}`;
  const bindings = bindCommand(template, target, subject, theme, seed);
  return bindings ? toOption(template, target, bindings, subject, theme) : undefined;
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
  if (a.type === 'feed' || a.type === 'care' || a.type === 'setRoutine') {
    return state.structures.some((s) => s.uid === a.homeUid);
  }
  return true;
}

/** The word-tile exercise for a command. */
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
  return tileExercise(
    theme,
    {
      target: source,
      instruction: option.instruction,
      extraDistractors: template.distractors,
      concepts: template.concepts,
      alternatives: {
        [COMMAND_SLOT]: commandTargets(theme.pack, template.action).map((t) => t.itemId),
      },
    },
    option.bindings,
    rng,
    newId,
    difficulty,
  );
}
