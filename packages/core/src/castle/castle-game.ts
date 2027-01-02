import { scrollOf } from './ruins.js';
import type { ScoutReport } from './schema.js';
import { talkOf } from './villages.js';
import { ARTICLE_PICKER } from '../exercises/article-picker.js';
import { comprehensionExercise } from '../exercises/reading-comprehension.js';
import { TRANSLATE_WORD } from '../exercises/translate-word.js';
import type { GradeResult } from '../language/grading.js';
import type { ItemId } from '../language/ids.js';
import type { AnswerRecord } from '../learner/answer-record.js';
import type { MinigamePlan } from '../game/minigame.js';
import { renderBase, renderTarget, tileExercise } from '../game/sentences.js';
import { Tutor, type TutorOptions } from '../game/tutor.js';
import type { CastleContent } from './content.js';
import type { CastleContext, CastleError, CastleLevel, SaidAs } from './draft.js';
import {
  applyCastleAction,
  castleActionError,
  createCastleState,
  type CastleAction,
  type CastleResult,
} from './rules.js';
import type { OrderKind } from './schema.js';
import type { CastleState } from './state.js';
import { placeById } from './world.js';

/** The castle's tag on answer records (proof for its unlocks). */
export const CASTLE_GAME = 'castle';

export type CastleGameOptions = Omit<TutorOptions, 'game'> & { readonly content: CastleContent };

/** What an order is about: the slots its sentence fills. */
export interface OrderSlots {
  readonly building?: string;
  /** The land a building stands on (else the city). */
  readonly land?: string;
  readonly unit?: string;
  readonly role?: string;
  /** An amount of a good, said in words (zehn Säcke Mehl). */
  readonly goods?: { readonly good: string; readonly amount: number };
}

/** A tile test, and what it was built from (for its note). */
export interface TileTest {
  readonly plans: MinigamePlan[];
  readonly words: readonly ItemId[];
  readonly concept?: string;
}

const LEVELS: readonly CastleLevel[] = ['A2', 'B1', 'B2'];

/**
 * The castle game: its state and rules, with the language half (a Tutor over
 * the shared answer log, tagged "castle"). Builds the German for every action:
 * the tile test, orders as word tiles, harvest words, battle questions,
 * scouting reports and "Prove it".
 */
export class CastleGame {
  private constructor(
    readonly tutor: Tutor,
    readonly content: CastleContent,
    private current: CastleState,
  ) {}

  static fromRecords(
    options: CastleGameOptions,
    records: readonly AnswerRecord[],
    state?: CastleState,
  ): CastleGame {
    const tutor = Tutor.fromRecords({ minLevel: 'A2', ...options, game: CASTLE_GAME }, records);
    const game = new CastleGame(tutor, options.content, state ?? ({} as CastleState));
    if (!state) game.current = createCastleState(options.content, game.ctx, options.seed);
    return game;
  }

  static async create(options: CastleGameOptions, state?: CastleState): Promise<CastleGame> {
    return CastleGame.fromRecords(options, await options.log.query(), state);
  }

  get state(): CastleState {
    return this.current;
  }

  get theme() {
    return this.tutor.theme;
  }

  /** What the rules may know about the learner: only what was shown in the castle counts. */
  get ctx(): CastleContext {
    return {
      wordMastery: (ids) => this.tutor.provenWordMastery(ids),
      grammarSkill: (concept) => this.tutor.provenGrammarSkill(concept),
      level: this.level(),
      render: (template, bindings) => renderTarget(this.theme, template, bindings),
    };
  }

  /** The learner's level, as the castle's texts know it (A2–B2). */
  level(): CastleLevel {
    const l = this.tutor.learnerLevel();
    return LEVELS.includes(l as CastleLevel) ? (l as CastleLevel) : 'A2';
  }

  act(action: CastleAction): CastleResult {
    const r = applyCastleAction(this.content, this.current, action, this.ctx);
    if (r.ok) this.current = r.state;
    return r;
  }

  /** Why an action can't be done now (checked before asking the German for it). */
  check(action: CastleAction): CastleError | undefined {
    return castleActionError(this.content, this.current, action, this.ctx);
  }

  /** Starts a new castle (the answer log stays). */
  restart(seed: number): void {
    this.current = createCastleState(this.content, this.ctx, seed);
  }

  // ---------------------------------------------------------------- grading

  /** How an order went: right now, a small slip later, else misunderstood. */
  saidOf(grade: GradeResult): SaidAs {
    const sev = grade.severity;
    return sev === 'none' ? 'ok' : sev === 'minor' ? 'minor' : 'major';
  }

  /** A tile test answer's share: slips cost by kind (article 25 %, spelling 15 % …). */
  scoreAnswer(g: GradeResult): number {
    if (g.severity === 'none') return 1;
    if (g.severity === 'major') return 0;
    const ded = this.content.pack.balance.deductions;
    const cost = g.errors
      .filter((e) => e.severity === 'minor')
      .reduce((sum, e) => sum + (ded[e.code] ?? 0.25), 0);
    return Math.max(0, 1 - cost);
  }

  testScore(results: readonly GradeResult[]): number {
    if (results.length === 0) return 0;
    return results.reduce((sum, r) => sum + this.scoreAnswer(r), 0) / results.length;
  }

  // ---------------------------------------------------------------- exercises

  /** Words a tile test may ask: the castle's words, its cities' role words first. */
  private testWords(): ItemId[] {
    const roles = Object.values(this.current.cities).flatMap(
      (city) => this.content.role(city.role ?? '')?.items ?? [],
    );
    const words = this.theme.items.words().map((w) => w.id);
    return [...new Set([...roles, ...words])];
  }

  /**
   * A tile test from the learner's weak points: weak words first (seen, under
   * 60 %), then new ones; known words are left out; two drills of the weakest
   * grammar topic go in between.
   */
  tileTest(): TileTest {
    const n = this.content.pack.balance.testLength;
    const now = this.tutor.clock.now();
    const m = (id: ItemId): number => this.tutor.model.mastery(id, now);
    const words = this.testWords().filter((id) => m(id) < 0.6);
    const seen = words.filter((id) => m(id) > 0).sort((a, b) => m(a) - m(b));
    const fresh = this.tutor.rng.shuffle(words.filter((id) => m(id) === 0));
    let picked = [...seen, ...fresh].slice(0, n - 2);
    if (picked.length < n - 2) {
      const due = this.tutor.weakness.pickItemsForContext('academy', 0.5, {
        candidates: this.testWords().filter((id) => !picked.includes(id)),
        limit: n - 2 - picked.length,
      });
      picked = [...picked, ...due];
    }
    const plans = picked.map((id) => this.tutor.planMinigame(id)).filter((p) => p !== undefined);
    const concept = this.weakestConcept();
    if (concept !== undefined) {
      const drills = this.tutor.rng
        .shuffle(this.theme.pack.drills.filter((d) => d.concept === concept))
        .slice(0, n - plans.length);
      drills.forEach((drill, i) => {
        plans.splice(Math.min(plans.length, 2 + i * 3), 0, this.tutor.drillPlan(drill));
      });
    }
    return { plans, words: picked, ...(concept !== undefined ? { concept } : {}) };
  }

  /** The grammar topic with the most errors that has drills (unseen topics count as weak). */
  weakestConcept(): string | undefined {
    const level = this.level();
    const rank = (c: string): number => LEVELS.indexOf(c as CastleLevel);
    const topics = this.tutor
      .grammarTopics()
      .filter((t) => this.theme.pack.drills.some((d) => d.concept === t.topic.concept))
      .filter((t) => rank(t.topic.level) <= LEVELS.indexOf(level));
    const pool = topics.length > 0 ? topics : this.tutor.grammarTopics();
    const score = (t: (typeof pool)[number]): number => (t.met ? t.errorRate : 0.3);
    return [...pool].sort((a, b) => score(b) - score(a))[0]?.topic.concept;
  }

  /** A practice session (+1 action at 70 %); `focus` practises an unlock's words. */
  practice(focus: readonly ItemId[] = [], count = 6): MinigamePlan[] {
    return this.tutor.academySession(count, focus);
  }

  /** One typed word: the land's harvest word. */
  harvestPlan(landId: string): MinigamePlan | undefined {
    const item = this.content.land(landId)?.harvest?.itemId;
    return item === undefined ? undefined : this.tutor.planTyped(TRANSLATE_WORD, item);
  }

  /** The order sentence for an action, as word tiles at the learner's level. */
  orderPlan(kind: OrderKind, slots: OrderSlots = {}, level = this.level()): MinigamePlan {
    const c = this.content;
    const order = this.tutor.rng.pick(c.ordersFor(kind, level));
    const bindings: Record<string, ItemId> = {};
    const building = slots.building === undefined ? undefined : c.building(slots.building);
    if (building) bindings.building = building.itemId;
    const land = slots.land === undefined ? undefined : c.land(slots.land);
    bindings.place = land ? land.placeItem : c.pack.cityPlace;
    const unit = slots.unit === undefined ? undefined : c.unit(slots.unit);
    if (unit) bindings.unit = unit.itemId;
    const role = slots.role === undefined ? undefined : c.role(slots.role);
    if (role) bindings.role = role.itemId;
    const say = (lang: string): string => this.withGoods(order.text[lang] ?? '', lang, slots.goods);
    const target = say(this.theme.targetLang);
    const used = Object.fromEntries(
      Object.entries(bindings).filter(([slot]) => target.includes(`{${slot}`)),
    );
    const alternatives: Record<string, ItemId[]> = {};
    if (building) {
      alternatives.building = c.pack.buildings
        .filter((b) => b.on === building.on && b.id !== building.id)
        .map((b) => b.itemId);
    }
    const plan = this.tutor.sentencePlanFor(Object.values(used));
    const exercise = tileExercise(
      this.theme,
      {
        target,
        instruction: renderBase(this.theme, say(this.theme.baseLang), used),
        extraDistractors: order.distractors,
        concepts: order.concepts,
        alternatives,
        ...(slots.goods ? { wrongWords: this.otherNumbers(slots.goods.amount) } : {}),
      },
      used,
      this.tutor.rng,
      this.tutor.ids('o'),
      plan.difficulty,
    );
    return { exercise, ...plan };
  }

  /** Puts an amount of goods into an order's text. */
  private withGoods(text: string, lang: string, goods: OrderSlots['goods']): string {
    if (!goods) return text;
    const counted = this.content.good(goods.good)?.counted?.[lang] ?? `{n} ${goods.good}`;
    const n = this.content.pack.texts.numbers[lang]?.[goods.amount] ?? String(goods.amount);
    return text.replace('{goods}', counted.replace('{n}', n));
  }

  /** Number words near `n`, as wrong tiles. */
  private otherNumbers(n: number): string[] {
    const words = this.content.pack.texts.numbers[this.theme.targetLang] ?? [];
    return [n - 1, n + 1, n + 10].flatMap((i) => (i >= 2 && words[i] ? [words[i]] : []));
  }

  /** A compound's gender from its parts (asked before building it). */
  compoundPlan(buildingId: string): MinigamePlan | undefined {
    const b = this.content.building(buildingId);
    if (!b?.parts) return undefined;
    return this.tutor.planTyped(ARTICLE_PICKER, b.itemId);
  }

  /**
   * The German that opens a battle round: the battle order first, then the
   * article of a weak noun, then a drill of the weakest topic. None after
   * round three: the rest is fought out.
   */
  battlePlan(): MinigamePlan | undefined {
    const b = this.current.battle;
    if (!b || b.result) return undefined;
    if (b.round === 0) return this.orderPlan('battle');
    if (b.round === 1) {
      const now = this.tutor.clock.now();
      const nouns = this.theme.items
        .words()
        .filter((w) => w.tags.pos === 'noun')
        .map((w) => w.id)
        .filter((id) => this.tutor.model.mastery(id, now) < 0.9)
        .sort((x, y) => this.tutor.model.mastery(x, now) - this.tutor.model.mastery(y, now))
        .slice(0, 4);
      const id = nouns.length > 0 ? this.tutor.rng.pick(nouns) : this.content.pack.raiderItem;
      return this.tutor.planTyped(ARTICLE_PICKER, id);
    }
    if (b.round === 2) {
      const concept = this.weakestConcept();
      const drills = this.theme.pack.drills.filter((d) => d.concept === concept);
      return drills.length > 0 ? this.tutor.drillPlan(this.tutor.rng.pick(drills)) : undefined;
    }
    return undefined;
  }

  /** The scout's report on a castle: read it and pick the right reading. */
  scoutPlan(placeId: string): MinigamePlan | undefined {
    const r = this.content.report(placeById(this.current, placeId)?.report);
    return r && this.readingPlan(r);
  }

  /** The old text in a ruin, read the same way. */
  scrollPlan(placeId: string): MinigamePlan | undefined {
    const p = placeById(this.current, placeId);
    const r = p && scrollOf(this.content, p);
    return r && this.readingPlan(r);
  }

  /** A conversation with villagers: each line gets one of several German replies. */
  talkPlans(placeId: string): MinigamePlan[] {
    const p = placeById(this.current, placeId);
    const talk = p && talkOf(this.content, p);
    if (!talk) return [];
    const { targetLang: t, baseLang: base } = this.theme;
    const id = this.tutor.ids('v');
    return talk.lines.map((line) => {
      const replies = line.replies.map((label, i) => ({
        id: String(i),
        label,
        appropriate: i === 0,
      }));
      const exercise = comprehensionExercise(
        {
          text: line.says[t] ?? '',
          translation: `${line.says[base] ?? ''} → ${line.replies[0] ?? ''}`,
          itemIds: talk.items,
          reactions: this.tutor.rng.shuffle(replies),
        },
        id(),
        0.5,
      );
      return { exercise, difficulty: 0.5, timeLimitMs: 120_000 };
    });
  }

  private readingPlan(
    r: Pick<ScoutReport, 'text' | 'question' | 'options' | 'answer' | 'items'>,
  ): MinigamePlan {
    const t = this.theme.targetLang;
    const base = this.theme.baseLang;
    const exercise = comprehensionExercise(
      {
        text: `${r.text[t] ?? ''}\n\n${r.question[t] ?? ''}`,
        translation: `${r.text[base] ?? ''} ${r.question[base] ?? ''}`.trim(),
        itemIds: r.items.length > 0 ? r.items : [this.content.pack.raiderItem],
        reactions: r.options.map((o, i) => ({
          id: String(i),
          label: o[base] ?? o[t] ?? '',
          appropriate: i === r.answer,
        })),
      },
      this.tutor.ids('s')(),
      0.5,
    );
    return { exercise, difficulty: 0.5, timeLimitMs: 120_000 };
  }

  // ---------------------------------------------------------------- unlocks

  /** Words known from elsewhere, not yet shown in the castle. */
  unproven(ids: readonly ItemId[]): ItemId[] {
    return this.tutor.unproven(ids);
  }

  /** "Prove it": the words, typed once each here. */
  provePlans(ids: readonly ItemId[]): MinigamePlan[] {
    return ids.map((id) => this.tutor.planTyped(TRANSLATE_WORD, id)).filter((p) => p !== undefined);
  }

  /** "Prove it" for a grammar topic, or practice: three of its drills. */
  conceptPlans(concept: string, count = 3): MinigamePlan[] {
    return this.tutor.rng
      .shuffle(this.theme.pack.drills.filter((d) => d.concept === concept))
      .slice(0, count)
      .map((d) => this.tutor.drillPlan(d));
  }

  /** Mastery shown in the castle, and the shared one (for "Prove it" hints). */
  wordStatus(id: ItemId): { proven: number; shared: number } {
    return { proven: this.tutor.provenWordMastery([id]), shared: this.tutor.wordMastery([id]) };
  }
}
