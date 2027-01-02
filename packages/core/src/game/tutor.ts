import type { Clock } from '../shared/clock.js';
import { createRng, type Rng } from '../shared/rng.js';
import { sequentialIds, type IdGenerator } from '../shared/ids.js';
import {
  ExerciseRegistry,
  type AnyExerciseType,
  type Exercise,
  type LanguageEnv,
} from '../language/exercise.js';
import type { ConceptId, ExerciseTypeId, ItemId } from '../language/ids.js';
import { createArticlePicker } from '../exercises/article-picker.js';
import { createReadingComprehension } from '../exercises/reading-comprehension.js';
import { createSentenceBuilder } from '../exercises/sentence-builder.js';
import { createTranslateWord } from '../exercises/translate-word.js';
import { createGapFill, GAP_FILL } from '../exercises/gap-fill.js';
import { createWordChoice, WORD_CHOICE } from '../exercises/word-choice.js';
import { createWordForm, WORD_FORM } from '../exercises/word-form.js';
import { createTableFill, tableFillExercise } from '../exercises/table-fill.js';
import { cefrRank, type Cefr } from '../language/items.js';
import { LanguageEngine, type SubmissionResult } from '../engine/language-engine.js';
import type { AnswerLog } from '../learner/answer-log.js';
import type { AnswerContext, AnswerRecord } from '../learner/answer-record.js';
import { GameEvidence } from '../learner/evidence.js';
import { LearnerModel } from '../learner/learner-model.js';
import { createFsrsScheduler } from '../learner/scheduler.js';
import { WeaknessService } from '../learner/weakness-service.js';
import type { LoadedTheme, MasterySource } from '../theme/loaded-theme.js';
import type { Drill } from '../theme/theme-pack.js';
import { splitGap } from '../theme/sentence.js';
import { parseTemplate } from '../theme/template.js';
import { slotCandidates } from '../theme/validate.js';
import type { GradeResult } from '../language/grading.js';
import { topicOf, type GrammarTopic } from '../language/profile.js';
import { levelWeight } from './commands.js';
import type { ItemChooser } from './events.js';
import {
  chooseExerciseType,
  DEFAULT_MINIGAME,
  minigameDifficulty,
  minigameTimeLimit,
  type MinigameConfig,
  type MinigamePlan,
} from './minigame.js';
import {
  bindSlots,
  gapFillExercise,
  renderBase,
  tileExercise,
  type Bindings,
} from './sentences.js';

export interface TutorOptions {
  readonly theme: LoadedTheme;
  readonly clock: Clock;
  readonly log: AnswerLog;
  /** The game these answers are given in; every new record is tagged with it. */
  readonly game: string;
  readonly seed: number;
  readonly minigame?: MinigameConfig;
  /** The lowest level content is aimed at, whatever the measured mastery. */
  readonly minLevel?: Cefr;
  /** Exercise types beyond the common ones (e.g. a game's own orders). */
  readonly extraTypes?: readonly AnyExerciseType[];
}

/** Answers in a grammar concept before its skill counts in full (`grammarSkill`). */
export const GRAMMAR_SKILL_ANSWERS = 6;

const CEFR_ORDER: readonly Cefr[] = ['A1', 'A2', 'B1', 'B2'];

export const maxLevel = (a: Cefr, b: Cefr): Cefr =>
  CEFR_ORDER.indexOf(a) >= CEFR_ORDER.indexOf(b) ? a : b;

/** Whether practising some words helps now, and how far they are from a mark. */
export interface WordGrowth {
  /** Words whose mastery really grows with a right answer now. */
  readonly grows: number;
  /** Words that gain only a little more today. */
  readonly little: number;
  /** Words with nothing more to gain before `growsAt`. */
  readonly later: number;
  readonly growsAt: number;
  /** Days of daily practice until they average the mark (undefined: a long way). */
  readonly days: number | undefined;
}

/**
 * The language half of a game: exercises, grading, the learner model replayed
 * from the whole answer log, the weakness service, and Academy sessions. Each
 * game (zoo, castle) has one, over the same log, so knowledge is shared;
 * `proven*` counts only what was shown in this game, for its unlocks.
 */
export class Tutor {
  readonly env: LanguageEnv;
  readonly registry: ExerciseRegistry;
  readonly model: LearnerModel;
  readonly weakness: WeaknessService;
  readonly evidence: GameEvidence;
  readonly rng: Rng;
  readonly drillIds: IdGenerator;
  /** Unique per session: ids must stay unique because the log persists. */
  readonly session: string;
  private readonly engine: LanguageEngine;
  private readonly provenSource: MasterySource;
  private readonly lastType = new Map<ItemId, ExerciseTypeId>();

  private constructor(
    private readonly options: TutorOptions,
    records: readonly AnswerRecord[],
  ) {
    const { theme, clock, log } = options;
    this.env = { target: theme.profile, baseLang: theme.baseLang, items: theme.items };
    this.registry = new ExerciseRegistry()
      .register(createTranslateWord())
      .register(createArticlePicker())
      .register(createReadingComprehension())
      .register(createSentenceBuilder())
      .register(createGapFill())
      .register(createWordChoice())
      .register(createWordForm())
      .register(createTableFill());
    for (const type of options.extraTypes ?? []) this.registry.register(type);
    this.model = LearnerModel.replay(records, {
      items: theme.items,
      scheduler: createFsrsScheduler(),
    });
    this.evidence = GameEvidence.replay(options.game, records);
    this.provenSource = this.evidence.masterySource(this.model);
    this.rng = createRng(options.seed ^ 0x5bd1e995);
    this.weakness = new WeaknessService({
      model: this.model,
      items: theme.items,
      clock,
      rng: this.rng,
    });
    this.session = clock.now().toString(36);
    this.drillIds = sequentialIds(`d${this.session}-`);
    this.engine = new LanguageEngine({
      env: this.env,
      registry: this.registry,
      log,
      model: this.model,
      clock,
      rng: this.rng,
      exerciseIds: sequentialIds(`x${this.session}-`),
      recordIds: sequentialIds(`r${this.session}-`),
      game: options.game,
    });
  }

  /** Replays the whole log (every game's answers) into a fresh tutor. */
  static async create(options: TutorOptions): Promise<Tutor> {
    return Tutor.fromRecords(options, await options.log.query());
  }

  static fromRecords(options: TutorOptions, records: readonly AnswerRecord[]): Tutor {
    return new Tutor(options, records);
  }

  get theme(): LoadedTheme {
    return this.options.theme;
  }

  get clock(): Clock {
    return this.options.clock;
  }

  get game(): string {
    return this.options.game;
  }

  get minigameConfig(): MinigameConfig {
    return this.options.minigame ?? DEFAULT_MINIGAME;
  }

  /** New ids for exercises a game builds itself (orders, battle questions …). */
  ids(prefix: string): IdGenerator {
    return sequentialIds(`${prefix}${this.session}-`);
  }

  // ---------------------------------------------------------------- knowledge

  /**
   * The learner's rough CEFR level from mean word mastery. Texts above it
   * become rarer, so they stay mostly understandable (adaptive difficulty).
   */
  learnerLevel(): Cefr {
    const words = this.theme.items.words().map((w) => w.id);
    const m = this.model.masteryOf(words, this.options.clock.now());
    const measured: Cefr = m < 0.15 ? 'A1' : m < 0.4 ? 'A2' : m < 0.7 ? 'B1' : 'B2';
    return maxLevel(measured, this.options.minLevel ?? 'B1');
  }

  readonly chooseItem: ItemChooser = (candidates, rng) => {
    const preferred = this.weakness.pickItemsForContext('event', 0.5, { candidates, limit: 3 });
    const sorted = [...preferred].sort();
    return rng.pick(sorted.length > 0 ? sorted : candidates);
  };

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

  /** Whether practising these words helps now, and the days to an average of `min`. */
  growth(ids: readonly ItemId[], min: number): WordGrowth {
    const now = this.options.clock.now();
    const count = { grows: 0, little: 0, later: 0, full: 0 };
    let growsAt = now;
    for (const id of new Set(ids)) {
      const o = this.model.outlook(id, now);
      count[o.kind]++;
      growsAt = Math.max(growsAt, o.growsAt);
    }
    return { ...count, growsAt, days: this.model.daysToReach(ids, min, now) };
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

  // ------------------------------------------------- what counts for unlocks

  /** Vocab-set mastery counting only words shown in this game. */
  provenVocabMastery(setId: string): number {
    return this.theme.setMastery(this.provenSource, setId, this.options.clock.now());
  }

  /** Mean mastery of these words, counting only words shown in this game. */
  provenWordMastery(ids: readonly ItemId[]): number {
    return this.provenSource.masteryOf(ids, this.options.clock.now());
  }

  /** Grammar skill, once the concept was answered in this game a few times. */
  provenGrammarSkill(concept: string): number {
    return this.evidence.shownConcept(concept as ConceptId) ? this.grammarSkill(concept) : 0;
  }

  /** Words of `ids` known from another game but not yet answered here. */
  unproven(ids: readonly ItemId[]): ItemId[] {
    const now = this.options.clock.now();
    return this.evidence.unshown(ids).filter((id) => this.model.mastery(id, now) > 0);
  }

  // ---------------------------------------------------------------- answers

  /** Grades an answer, logs it and updates the learner model. */
  async answer(
    exercise: Exercise,
    response: unknown,
    context: AnswerContext,
    responseTimeMs: number,
    hintsUsed = 0,
  ): Promise<SubmissionResult> {
    const result = await this.engine.submit({
      exercise,
      response,
      context,
      responseTimeMs,
      hintsUsed,
    });
    this.evidence.apply(result.record);
    return result;
  }

  /** Grades a free-training answer: it counts for nothing, so mistakes cost nothing. */
  rehearse(exercise: Exercise, response: unknown): GradeResult {
    return this.engine.grade(exercise, response);
  }

  /** Marks the exercise's words as mastered: the learner says they know them. */
  async markMastered(exercise: Exercise, context: AnswerContext): Promise<AnswerRecord> {
    const record = await this.engine.declareKnown(exercise, context);
    this.evidence.apply(record);
    return record;
  }

  createExercise(typeId: ExerciseTypeId, itemId: ItemId, difficulty: number): Exercise {
    return this.engine.createExercise(typeId, itemId, difficulty);
  }

  // ---------------------------------------------------------------- minigames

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
    if (drills.length > 0 && last !== GAP_FILL && this.rng.next() < config.drillShare) {
      const { drill, slot } = this.rng.pick(drills);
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
    const type = chooseExerciseType(itemId, this.env, this.registry, this.rng, weights, last);
    return type ? plan(this.engine.createExercise(type, itemId, difficulty)) : undefined;
  }

  /** A timed exercise of one given type about `itemId`, or undefined if it doesn't fit. */
  planTyped(typeId: ExerciseTypeId, itemId: ItemId): MinigamePlan | undefined {
    const item = this.theme.items.get(itemId);
    const type = this.registry.get(typeId);
    if (!item || !type?.supports(item, this.env)) return undefined;
    const difficulty = minigameDifficulty(this.itemMastery(itemId), this.minigameConfig);
    return {
      exercise: this.engine.createExercise(typeId, itemId, difficulty),
      difficulty,
      timeLimitMs: minigameTimeLimit(difficulty, this.minigameConfig),
    };
  }

  /** Gap-fill drills whose gap slot can hold the item. */
  private drillsFeaturing(itemId: ItemId): { drill: Drill; slot: string }[] {
    const sets = new Map(this.theme.pack.vocabSets.map((s) => [s.id, s]));
    return this.theme.pack.drills.flatMap((drill) => {
      const source = drill.text[this.theme.targetLang] ?? '';
      const { gap } = splitGap(source);
      if (gap === undefined) return [];
      const slot = parseTemplate(gap).find((t) => t.kind === 'slot');
      if (slot?.kind !== 'slot') return [];
      const spec = drill.slots[slot.slot];
      return spec && slotCandidates(spec, sets).includes(itemId)
        ? [{ drill, slot: slot.slot }]
        : [];
    });
  }

  /** The exercise for a grammar drill: gap-fill with a [gap], word tiles without. */
  drillExercise(drill: Drill, fixed: Bindings = {}, difficulty?: number): Exercise {
    const bindings = bindSlots(drill.slots, this.theme, this.rng, this.chooseItem, fixed);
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
        this.rng,
        this.drillIds,
        d,
      );
    }
    return tileExercise(
      this.theme,
      { target, instruction: renderBase(this.theme, base, bindings), concepts: [drill.concept] },
      bindings,
      this.rng,
      this.drillIds,
      d,
    );
  }

  /** A drill exercise as a timed plan (sentences get twice the time). */
  drillPlan(drill: Drill): MinigamePlan {
    const exercise = this.drillExercise(drill);
    return {
      exercise,
      difficulty: exercise.difficulty,
      timeLimitMs:
        (exercise.typeId === GAP_FILL ? 1 : 2) *
        minigameTimeLimit(exercise.difficulty, this.minigameConfig),
    };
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

  /** Free training on chosen words, in random order; a few words come round twice. */
  wordTraining(ids: readonly ItemId[], count = 10): MinigamePlan[] {
    const known = [...new Set(ids)].filter((id) => this.theme.items.get(id) !== undefined);
    const rounds = [...this.rng.shuffle(known), ...this.rng.shuffle(known)];
    return rounds
      .slice(0, count)
      .map((id) => this.planMinigame(id))
      .filter((p) => p !== undefined);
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
      this.rng,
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
    const drills = this.rng.shuffle(this.theme.pack.drills.filter((d) => d.concept === concept));
    const tableCount = Math.min(tables.length, drills.length === 0 ? 2 : 1);
    const plans: MinigamePlan[] = drills
      .slice(0, count - tableCount)
      .map((drill) => this.drillPlan(drill));
    for (const table of this.rng.shuffle([...tables]).slice(0, tableCount)) {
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
      let roll = this.rng.next() * total;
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
      let roll = this.rng.next() * total;
      const drill = pool.find((d) => (roll -= weight(d)) < 0) ?? pool[pool.length - 1];
      if (!drill) break;
      pool = pool.filter((d) => d !== drill);
      plans.push(this.drillPlan(drill));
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

  /** Difficulty and time for a sentence about these words (orders take twice as long). */
  sentencePlanFor(
    words: readonly ItemId[],
    factor = 2,
  ): { difficulty: number; timeLimitMs: number } {
    const difficulty = minigameDifficulty(
      this.model.masteryOf(words, this.options.clock.now()),
      this.minigameConfig,
    );
    return { difficulty, timeLimitMs: factor * minigameTimeLimit(difficulty, this.minigameConfig) };
  }
}
