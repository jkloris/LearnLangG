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
import type { Cefr } from '../language/items.js';
import { LanguageEngine, type SubmissionResult } from '../engine/language-engine.js';
import type { AnswerLog } from '../learner/answer-log.js';
import type { AnswerContext, AnswerRecord } from '../learner/answer-record.js';
import { LearnerModel } from '../learner/learner-model.js';
import { createFsrsScheduler } from '../learner/scheduler.js';
import { WeaknessService } from '../learner/weakness-service.js';
import type { EventInstance, LoadedTheme } from '../theme/loaded-theme.js';
import { ruleStatus, type RuleStatus } from '../theme/unlocks.js';
import { balanceOf, type Balance } from './balance.js';
import {
  commandExercise,
  commandOptions,
  commandStillPossible,
  type CommandOption,
} from './commands.js';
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
  type ActionResult,
  type SimContext,
} from './rules.js';
import { createInitialState, type ActiveEvent, type GameAction, type GameState } from './state.js';

export interface GameOptions {
  readonly theme: LoadedTheme;
  readonly clock: Clock;
  /** The answer log is the learner's source of truth; the model is replayed from it. */
  readonly log: AnswerLog;
  /** A saved game, or omit for a new one. */
  readonly state?: GameState;
  readonly seed?: number;
  readonly minigame?: MinigameConfig;
}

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
  private readonly listeners = new Set<StateListener>();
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
      .register(createSentenceBuilder());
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
      chooseItem: this.chooseItem,
      templateWeight: (t) => levelWeight(t.cefr, this.learnerLevel()),
    };
  }

  /**
   * The learner's rough CEFR level from mean word mastery. Events above it
   * become rarer, so texts stay mostly understandable (adaptive difficulty).
   */
  learnerLevel(): Cefr {
    const words = this.theme.items.words().map((w) => w.id);
    const m = this.model.masteryOf(words, this.options.clock.now());
    return m < 0.15 ? 'A1' : m < 0.4 ? 'A2' : m < 0.7 ? 'B1' : 'B2';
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

  unlockProgress(): RuleStatus[] {
    const state = this.current;
    return this.theme.pack.unlockRules.map((rule) =>
      ruleStatus(rule, {
        vocabMastery: (set) => this.vocabMastery(set),
        resource: (id) => state.resources[id] ?? 0,
        structureCount: (id) => state.structures.filter((s) => s.defId === id).length,
      }),
    );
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

  // ---------------------------------------------------------------- minigames

  /** A timed exercise about `itemId`, adapted to how well the learner knows it. */
  planMinigame(itemId: ItemId): MinigamePlan | undefined {
    const config = this.options.minigame ?? DEFAULT_MINIGAME;
    const type = chooseExerciseType(itemId, this.env, this.registry, this.languageRng, config);
    if (!type) return undefined;
    const difficulty = minigameDifficulty(this.itemMastery(itemId), config);
    return {
      exercise: this.engine.createExercise(type, itemId, difficulty),
      difficulty,
      timeLimitMs: minigameTimeLimit(difficulty, config),
    };
  }

  /** A drill session: due, weak and some new words, each as a minigame. */
  academySession(count = 10): MinigamePlan[] {
    const words = this.theme.items.words().map((w) => w.id);
    const ids = this.weakness.pickItemsForContext('academy', 0.5, {
      candidates: words,
      limit: count,
    });
    return ids.map((id) => this.planMinigame(id)).filter((p) => p !== undefined);
  }

  // ---------------------------------------------------------------- commands

  /** Orders the player could give right now, as word-tile sentences. */
  commandOptions(): CommandOption[] {
    return commandOptions(this.current, this.theme);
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

  // ---------------------------------------------------------------- events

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
}

const CEFR_ORDER: readonly Cefr[] = ['A1', 'A2', 'B1', 'B2'];

/** Templates at or below the learner's level: full weight; one above: rarer; more: rare. */
export function levelWeight(template: Cefr, learner: Cefr): number {
  const gap = CEFR_ORDER.indexOf(template) - CEFR_ORDER.indexOf(learner);
  return gap <= 0 ? 1 : gap === 1 ? 0.35 : 0.1;
}
