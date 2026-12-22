import type { Clock } from '../shared/clock.js';
import { createRng, type Rng } from '../shared/rng.js';
import { sequentialIds, type IdGenerator } from '../shared/ids.js';
import { ExerciseRegistry, type Exercise, type LanguageEnv } from '../language/exercise.js';
import type { ItemId } from '../language/ids.js';
import { createArticlePicker } from '../exercises/article-picker.js';
import {
  comprehensionExercise,
  createReadingComprehension,
} from '../exercises/reading-comprehension.js';
import {
  createSentenceBuilder,
  type SentenceBuilderExercise,
} from '../exercises/sentence-builder.js';
import { createTranslateWord } from '../exercises/translate-word.js';
import { cefrRank, type Cefr } from '../language/items.js';
import { LanguageEngine, type SubmissionResult } from '../engine/language-engine.js';
import type { AnswerLog } from '../learner/answer-log.js';
import type { AnswerContext, AnswerRecord } from '../learner/answer-record.js';
import { LearnerModel } from '../learner/learner-model.js';
import { createFsrsScheduler } from '../learner/scheduler.js';
import { WeaknessService } from '../learner/weakness-service.js';
import type { EventInstance, LoadedTheme } from '../theme/loaded-theme.js';
import type { EntityKind, Research } from '../theme/theme-pack.js';
import { rulesFor, ruleStatus, type RuleStatus, type UnlockState } from '../theme/unlocks.js';
import { balanceOf, type Balance } from './balance.js';
import {
  briefingLines,
  goalView,
  questionView,
  type GoalView,
  type Line,
  type QuestionView,
} from './daily.js';
import { sentenceWords } from '../theme/sentence.js';
import { createGapFill, GAP_FILL } from '../exercises/gap-fill.js';
import { createWordChoice, WORD_CHOICE } from '../exercises/word-choice.js';
import { createWordForm, WORD_FORM } from '../exercises/word-form.js';
import { createTableFill, tableFillExercise } from '../exercises/table-fill.js';
import type { ExerciseTypeId } from '../language/ids.js';
import { topicOf, type GrammarTopic } from '../language/profile.js';
import { splitGap } from '../theme/sentence.js';
import { parseTemplate } from '../theme/template.js';
import type { Drill } from '../theme/theme-pack.js';
import { slotCandidates } from '../theme/validate.js';
import {
  commandExercise,
  commandOptions,
  commandStillPossible,
  levelWeight,
  type CommandOption,
} from './commands.js';
import {
  bindSlots,
  gapFillExercise,
  renderBase,
  tileExercise,
  type Bindings,
} from './sentences.js';
import type { ItemChooser } from './events.js';
import {
  chooseExerciseType,
  DEFAULT_MINIGAME,
  languageOutcome,
  minigameDifficulty,
  minigameTimeLimit,
  type MinigameConfig,
  type MinigamePlan,
} from './minigame.js';
import {
  applyAction,
  applyCommand,
  initializeUnlocks,
  type ActionError,
  type ActionResult,
  type SimContext,
  workCapacity,
} from './rules.js';
import {
  createInitialState,
  type ActiveEvent,
  type ActivityProgress,
  type GameAction,
  type GameState,
} from './state.js';
import {
  availableParts,
  chooseTemplate,
  loadActivity,
  type ActivityWorld,
  type LoadedActivity,
  type Order,
} from '../activity/order.js';
import { generateOrder } from '../activity/generate.js';
import {
  createServiceOrder,
  orderExercise,
  servicePoints,
  type ServiceOutcome,
} from '../activity/exercise.js';
import type { ActivityPackInput, Part } from '../activity/schema.js';
import { itemId } from '../language/ids.js';
import {
  BreedingPackSchema,
  type BreedingPack,
  type BreedingPackInput,
} from '../breeding/schema.js';
import {
  husbandryExercise,
  husbandryOrder,
  type HusbandryOrder,
  type HusbandryRequest,
} from '../breeding/husbandry.js';
import { appChoiceExercise } from '../cards/app-words.js';
import type { DungeonState } from '../cards/dungeon.js';
import {
  DEFAULT_CARD_ECONOMY,
  entryFee,
  gameReward,
  type CardEconomy,
  type GameReward,
} from '../cards/rewards.js';
import {
  CardGamePackSchema,
  type BoostPhrasing,
  type CardGamePack,
  type CardGamePackInput,
  type Prize,
} from '../cards/schema.js';
import { TRANSLATE_WORD } from '../exercises/translate-word.js';
import type { ConceptId } from '../language/ids.js';

export interface GameOptions {
  readonly theme: LoadedTheme;
  readonly clock: Clock;
  /** The answer log is the learner's source of truth; the model is replayed from it. */
  readonly log: AnswerLog;
  /** A saved game, or omit for a new one. */
  readonly state?: GameState;
  readonly seed?: number;
  readonly minigame?: MinigameConfig;
  /**
   * The lowest level content is aimed at, whatever the measured mastery. With
   * `B1`, A2 and B1 sentences are common and A1 ones rare.
   */
  readonly minLevel?: Cefr;
  /** Build-to-order activities (e.g. the ice cream counter), checked against the theme's items. */
  readonly activities?: readonly ActivityPackInput[];
  /** Species bred for colour varieties (parsed here; their words must be the theme's). */
  readonly breeding?: readonly BreedingPackInput[];
  /** The card game (parsed here), and its prices and payouts. */
  readonly cardGame?: CardGamePackInput;
  readonly cardEconomy?: CardEconomy;
}

/** A boost's activation: the sentence to build, chosen for the learner's level. */
export interface BoostOrder {
  readonly prize: Prize;
  readonly phrasing: BoostPhrasing;
}

export interface ServeResult {
  readonly submission: SubmissionResult;
  readonly action: ActionResult;
  /** Parts that became available through this order (reputation). */
  readonly unlocked: readonly Part[];
}

const NO_PROGRESS: ActivityProgress = { reputation: 0, served: 0, perfect: 0 };

export interface OpenEvent {
  readonly event: ActiveEvent;
  readonly instance: EventInstance;
}

export interface ReactionResult {
  readonly submission: SubmissionResult;
  readonly action: ActionResult;
  readonly instance: EventInstance;
}

export type StateListener = (state: GameState, result: ActionResult) => void;

export interface Briefing {
  readonly day: number;
  readonly lines: readonly Line[];
  readonly goal: GoalView | undefined;
  /** Care orders used / possible today. */
  readonly work: { readonly used: number; readonly capacity: number };
}

/**
 * Wires the simulation to the language side: one object the app talks to.
 * Simulation changes go through `dispatch` (pure rules); answers go through
 * `answer` (log → learner model). Event slots prefer the learner's weak items.
 */
export class Game {
  readonly env: LanguageEnv;
  readonly registry: ExerciseRegistry;
  readonly model: LearnerModel;
  readonly weakness: WeaknessService;
  readonly balance: Balance;
  private readonly engine: LanguageEngine;
  private readonly languageRng: Rng;
  private readonly commandIds: IdGenerator;
  private readonly drillIds: IdGenerator;
  private readonly listeners = new Set<StateListener>();
  private readonly activityIds: IdGenerator;
  private readonly loadedActivities: readonly LoadedActivity[];
  private readonly breedingPacks: readonly BreedingPack[];
  private readonly cardPack: CardGamePack | undefined;
  private readonly cardIds: IdGenerator;
  private readonly husbandryIds: IdGenerator;
  private current: GameState;

  private constructor(
    private readonly options: GameOptions,
    records: readonly AnswerRecord[],
  ) {
    const { theme, clock, log } = options;
    const seed = options.state?.rngState ?? options.seed ?? 1;
    this.env = { target: theme.profile, baseLang: theme.baseLang, items: theme.items };
    this.registry = new ExerciseRegistry()
      .register(createTranslateWord())
      .register(createArticlePicker())
      .register(createReadingComprehension())
      .register(createSentenceBuilder())
      .register(createGapFill())
      .register(createWordChoice())
      .register(createWordForm())
      .register(createTableFill())
      .register(createServiceOrder());
    this.loadedActivities = (options.activities ?? []).map((a) =>
      loadActivity(a, (id) => theme.items.get(itemId(id)) !== undefined),
    );
    this.breedingPacks = (options.breeding ?? []).map((b) => BreedingPackSchema.parse(b));
    this.cardPack = options.cardGame ? CardGamePackSchema.parse(options.cardGame) : undefined;
    this.model = LearnerModel.replay(records, {
      items: theme.items,
      scheduler: createFsrsScheduler(),
    });
    this.languageRng = createRng(seed ^ 0x5bd1e995);
    this.weakness = new WeaknessService({
      model: this.model,
      items: theme.items,
      clock,
      rng: this.languageRng,
    });
    // Ids must stay unique across sessions because the log persists.
    const session = clock.now().toString(36);
    this.commandIds = sequentialIds(`c${session}-`);
    this.drillIds = sequentialIds(`d${session}-`);
    this.activityIds = sequentialIds(`a${session}-`);
    this.husbandryIds = sequentialIds(`h${session}-`);
    this.cardIds = sequentialIds(`k${session}-`);
    this.engine = new LanguageEngine({
      env: this.env,
      registry: this.registry,
      log,
      model: this.model,
      clock,
      rng: this.languageRng,
      exerciseIds: sequentialIds(`x${session}-`),
      recordIds: sequentialIds(`r${session}-`),
    });
    this.balance = balanceOf(theme.pack);
    this.current =
      options.state ?? initializeUnlocks(createInitialState(theme, seed), this.simContext());
  }

  static async create(options: GameOptions): Promise<Game> {
    const records = await options.log.query();
    return new Game(options, records);
  }

  get theme(): LoadedTheme {
    return this.options.theme;
  }

  get state(): GameState {
    return this.current;
  }

  onChange(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------------------------------------------------------------- simulation

  dispatch(action: GameAction): ActionResult {
    return this.commit(applyAction(this.current, action, this.simContext()));
  }

  /**
   * Whether an action would succeed now, without doing it (null) or why not.
   * Run before a quiz, so the player isn't asked about something that can't happen.
   */
  check(action: GameAction): ActionError | null {
    const result = applyAction(this.current, action, this.simContext());
    return result.ok ? null : result.error;
  }

  /** An action given as a target-language command: its grade decides how well it's carried out. */
  dispatchCommand(action: GameAction, grade: SubmissionResult['grade']): ActionResult {
    return this.commit(
      applyCommand(this.current, action, languageOutcome(grade), this.simContext()),
    );
  }

  private commit(result: ActionResult): ActionResult {
    if (result.ok) {
      this.current = result.state;
      for (const listener of this.listeners) listener(result.state, result);
    }
    return result;
  }

  simContext(): SimContext {
    return {
      theme: this.theme,
      vocabMastery: (set) => this.vocabMastery(set),
      wordMastery: (ids) => this.wordMastery(ids),
      grammarSkill: (concept) => this.grammarSkill(concept),
      chooseItem: this.chooseItem,
      templateWeight: (t) => levelWeight(t.cefr, this.learnerLevel()),
      breeding: this.breedingPacks,
      ...(this.cardPack ? { cards: { pack: this.cardPack, economy: this.cardEconomy } } : {}),
    };
  }

  /**
   * The learner's rough CEFR level from mean word mastery. Events above it
   * become rarer, so texts stay mostly understandable (adaptive difficulty).
   */
  learnerLevel(): Cefr {
    const words = this.theme.items.words().map((w) => w.id);
    const m = this.model.masteryOf(words, this.options.clock.now());
    const measured: Cefr = m < 0.15 ? 'A1' : m < 0.4 ? 'A2' : m < 0.7 ? 'B1' : 'B2';
    return maxLevel(measured, this.options.minLevel ?? 'B1');
  }

  private readonly chooseItem: ItemChooser = (candidates, rng) => {
    const preferred = this.weakness.pickItemsForContext('event', 0.5, { candidates, limit: 3 });
    const sorted = [...preferred].sort();
    return rng.pick(sorted.length > 0 ? sorted : candidates);
  };

  // ---------------------------------------------------------------- learner

  vocabMastery(setId: string): number {
    return this.theme.setMastery(this.model, setId, this.options.clock.now());
  }

  itemMastery(id: ItemId): number {
    return this.model.mastery(id, this.options.clock.now());
  }

  /** Mean mastery (0..1) of these words; unseen ones count as 0. */
  wordMastery(ids: readonly ItemId[]): number {
    return this.model.masteryOf(ids, this.options.clock.now());
  }

  /**
   * Skill (0..1) in a grammar concept: the share of right answers, scaled
   * down until there are `GRAMMAR_SKILL_ANSWERS` of them, so a lucky answer or
   * two does not count as knowing it.
   */
  grammarSkill(concept: string): number {
    const s = this.weakness
      .getWeakestConcepts(500, { kinds: ['concept'], minAttempts: 1 })
      .find((c) => (c.concept ?? c.key) === concept);
    if (!s) return 0;
    return (1 - s.errorRate) * Math.min(1, s.attempts / GRAMMAR_SKILL_ANSWERS);
  }

  unlockProgress(): RuleStatus[] {
    const state = this.unlockState();
    return this.theme.pack.unlockRules.map((rule) => ruleStatus(rule, state));
  }

  /**
   * What still keeps an entity locked: the status of each rule (unlock rules
   * and research) that could open it. Empty if it is open already.
   */
  locksOf(kind: EntityKind, id: string): RuleStatus[] {
    if (this.unlockedList(kind).includes(id)) return [];
    const state = this.unlockState();
    return rulesFor(this.theme.pack, kind, id).map((rule) => ruleStatus(rule, state));
  }

  private unlockedList(kind: EntityKind): readonly string[] {
    const u = this.current.unlocked;
    return kind === 'structure'
      ? u.structures
      : kind === 'agent'
        ? u.agents
        : kind === 'furnishing'
          ? u.furnishings
          : u.skins;
  }

  /** Every research project: done, open (requirements met) and affordable, with its conditions. */
  researchStatus(): {
    readonly research: Research;
    readonly done: boolean;
    readonly open: boolean;
    readonly affordable: boolean;
    readonly status: RuleStatus;
  }[] {
    const state = this.current;
    const unlockState = this.unlockState();
    return this.theme.pack.research.map((r) => {
      const status = ruleStatus(
        { id: r.id, unlocks: r.unlocks, requires: r.requires },
        unlockState,
      );
      return {
        research: r,
        done: state.researched.includes(r.id),
        open: status.met,
        affordable: Object.entries(r.cost).every(([id, n]) => (state.resources[id] ?? 0) >= n),
        status,
      };
    });
  }

  private unlockState(): UnlockState {
    const state = this.current;
    return {
      vocabMastery: (set) => this.vocabMastery(set),
      wordMastery: (ids) => this.wordMastery(ids),
      grammarSkill: (concept) => this.grammarSkill(concept),
      resource: (id) => state.resources[id] ?? 0,
      structureCount: (id) => state.structures.filter((s) => s.defId === id).length,
      stars: () => state.bestStars,
      researched: (id) => state.researched.includes(id),
    };
  }

  /** Grades an answer, logs it and updates the learner model. */
  answer(
    exercise: Exercise,
    response: unknown,
    context: AnswerContext,
    responseTimeMs: number,
    hintsUsed = 0,
  ): Promise<SubmissionResult> {
    return this.engine.submit({ exercise, response, context, responseTimeMs, hintsUsed });
  }

  /** Marks the exercise's words as mastered: the learner says they know them. */
  async markMastered(exercise: Exercise, context: AnswerContext): Promise<AnswerRecord> {
    return this.engine.declareKnown(exercise, context);
  }

  // ---------------------------------------------------------------- minigames

  private get minigameConfig(): MinigameConfig {
    return this.options.minigame ?? DEFAULT_MINIGAME;
  }

  /**
   * Whether placing/feeding something named by `itemId` should ask a question:
   * not for words the learner already knows well, so routine building stays quick.
   */
  quizNeeded(itemId: ItemId): boolean {
    return this.itemMastery(itemId) < this.minigameConfig.skipMastery;
  }

  /**
   * A timed exercise about `itemId`, adapted to how well the learner knows it.
   * Rotates between recognition, article, spelling and (when a grammar drill can
   * feature the word) a sentence with a gap, never the same kind twice in a row.
   */
  planMinigame(itemId: ItemId): MinigamePlan | undefined {
    const config = this.minigameConfig;
    const difficulty = minigameDifficulty(this.itemMastery(itemId), config);
    const last = this.lastType.get(itemId);
    const drills = this.drillsFeaturing(itemId);
    const plan = (exercise: Exercise, factor = 1): MinigamePlan => {
      this.lastType.set(itemId, exercise.typeId);
      return {
        exercise,
        difficulty,
        timeLimitMs: factor * minigameTimeLimit(difficulty, config),
      };
    };
    if (drills.length > 0 && last !== GAP_FILL && this.languageRng.next() < config.drillShare) {
      const { drill, slot } = this.languageRng.pick(drills);
      const exercise = this.drillExercise(drill, { [slot]: itemId }, difficulty);
      return plan(exercise, exercise.typeId === GAP_FILL ? 1 : 2);
    }
    // Known words are produced (typed), not picked from a list, and their
    // forms (plural, cases, verb forms) are asked; well-known words mostly forms.
    const mastery = this.itemMastery(itemId);
    const known = mastery >= config.recognitionBelow;
    const formWeight = config.typeWeights[WORD_FORM] ?? 0;
    const weights = {
      ...config,
      typeWeights: {
        ...config.typeWeights,
        ...(known ? { [WORD_CHOICE]: 0 } : { [WORD_FORM]: 0 }),
        ...(mastery >= config.skipMastery ? { [WORD_FORM]: 3 * formWeight } : {}),
      },
    };
    const type = chooseExerciseType(
      itemId,
      this.env,
      this.registry,
      this.languageRng,
      weights,
      last,
    );
    return type ? plan(this.engine.createExercise(type, itemId, difficulty)) : undefined;
  }

  private readonly lastType = new Map<ItemId, ExerciseTypeId>();

  /**
   * The quiz for putting a furnishing into a habitat: a preposition sentence
   * ("Pflanz einen Baum ins Gehege der Affen!") naming the residents if there
   * are any. Unknown words always get one, known ones only sometimes, so
   * furnishing stays quick. Undefined: no quiz.
   */
  planPlacement(furnishingId: string, homeUid: string): MinigamePlan | undefined {
    const def = this.theme.furnishing(furnishingId);
    if (!def) return undefined;
    const config = this.minigameConfig;
    const needed = this.quizNeeded(def.itemId);
    if (!needed && this.languageRng.next() >= config.placementShare) return undefined;
    const resident = this.current.agents.find((a) => a.homeUid === homeUid);
    const animal = resident ? this.theme.agent(resident.defId)?.itemId : undefined;
    const sets = new Map(this.theme.pack.vocabSets.map((s) => [s.id, s]));
    const fitting = this.theme.pack.placements.filter((d) => {
      const thing = d.slots.thing;
      const slot = d.slots.animal;
      if (!thing || !slotCandidates(thing, sets).includes(def.itemId)) return false;
      if (slot === undefined) return animal === undefined;
      return animal !== undefined && slotCandidates(slot, sets).includes(animal);
    });
    if (fitting.length === 0) return needed ? this.planMinigame(def.itemId) : undefined;
    const drill = this.languageRng.pick(fitting);
    const difficulty = minigameDifficulty(this.itemMastery(def.itemId), config);
    const exercise = this.drillExercise(
      drill,
      { thing: def.itemId, ...(animal !== undefined ? { animal } : {}) },
      difficulty,
    );
    return { exercise, difficulty, timeLimitMs: minigameTimeLimit(difficulty, config) };
  }

  /** Gap-fill drills whose gap slot can hold the item. */
  private drillsFeaturing(itemId: ItemId): { drill: Drill; slot: string }[] {
    return this.theme.pack.drills.flatMap((drill) => {
      const source = drill.text[this.theme.targetLang] ?? '';
      const { gap } = splitGap(source);
      if (gap === undefined) return [];
      const slot = parseTemplate(gap).find((t) => t.kind === 'slot');
      if (slot?.kind !== 'slot') return [];
      const spec = drill.slots[slot.slot];
      const sets = new Map(this.theme.pack.vocabSets.map((s) => [s.id, s]));
      return spec && slotCandidates(spec, sets).includes(itemId)
        ? [{ drill, slot: slot.slot }]
        : [];
    });
  }

  /** The exercise for a grammar drill: gap-fill with a [gap], word tiles without. */
  drillExercise(drill: Drill, fixed: Bindings = {}, difficulty?: number): Exercise {
    const bindings = bindSlots(drill.slots, this.theme, this.languageRng, this.chooseItem, fixed);
    const d =
      difficulty ??
      minigameDifficulty(
        this.model.masteryOf(Object.values(bindings), this.options.clock.now()),
        this.minigameConfig,
      );
    const target = drill.text[this.theme.targetLang] ?? '';
    const base = drill.text[this.theme.baseLang];
    const note = drill.note?.[this.theme.baseLang];
    const why = drill.why
      ? Object.fromEntries(
          Object.entries(drill.why).flatMap(([choice, text]) => {
            const t = text[this.theme.baseLang];
            return t === undefined ? [] : [[choice, t]];
          }),
        )
      : undefined;
    if (splitGap(target).gap !== undefined) {
      return gapFillExercise(
        this.theme,
        {
          target,
          base,
          concept: drill.concept,
          ...(drill.code ? { code: drill.code } : {}),
          ...(note !== undefined ? { note } : {}),
          ...(why !== undefined ? { why } : {}),
        },
        bindings,
        this.languageRng,
        this.drillIds,
        d,
      );
    }
    return tileExercise(
      this.theme,
      { target, instruction: renderBase(this.theme, base, bindings), concepts: [drill.concept] },
      bindings,
      this.languageRng,
      this.drillIds,
      d,
    );
  }

  /**
   * A vocabulary session: due, weak and some new words, each as a minigame.
   * With `focus` (e.g. the words an unlock needs) it practises those words,
   * least known first, filled up with the usual picks.
   */
  academySession(count = 10, focus: readonly ItemId[] = []): MinigamePlan[] {
    const now = this.options.clock.now();
    const focused = [...new Set(focus)]
      .filter((id) => this.theme.items.get(id) !== undefined)
      .sort((a, b) => this.model.mastery(a, now) - this.model.mastery(b, now))
      .slice(0, count);
    const words = this.theme.items
      .words()
      .map((w) => w.id)
      .filter((id) => !focused.includes(id));
    const rest =
      focused.length >= count
        ? []
        : this.weakness.pickItemsForContext('academy', 0.5, {
            candidates: words,
            limit: count - focused.length,
          });
    return [...focused, ...rest].map((id) => this.planMinigame(id)).filter((p) => p !== undefined);
  }

  /**
   * A grammar session: drills at the learner's level, weighted towards the
   * concepts with the highest error rates, no drill twice, and `tables` form
   * tables to fill in among them.
   */
  grammarSession(count = 8, tables = 2): MinigamePlan[] {
    const tablePlans = this.pickTables(tables);
    const drills = this.drillPlans(count - tablePlans.length);
    // Tables go between the sentences, not all at the start.
    const out = [...drills];
    tablePlans.forEach((p, i) => out.splice(Math.min(out.length, 2 + i * 3), 0, p));
    return out;
  }

  /**
   * A table exercise (e.g. the definite article by case and gender) with more
   * blanks the better the learner does in its topic. Undefined if no topic has
   * a table with that id.
   */
  tablePlan(tableId: string, concept?: string): MinigamePlan | undefined {
    // A table can serve several topics (pronouns); concept says which one.
    const topic = (this.theme.profile.topics ?? []).find(
      (t) =>
        (concept === undefined || t.concept === concept) && t.tables?.some((x) => x.id === tableId),
    );
    const table = topic?.tables?.find((x) => x.id === tableId);
    if (!topic || !table) return undefined;
    const stats = this.grammarTopics().find((t) => t.topic === topic);
    const known = stats && stats.attempts > 0 ? 1 - stats.errorRate : 0;
    const difficulty = minigameDifficulty(known, this.minigameConfig);
    const exercise = tableFillExercise(
      table,
      topic.concept,
      this.theme.baseLang,
      this.languageRng,
      this.drillIds,
      difficulty,
    );
    const blanks = Object.keys(exercise.solution.answers).length;
    return { exercise, difficulty, timeLimitMs: blanks * 15_000 };
  }

  /**
   * The grammar topic the learner gets wrong most and can practise (it has
   * drills or tables): at least `minAttempts` answers and `minErrorRate` wrong.
   */
  weakSpot(
    minAttempts = 4,
    minErrorRate = 0.25,
  ):
    | { readonly topic: GrammarTopic; readonly attempts: number; readonly errorRate: number }
    | undefined {
    return this.grammarTopics()
      .filter(
        (t) =>
          t.attempts >= minAttempts &&
          t.errorRate >= minErrorRate &&
          this.canPractise(t.topic.concept),
      )
      .sort((a, b) => b.errorRate - a.errorRate)[0];
  }

  /** Whether a concept has drills or tables to practise it with. */
  canPractise(concept: string): boolean {
    return (
      this.theme.pack.drills.some((d) => d.concept === concept) ||
      (topicOf(this.theme.profile, concept)?.tables?.length ?? 0) > 0
    );
  }

  /**
   * A session on one grammar concept: its drills (each once, any level) and
   * one of its tables, the table in the middle. Empty if there is nothing to
   * practise it with.
   */
  focusSession(concept: string, count = 6): MinigamePlan[] {
    const tables = topicOf(this.theme.profile, concept)?.tables ?? [];
    const drills = this.languageRng.shuffle(
      this.theme.pack.drills.filter((d) => d.concept === concept),
    );
    const tableCount = Math.min(tables.length, drills.length === 0 ? 2 : 1);
    const plans: MinigamePlan[] = drills.slice(0, count - tableCount).map((drill) => {
      const exercise = this.drillExercise(drill);
      return {
        exercise,
        difficulty: exercise.difficulty,
        timeLimitMs:
          (exercise.typeId === GAP_FILL ? 1 : 2) *
          minigameTimeLimit(exercise.difficulty, this.minigameConfig),
      };
    });
    for (const table of this.languageRng.shuffle([...tables]).slice(0, tableCount)) {
      const plan = this.tablePlan(table.id, concept);
      if (plan) plans.splice(Math.ceil(plans.length / 2), 0, plan);
    }
    return plans;
  }

  /** Tables from topics at or below the learner's level, weak topics more likely. */
  private pickTables(count: number): MinigamePlan[] {
    const level = this.learnerLevel();
    let pool = this.grammarTopics().flatMap((t) =>
      cefrRank(t.topic.level) <= cefrRank(level)
        ? (t.topic.tables ?? []).map((table) => ({
            id: table.id,
            concept: t.topic.concept,
            weight: 1 + 3 * (t.met ? t.errorRate : 0.3),
          }))
        : [],
    );
    const plans: MinigamePlan[] = [];
    while (plans.length < count && pool.length > 0) {
      const total = pool.reduce((s, x) => s + x.weight, 0);
      let roll = this.languageRng.next() * total;
      const pick = pool.find((x) => (roll -= x.weight) < 0) ?? pool[pool.length - 1];
      if (!pick) break;
      // The same table under two topics is still one table.
      pool = pool.filter((x) => x.id !== pick.id);
      const plan = this.tablePlan(pick.id, pick.concept);
      if (plan) plans.push(plan);
    }
    return plans;
  }

  private drillPlans(count: number): MinigamePlan[] {
    const level = this.learnerLevel();
    const errorRate = new Map(
      this.weakness
        .getWeakestConcepts(50, { kinds: ['concept'] })
        .map((c) => [c.concept ?? c.key, c.errorRate]),
    );
    let pool = [...this.theme.pack.drills];
    const plans: MinigamePlan[] = [];
    const weight = (d: Drill): number =>
      levelWeight(d.cefr, level) * (1 + 3 * (errorRate.get(d.concept) ?? 0.3));
    while (plans.length < count && pool.length > 0) {
      const total = pool.reduce((s, d) => s + weight(d), 0);
      let roll = this.languageRng.next() * total;
      const drill = pool.find((d) => (roll -= weight(d)) < 0) ?? pool[pool.length - 1];
      if (!drill) break;
      pool = pool.filter((d) => d !== drill);
      const exercise = this.drillExercise(drill);
      plans.push({
        exercise,
        difficulty: exercise.difficulty,
        timeLimitMs:
          (exercise.typeId === GAP_FILL ? 1 : 2) *
          minigameTimeLimit(exercise.difficulty, this.minigameConfig),
      });
    }
    return plans;
  }

  /**
   * The language's grammar topics with how often each was assessed and its
   * error rate (smoothed; 0.2-ish before any data). `met` once assessed at all.
   */
  grammarTopics(): {
    readonly topic: GrammarTopic;
    readonly attempts: number;
    readonly errorRate: number;
    readonly met: boolean;
  }[] {
    const stats = new Map(
      this.weakness
        .getWeakestConcepts(500, { kinds: ['concept'], minAttempts: 1 })
        .map((c) => [c.concept ?? c.key, c]),
    );
    return (this.theme.profile.topics ?? []).map((topic) => {
      const s = stats.get(topic.concept);
      return {
        topic,
        attempts: s?.attempts ?? 0,
        errorRate: s?.errorRate ?? 0,
        met: (s?.attempts ?? 0) > 0,
      };
    });
  }

  // ---------------------------------------------------------------- commands

  /** Orders the player could give right now, as word-tile sentences. */
  commandOptions(): CommandOption[] {
    return commandOptions(this.current, this.theme, this.learnerLevel(), this.balance.dayTicks);
  }

  /** The word-tile exercise for a command, harder for well-known target words. */
  planCommand(option: CommandOption): MinigamePlan & { exercise: SentenceBuilderExercise } {
    const config = this.options.minigame ?? DEFAULT_MINIGAME;
    const difficulty = minigameDifficulty(this.itemMastery(option.targetItem), config);
    const exercise = commandExercise(
      option,
      this.theme,
      this.languageRng,
      this.commandIds,
      difficulty,
    );
    // Sentences take longer than single words.
    return { exercise, difficulty, timeLimitMs: 2 * minigameTimeLimit(difficulty, config) };
  }

  /**
   * Grades the arranged tiles (context `command`) and hands the action to the
   * simulation: correct → now, minor slip → delayed, major → misunderstood.
   */
  async giveCommand(
    option: CommandOption,
    exercise: SentenceBuilderExercise,
    tiles: readonly string[],
    responseTimeMs: number,
  ): Promise<{ submission: SubmissionResult; action: ActionResult | undefined }> {
    const submission = await this.answer(exercise, tiles, 'command', responseTimeMs);
    const action = commandStillPossible(option, this.current, this.theme)
      ? this.dispatchCommand(option.action, submission.grade)
      : undefined;
    return { submission, action };
  }

  // ---------------------------------------------------------------- the day

  /** Today's index (0-based). */
  get day(): number {
    return Math.floor(this.current.tick / this.balance.dayTicks);
  }

  /** Whether today's morning briefing hasn't been finished: time should wait for it. */
  briefingDue(): boolean {
    return this.current.briefedDay < this.day;
  }

  /**
   * The morning report, the director's goal and how much the keepers can do
   * today. Read-only: goals are set at dawn (and by `planDay` for a new or
   * loaded game).
   */
  briefing(): Briefing {
    const capacity = workCapacity(this.current, this.theme);
    return {
      day: this.day,
      lines: briefingLines(this.current, this.theme),
      goal: goalView(this.current, this.theme),
      work: { used: this.current.workToday, capacity },
    };
  }

  /** Ends the briefing; time runs again. */
  startDay(): ActionResult {
    return this.dispatch({ type: 'startDay' });
  }

  /** Open visitor questions, each answerable from the current map. */
  questions(): QuestionView[] {
    return this.current.questions
      .map((q) => questionView(this.current, this.theme, q))
      .filter((v) => v !== undefined);
  }

  /** The answer as word tiles; wrong direction words are among them. */
  questionExercise(view: QuestionView): SentenceBuilderExercise {
    const difficulty = minigameDifficulty(
      this.model.masteryOf(Object.values(view.bindings), this.options.clock.now()),
      this.minigameConfig,
    );
    return tileExercise(
      this.theme,
      {
        target: view.answerTemplate,
        instruction: view.ask.text,
        wrongWords: view.wrongWords,
      },
      view.bindings,
      this.languageRng,
      this.drillIds,
      difficulty,
    );
  }

  /** Grades the answer (context `event`); the visitor is pleased, or sent the wrong way. */
  async answerQuestion(
    view: QuestionView,
    exercise: SentenceBuilderExercise,
    tiles: readonly string[],
    responseTimeMs: number,
  ): Promise<{ submission: SubmissionResult; action: ActionResult }> {
    const submission = await this.answer(exercise, tiles, 'event', responseTimeMs);
    const action = this.dispatch({
      type: 'answerQuestion',
      uid: view.uid,
      language: languageOutcome(submission.grade),
    });
    return { submission, action };
  }

  // ---------------------------------------------------------------- events

  /**
   * Choosing a reaction is a reading-comprehension answer. If it fits and the
   * pack has it in the target language, the player then says it (word tiles,
   * see `completeReaction`); otherwise it takes effect now.
   */
  async chooseReaction(
    eventUid: string,
    reactionId: string,
    responseTimeMs: number,
  ): Promise<{
    submission: SubmissionResult;
    instance: EventInstance;
    reply?: SentenceBuilderExercise;
    action?: ActionResult;
  }> {
    const event = this.current.events.find((e) => e.uid === eventUid && e.status === 'open');
    if (!event) throw new Error(`event "${eventUid}" is not open`);
    const instance = this.theme.instantiateEvent(event.templateId, event.bindings);
    const exercise = comprehensionExercise(instance, `${event.uid}-${reactionId}`);
    const submission = await this.answer(exercise, reactionId, 'event', responseTimeMs);
    const reaction = instance.reactions.find((r) => r.id === reactionId);
    if (
      reaction?.appropriate &&
      reaction.targetSource !== undefined &&
      sentenceWords(reaction.targetLabel ?? '').length >= 3
    ) {
      const difficulty = minigameDifficulty(
        this.model.masteryOf(instance.itemIds, this.options.clock.now()),
        this.minigameConfig,
      );
      const reply = tileExercise(
        this.theme,
        { target: reaction.targetSource, instruction: reaction.label },
        event.bindings,
        this.languageRng,
        this.drillIds,
        difficulty,
      );
      return { submission, instance, reply };
    }
    const action = this.dispatch({ type: 'react', eventUid, reactionId });
    return { submission, instance, action };
  }

  /** Grades the spoken reply; how well it was said decides how well it works. */
  async completeReaction(
    eventUid: string,
    reactionId: string,
    reply: SentenceBuilderExercise,
    tiles: readonly string[],
    responseTimeMs: number,
  ): Promise<{ submission: SubmissionResult; action: ActionResult }> {
    const submission = await this.answer(reply, tiles, 'event', responseTimeMs);
    const action = this.dispatch({
      type: 'react',
      eventUid,
      reactionId,
      language: languageOutcome(submission.grade),
    });
    return { submission, action };
  }

  openEvents(): OpenEvent[] {
    return this.current.events
      .filter((e) => e.status === 'open')
      .map((event) => ({
        event,
        instance: this.theme.instantiateEvent(event.templateId, event.bindings),
      }));
  }

  /** Reacting to an event is a reading-comprehension answer and a game action. */
  async react(
    eventUid: string,
    reactionId: string,
    responseTimeMs: number,
  ): Promise<ReactionResult> {
    const event = this.current.events.find((e) => e.uid === eventUid && e.status === 'open');
    if (!event) throw new Error(`event "${eventUid}" is not open`);
    const instance = this.theme.instantiateEvent(event.templateId, event.bindings);
    const exercise = comprehensionExercise(instance, `${event.uid}-${reactionId}`);
    const submission = await this.answer(exercise, reactionId, 'event', responseTimeMs);
    const action = this.dispatch({ type: 'react', eventUid, reactionId });
    return { submission, action, instance };
  }

  // ---------------------------------------------------------------- activities

  activities(): readonly LoadedActivity[] {
    return this.loadedActivities;
  }

  activity(id: string): LoadedActivity | undefined {
    return this.loadedActivities.find((a) => a.pack.id === id);
  }

  /** The activity a structure of this kind hosts, if any. */
  activityFor(structureDefId: string): LoadedActivity | undefined {
    return this.loadedActivities.find((a) => a.pack.hosts.includes(structureDefId));
  }

  activityProgress(id: string): ActivityProgress {
    return this.current.activities[id] ?? NO_PROGRESS;
  }

  private activityWorld(id: string): ActivityWorld {
    const state = this.current;
    return {
      reputation: this.activityProgress(id).reputation,
      researched: (r) => state.researched.includes(r),
      built: (defId) => state.structures.some((s) => s.defId === defId && s.site === undefined),
      stars: state.bestStars,
    };
  }

  /** Part ids the player can use now at this activity. */
  availableParts(id: string): ReadonlySet<string> {
    const activity = this.activity(id);
    return activity ? availableParts(activity, this.activityWorld(id)) : new Set();
  }

  /** The order level that suits the learner: their level, kept between A2 and B2. */
  activityLevel(): Cefr {
    const level = this.learnerLevel();
    return level === 'A1' ? 'A2' : level;
  }

  /**
   * A new order at `level` (default: the learner's), preferring templates that
   * practise weak grammar. `avoid`: template ids served lately.
   */
  newOrder(id: string, level?: Cefr, avoid: readonly string[] = []): Order | undefined {
    const activity = this.activity(id);
    if (!activity) return undefined;
    const available = this.availableParts(id);
    const failed: string[] = [];
    // Templates at the level first; if none can be served yet, the level below.
    for (const at of CEFR_ORDER.slice(
      0,
      CEFR_ORDER.indexOf(level ?? this.activityLevel()) + 1,
    ).reverse()) {
      for (let tries = activity.pack.templates.length; tries > 0; tries--) {
        const template = chooseTemplate(activity, {
          level: at,
          skill: (c) => this.grammarSkill(c),
          rng: this.languageRng,
          avoid: [...avoid, ...failed],
        });
        if (!template || failed.includes(template.id)) break;
        const order = generateOrder(activity, template, available, this.languageRng);
        if (order) return order;
        failed.push(template.id);
      }
    }
    return undefined;
  }

  /**
   * An order is done: graded (its words and concepts, context `activity`) and
   * the activity's reputation grows. Reports parts that became available.
   */
  async serveOrder(
    order: Order,
    outcome: ServiceOutcome,
    responseTimeMs: number,
  ): Promise<ServeResult> {
    const before = this.availableParts(order.activityId);
    const exercise = orderExercise(order, this.activityIds());
    const submission = await this.answer(
      exercise,
      outcome,
      'activity',
      responseTimeMs,
      outcome.help ? 1 : 0,
    );
    const action = this.dispatch({
      type: 'serve',
      activity: order.activityId,
      points: servicePoints(outcome),
    });
    const after = this.availableParts(order.activityId);
    const unlocked =
      this.activity(order.activityId)?.pack.parts.filter(
        (p) => after.has(p.id) && !before.has(p.id),
      ) ?? [];
    return { submission, action, unlocked };
  }

  // ---------------------------------------------------------------- breeding

  /** The breeding pack of a species, if it is bred for colours. */
  breeding(species: string): BreedingPack | undefined {
    return this.breedingPacks.find((b) => b.species === species);
  }

  /**
   * The sentence for something the player wants done with the animals, in a
   * phrasing that suits the learner (unlearnt ones first). Undefined if no
   * phrasing fits (e.g. an odds question for a pair with nothing to ask).
   */
  husbandryOrder(species: string, request: HusbandryRequest): HusbandryOrder | undefined {
    const pack = this.breeding(species);
    if (!pack) return undefined;
    return husbandryOrder(
      {
        state: this.current,
        theme: this.theme,
        pack,
        level: this.activityLevel(),
        rng: this.languageRng,
      },
      request,
    );
  }

  /** The word-tile exercise for an order, harder for well-known words. */
  planHusbandry(order: HusbandryOrder): MinigamePlan & { exercise: SentenceBuilderExercise } {
    const config = this.minigameConfig;
    const words = Object.values(order.bindings);
    const species = this.theme.agent(order.species)?.itemId;
    const mastery =
      words.length > 0
        ? this.wordMastery(words)
        : species === undefined
          ? 0
          : this.itemMastery(species);
    const difficulty = minigameDifficulty(mastery, config);
    const exercise = husbandryExercise(
      this.theme,
      order,
      this.languageRng,
      this.husbandryIds,
      difficulty,
    );
    return { exercise, difficulty, timeLimitMs: 3 * minigameTimeLimit(difficulty, config) };
  }

  /**
   * Grades the sentence (context `command`); the keepers then do it: now,
   * later after a slip, or not at all if misunderstood.
   */
  async giveHusbandry(
    order: HusbandryOrder,
    exercise: SentenceBuilderExercise,
    tiles: readonly string[],
    responseTimeMs: number,
  ): Promise<{ submission: SubmissionResult; action: ActionResult }> {
    const submission = await this.answer(exercise, tiles, 'command', responseTimeMs);
    const action = this.dispatchCommand(order.action, submission.grade);
    return { submission, action };
  }

  // ---------------------------------------------------------------- card game

  /** The card game, if the theme has one. */
  cardGame(): CardGamePack | undefined {
    return this.cardPack;
  }

  get cardEconomy(): CardEconomy {
    return this.options.cardEconomy ?? DEFAULT_CARD_ECONOMY;
  }

  /** Money a game costs now (more as the zoo owns more land). */
  cardFee(): number {
    return entryFee(this.current.land?.length ?? 0, this.cardEconomy);
  }

  /** Whether the next finished game is the first of the day (it pays a bonus). */
  cardFirstToday(): boolean {
    return this.current.cards.lastDay < Math.floor(this.current.tick / this.balance.dayTicks);
  }

  /** What a finished dungeon pays. */
  cardReward(
    dungeon: DungeonState,
    context: { streaks: number; learntBefore: number; learntAfter: number },
  ): GameReward {
    return gameReward(dungeon, { ...context, firstToday: this.cardFirstToday() }, this.cardEconomy);
  }

  /** Ends the running game: its Jetons are paid in. */
  finishCards(
    dungeon: DungeonState,
    context: { streaks: number; learntBefore: number; learntAfter: number },
  ): { reward: GameReward; action: ActionResult } {
    const reward = this.cardReward(dungeon, context);
    const action = this.dispatch({
      type: 'cardsEnd',
      jetons: reward.jetons,
      won: dungeon.status === 'won',
    });
    return { reward, action };
  }

  /**
   * An exercise for a theme word in the card game: a choice in either
   * direction, else typing it (or saying whether one knew it: the response is
   * then the solution or nothing).
   */
  cardWordExercise(
    id: ItemId,
    mode: 'choose' | 'type' | 'self',
    direction: 'toTarget' | 'fromTarget',
  ): Exercise | undefined {
    const item = this.theme.items.get(id);
    if (item?.kind !== 'word') return undefined;
    if (mode === 'choose') {
      return appChoiceExercise(item, direction, this.env, this.languageRng, this.cardIds);
    }
    return this.registry.require(TRANSLATE_WORD).generate(item, {
      env: this.env,
      rng: this.languageRng,
      difficulty: 0.6,
      newId: this.cardIds,
    });
  }

  /** Grades and logs a theme word answered in the card game (it counts for the zoo). */
  answerCardWord(
    exercise: Exercise,
    response: string,
    responseTimeMs: number,
  ): Promise<SubmissionResult> {
    return this.answer(exercise, response, 'cards', responseTimeMs);
  }

  /** The sentence that activates a boost, at the learner's level (varied). */
  boostOrder(prizeId: string): BoostOrder | undefined {
    const prize = this.cardPack?.prizes.find((p) => p.id === prizeId);
    if (!prize || prize.phrasings.length === 0) return undefined;
    const level = this.activityLevel();
    const weights = prize.phrasings.map((p) => levelWeight(p.level, level));
    let roll = this.languageRng.next() * weights.reduce((s, w) => s + w, 0);
    const phrasing =
      prize.phrasings.find((_, i) => (roll -= weights[i] ?? 0) < 0) ?? prize.phrasings[0];
    return phrasing ? { prize, phrasing } : undefined;
  }

  planBoost(order: BoostOrder): MinigamePlan & { exercise: SentenceBuilderExercise } {
    const config = this.minigameConfig;
    const difficulty = minigameDifficulty(0.5, config);
    const exercise = tileExercise(
      this.theme,
      {
        target: order.phrasing.text,
        instruction: order.phrasing.en,
        extraDistractors: order.phrasing.slips,
        concepts: order.phrasing.concepts as ConceptId[],
      },
      {},
      this.languageRng,
      this.cardIds,
      difficulty,
    );
    return { exercise, difficulty, timeLimitMs: 3 * minigameTimeLimit(difficulty, config) };
  }

  /** Grades the boost's sentence; the boost then works (now, later after a slip, or not). */
  async giveBoost(
    order: BoostOrder,
    exercise: SentenceBuilderExercise,
    tiles: readonly string[],
    responseTimeMs: number,
    target?: string,
  ): Promise<{ submission: SubmissionResult; action: ActionResult }> {
    const submission = await this.answer(exercise, tiles, 'command', responseTimeMs);
    const action = this.dispatchCommand(
      { type: 'useBoost', prize: order.prize.id, ...(target !== undefined ? { target } : {}) },
      submission.grade,
    );
    return { submission, action };
  }
}

/** Answers in a grammar concept before its skill counts in full (`Game.grammarSkill`). */
const GRAMMAR_SKILL_ANSWERS = 6;

const CEFR_ORDER: readonly Cefr[] = ['A1', 'A2', 'B1', 'B2'];

const maxLevel = (a: Cefr, b: Cefr): Cefr =>
  CEFR_ORDER.indexOf(a) >= CEFR_ORDER.indexOf(b) ? a : b;
