import { computed, inject, Injectable, signal, type OnDestroy } from '@angular/core';
import {
  actionsLeft,
  cityFood,
  CASTLE_OLD_SLOT,
  CASTLE_SLOT,
  placeById,
  CastleGame,
  createCastleSave,
  InMemoryAnswerLog,
  parseCastleSave,
  systemClock,
  type AnswerContext,
  type AnswerLog,
  type AttackTactic,
  type CartGoal,
  type CastleAction,
  type CastleError,
  type CastleEvent,
  type CastleResult,
  type CastleState,
  type DefenceTactic,
  type GradeResult,
  type ItemId,
  type Kit,
  type MinigamePlan,
  type OrderKind,
  type OrderSlots,
  type SaveRepository,
} from '@sprachzoo/core';
import { loadCastleTheme } from '@sprachzoo/theme-castle';
import { DexieAnswerLog, DexieSaveRepository, sharedDb } from '../persistence';
import { growthText, TRAINING_NOTE, trainingPlans, type TrainingChoice } from '../training';
import { CastleHints } from './castle-help';
import {
  castleErrorText,
  cap,
  cityName,
  describeCastleEvent,
  goodName,
  flowText,
  pct,
  TACTIC_NAMES,
  type CastleNames,
  type Line,
  type Tone,
} from './castle-text';

/** A run of exercises in the castle's quiz dialog. */
export interface CastleQuiz {
  readonly title: string;
  readonly note?: string;
  readonly plans: readonly MinigamePlan[];
  readonly context: AnswerContext;
  /** Shown on the summary of a longer quiz (e.g. 85 % for a tile test). */
  readonly pass?: number;
  /** Free training: graded, but nothing is recorded. */
  readonly training?: boolean;
  readonly resolve: (results: GradeResult[] | undefined) => void;
}

/** What End turn brought: shown once, before any battle. */
export interface TurnReport {
  readonly turn: number;
  readonly lines: readonly Line[];
  readonly flows: readonly Line[];
  readonly chronicle?: Readonly<Record<string, string>>;
}

export interface CastleFeedEntry extends Line {
  readonly id: number;
  readonly turn: number;
}

/** How the goods changed over the last End turn: the treasury, and each city's store. */
export interface GoodsChange {
  readonly treasury: Readonly<Record<string, number>>;
  readonly cities: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

/** First-time cards for events (ids of the Handbook). */
const FIRSTS: Partial<Record<CastleEvent['type'], string>> = {
  tileDrawn: 'tiles',
  placed: 'open',
  raidSpawned: 'raids',
  wallBattered: 'cities',
  cityClosed: 'roles',
  delayed: 'orders',
  misunderstood: 'orders',
  battleQueued: 'army',
  siegeStarted: 'siege',
  placeSeen: 'world',
  placeTaken: 'ruins',
  eraReached: 'eras',
  foesFollow: 'eras',
  talked: 'villages',
  plundered: 'raids',
  assaultStarted: 'assault',
  tokenGained: 'tokens',
};

const FEED_LIMIT = 60;

/**
 * The app's gateway to the castle: holds the core `CastleGame`, mirrors its
 * state into signals, runs the German for each action and saves. The castle's
 * time is its turns: nothing runs on a clock.
 */
@Injectable({ providedIn: 'root' })
export class CastleService implements OnDestroy, CastleNames {
  private readonly loaded = loadCastleTheme();
  readonly theme = this.loaded.theme;
  readonly content = this.loaded.content;
  readonly state = signal<CastleState | undefined>(undefined);
  /** Bumped after each answer, so views of the learner recompute. */
  readonly learnerVersion = signal(0);
  readonly feed = signal<readonly CastleFeedEntry[]>([]);
  readonly quiz = signal<CastleQuiz | undefined>(undefined);
  readonly report = signal<TurnReport | undefined>(undefined);
  /** Shown when the last action of a turn was used. */
  readonly noActionsToast = signal(false);
  readonly toast = signal<string | undefined>(undefined);
  readonly lastSaved = signal<number | undefined>(undefined);
  readonly error = signal<string | undefined>(undefined);
  /** End turn was asked for while actions are left: the player confirms. */
  readonly confirmEnd = signal(false);
  /** The siege on screen (its raid's id). */
  readonly siege = signal<number | undefined>(undefined);
  /** Our siege on screen (the place's id). */
  readonly assault = signal<string | undefined>(undefined);
  /** What the last End turn changed (this session only). */
  readonly turnChange = signal<GoodsChange | undefined>(undefined);
  private readonly hints = inject(CastleHints);

  readonly actionsLeft = computed(() => {
    const s = this.state();
    return s ? actionsLeft(this.content, s) : 0;
  });
  readonly actionsMax = computed(() => {
    const s = this.state();
    return this.content.pack.balance.actions + (s?.extra ?? 0);
  });

  private game: CastleGame | undefined;
  private log: AnswerLog = new InMemoryAnswerLog();
  private saves: SaveRepository | undefined;
  private started = false;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private feedId = 0;

  get core(): CastleGame {
    if (!this.game) throw new Error('castle not started');
    return this.game;
  }

  get running(): boolean {
    return this.game !== undefined;
  }

  /** The castle comes on screen: started the first time, else replayed with the newest answers. */
  async enter(): Promise<void> {
    if (!this.started) {
      this.started = true;
      await this.start();
      return;
    }
    await this.launch(this.game?.state);
  }

  /** The zoo comes on screen. */
  leave(): void {
    this.quiz()?.resolve(undefined);
    void this.save();
  }

  private async start(): Promise<void> {
    let saved: CastleState | undefined;
    let converted = false;
    try {
      const db = sharedDb();
      await db.open();
      this.log = new DexieAnswerLog(db);
      this.saves = new DexieSaveRepository(db);
      const raw = await this.saves.load(CASTLE_SLOT);
      if (raw !== undefined) {
        const parsed = parseCastleSave(raw, this.theme, this.content);
        if (parsed.ok) {
          // The old save is kept before anything is written over it.
          if (parsed.converted && typeof raw === 'object' && raw !== null) {
            if ((await this.saves.load(CASTLE_OLD_SLOT)) === undefined)
              await this.saves.save(CASTLE_OLD_SLOT, raw);
            converted = true;
          }
          saved = parsed.save.state;
        } else this.note(`Could not load your castle (${parsed.error}); starting a new one`, 'bad');
      }
    } catch (e) {
      this.note(`Storage unavailable, progress won’t be kept (${String(e)})`, 'bad');
    }
    await this.launch(saved);
    if (converted) {
      this.hints.first('world');
      this.note(
        'The rival’s own map is gone: his castles now stand around your land, hidden in the fog. Your soldiers are home, and the next turns are quiet.',
        'good',
      );
    } else if (saved) this.note('Welcome back to your castle!', 'good');
    else {
      this.note(
        'Your castle! Pass a tile test to draw tiles, place them to grow your land, and close cities before the raiders come.',
        'good',
      );
      await this.save();
    }
    addEventListener('visibilitychange', this.saveOnHide);
    addEventListener('pagehide', this.saveOnHide);
  }

  private async launch(state: CastleState | undefined): Promise<void> {
    this.game = await CastleGame.create(
      {
        theme: this.theme,
        content: this.content,
        clock: systemClock,
        log: this.log,
        seed: Date.now() % 2_147_483_647,
      },
      state,
    );
    // Unlocks are permanent: what an older save already earned is noted now.
    this.game.act({ type: 'learned' });
    this.state.set(this.game.state);
    this.turnChange.set(undefined);
    this.siege.set(this.openSieges()[0]);
    this.assault.set(this.openAssaults()[0]);
    this.learnerVersion.update((v) => v + 1);
    this.hints.first('turn');
  }

  ngOnDestroy(): void {
    removeEventListener('visibilitychange', this.saveOnHide);
    removeEventListener('pagehide', this.saveOnHide);
  }

  private readonly saveOnHide = (): void => {
    if (document.visibilityState === 'hidden') void this.save();
  };

  private scheduleSave(): void {
    if (this.saveTimer !== undefined) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      void this.save();
    }, 1000);
  }

  async save(): Promise<void> {
    if (!this.saves || !this.game) return;
    try {
      await this.saves.save(CASTLE_SLOT, createCastleSave(this.game.state, this.theme, Date.now()));
      this.lastSaved.set(Date.now());
    } catch (e) {
      this.note(`Saving failed: ${String(e)}`, 'bad');
    }
  }

  /** A new castle; the learner's history stays. */
  async newCastle(): Promise<void> {
    this.core.restart(Date.now() % 2_147_483_647);
    this.state.set(this.core.state);
    this.feed.set([]);
    this.report.set(undefined);
    this.turnChange.set(undefined);
    this.siege.set(undefined);
    this.assault.set(undefined);
    this.note('A new castle! Your German carries over.', 'good');
    await this.save();
  }

  /** The castle's save now, for a backup (if it was opened this session). */
  currentSave(): object | undefined {
    return this.game ? createCastleSave(this.game.state, this.theme, Date.now()) : undefined;
  }

  /** After a restore: the castle (if open) starts again, replaying the restored log. */
  async afterRestore(replaced: boolean, state: CastleState | undefined): Promise<void> {
    if (!this.game) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    this.quiz()?.resolve(undefined);
    this.report.set(undefined);
    if (replaced) this.feed.set([]);
    await this.launch(replaced ? state : this.game.state);
    this.lastSaved.set(Date.now());
  }

  // ---------------------------------------------------------------- actions

  /** Runs an action; its events go to the news. */
  act(action: CastleAction): CastleResult {
    const before = this.actionsLeft();
    const r = this.core.act(action);
    if (!r.ok) {
      this.note(`Can’t do that: ${castleErrorText(r.error)}`, 'bad');
      return r;
    }
    this.state.set(r.state);
    for (const e of r.events) this.pushEvent(e);
    this.scheduleSave();
    if (before > 0 && this.actionsLeft() === 0 && !r.state.battle) this.noActionsToast.set(true);
    return r;
  }

  /** Whether an action can be done now; if not, says why. Checked before asking the German. */
  possible(action: CastleAction): boolean {
    const e = this.core.check(action);
    if (e !== undefined) this.note(`Can’t do that: ${castleErrorText(e)}`, 'bad');
    return e === undefined;
  }

  errorOf(action: CastleAction): CastleError | undefined {
    return this.state() ? this.core.check(action) : undefined;
  }

  /** Opens the quiz dialog; resolves with the grades, or undefined if left early. */
  ask(
    title: string,
    plans: readonly MinigamePlan[],
    context: AnswerContext,
    extra: { note?: string; pass?: number; training?: boolean } = {},
  ): Promise<GradeResult[] | undefined> {
    if (plans.length === 0) {
      this.note('Nothing to ask right now', 'info');
      return Promise.resolve(undefined);
    }
    this.quiz()?.resolve(undefined);
    return new Promise((resolve) => {
      this.quiz.set({
        title,
        plans,
        context,
        ...extra,
        resolve: (results) => {
          this.quiz.set(undefined);
          resolve(results);
        },
      });
    });
  }

  /** An answer was recorded (through the castle's learner). */
  answered(): void {
    const r = this.core.act({ type: 'learned' });
    if (r.ok) {
      this.state.set(r.state);
      for (const e of r.events) this.pushEvent(e);
      this.scheduleSave();
    }
    this.learnerVersion.update((v) => v + 1);
  }

  async tileTest(): Promise<void> {
    const bal = this.content.pack.balance;
    const test = this.core.tileTest();
    const res = await this.ask('Tile test', test.plans, 'academy', {
      note: `Your weak points. Pass with ${pct(bal.testPass)} to draw a tile; 100 % lets you choose from three.`,
      pass: bal.testPass,
    });
    if (!res) return;
    const score = this.core.testScore(res);
    this.act({ type: 'tileTest', score });
    if (score < bal.testPass) {
      this.note(`Tile test: ${pct(score)}, ${pct(bal.testPass)} needed. No tile this time`, 'bad');
    } else if (score >= 1) this.note('Tile test: perfect! Choose one of three tiles', 'good');
    else this.note(`Tile test passed (${pct(score)}): a new tile`, 'good');
  }

  async practice(focus: readonly ItemId[] = [], title = 'Practice'): Promise<void> {
    const bal = this.content.pack.balance;
    const res = await this.ask(title, this.core.practice(focus), 'academy', {
      note: [
        `Pass with ${pct(bal.practicePass)} for one more action this turn (up to ${bal.extraActions}).`,
        focus.length > 0 ? growthText(this.core.tutor.growth(focus, 1)) : '',
      ].join(' '),
      pass: bal.practicePass,
    });
    if (!res) return;
    const score = this.core.testScore(res);
    const s = this.state();
    this.act({ type: 'practice', score });
    if (score < bal.practicePass) this.note(`Practice: ${pct(score)}`, 'info');
    else if (s && s.extra >= bal.extraActions)
      this.note(`Practice: ${pct(score)} (no more extra actions this turn)`, 'info');
  }

  /** Free training on what the player picked: nothing to win, nothing to lose. */
  async train(choice: TrainingChoice): Promise<void> {
    const res = await this.ask(
      `Free training: ${choice.label}`,
      trainingPlans(this.core.tutor, choice),
      'academy',
      { note: TRAINING_NOTE, training: true },
    );
    if (res)
      this.note(
        `Free training, ${choice.label}: ${res.filter((r) => r.severity === 'none').length} of ${res.length} right`,
        'info',
      );
  }

  /** "Prove it": words known from elsewhere, typed once each here. */
  async prove(ids: readonly ItemId[], label: string): Promise<void> {
    const words = this.core.unproven(ids);
    const res = await this.ask(`Prove it: ${label}`, this.core.provePlans(words), 'academy', {
      note: 'You know these from the zoo. Show them once here and they count in the castle.',
    });
    if (res)
      this.note(
        `Shown in the castle: ${res.filter((r) => r.severity === 'none').length} of ${res.length} right`,
        'info',
      );
    this.refresh();
  }

  /** Three sentences of a grammar topic (to prove it, or practise). */
  async concept(concept: string, label: string, prove: boolean): Promise<void> {
    const res = await this.ask(
      `${prove ? 'Prove it' : 'Practise'}: ${label}`,
      this.core.conceptPlans(concept),
      'academy',
    );
    if (res)
      this.note(
        `${label}: ${res.filter((r) => r.severity === 'none').length} of ${res.length} right`,
        'info',
      );
    this.refresh();
  }

  /**
   * An order: the sentence as word tiles, then the action as said (a slip
   * is done at the end of the turn, a wrong sentence does nothing).
   */
  async order(
    kind: OrderKind,
    slots: OrderSlots,
    title: string,
    make: (said: 'ok' | 'minor' | 'major') => CastleAction,
    note?: string,
    level = this.core.level(),
  ): Promise<void> {
    if (!this.possible(make('ok'))) return;
    const plans: MinigamePlan[] = [];
    const b = slots.building === undefined ? undefined : this.content.building(slots.building);
    if (b?.parts && this.core.wordStatus(b.itemId).proven < 0.6) {
      const p = this.core.compoundPlan(b.id);
      if (p) plans.push(p);
    }
    plans.push(this.core.orderPlan(kind, slots, level));
    const res = await this.ask(title, plans, 'command', {
      note: note ?? 'Give the order in German. A small slip: done at the end of the turn.',
    });
    const last = res?.[res.length - 1];
    if (!last) return;
    this.act(make(this.core.saidOf(last)));
  }

  /** One city asks, the other answers: two sentences, and the worse one counts. */
  async askGoods(from: string, to: string, good: string, amount: number): Promise<void> {
    const s = this.state();
    const sent = Math.min(amount, s?.cities[from]?.goods[good] ?? 0);
    const make = (said: 'ok' | 'minor' | 'major'): CastleAction => ({
      type: 'sendGoods',
      from,
      to,
      good,
      amount: sent,
      said,
    });
    if (!this.possible(make('ok'))) return;
    const plans = [
      this.core.orderPlan('ask', { goods: { good, amount } }),
      this.core.orderPlan('send', { goods: { good, amount: sent } }),
    ];
    const res = await this.ask(`Ask for ${goodName(this, good)}`, plans, 'command', {
      note: 'First you ask for the goods, then the other city answers. A small slip: the cart arrives at the end of the turn.',
    });
    if (res?.length !== plans.length) return;
    const said = res.map((g) => this.core.saidOf(g));
    this.act(make(said.includes('major') ? 'major' : said.includes('minor') ? 'minor' : 'ok'));
  }

  async plough(at: string): Promise<void> {
    await this.order('plough', {}, 'Plough the field', (said) => ({ type: 'plough', at, said }));
  }

  /** What will stand still after End turn for want of food, city by city. */
  foodWarnings(): string[] {
    const s = this.state();
    if (!s) return [];
    return cityFood(this.content, s)
      .filter((f) => f.have < f.need)
      .map(
        (f) =>
          `${cap(cityName(this, s, f.city))} needs ${f.need} food and has ${f.have}: all its buildings but one will stand still.`,
      );
  }

  async harvest(at: string): Promise<void> {
    const t = this.state()?.tiles[at];
    if (!t) return;
    const plan = this.core.harvestPlan(t.land);
    if (!plan || !this.possible({ type: 'harvest', at, said: 'ok' })) return;
    const res = await this.ask('Harvest', [plan], 'minigame', {
      note: 'Type the word. Right: full harvest. A small slip: a smaller one.',
    });
    const g = res?.[0];
    if (g) this.act({ type: 'harvest', at, said: this.core.saidOf(g) });
  }

  async refreshWord(land: string): Promise<void> {
    const plan = this.core.harvestPlan(land);
    if (!plan || !this.possible({ type: 'refresh', land, said: 'ok' })) return;
    const res = await this.ask('Keep the producers working', [plan], 'minigame', {
      note: 'One word, and the producers on this land work again.',
    });
    const g = res?.[0];
    if (g) this.act({ type: 'refresh', land, said: this.core.saidOf(g) });
  }

  /** The scout's report on a castle, read for its weak spot. */
  async scout(place: string): Promise<void> {
    const plan = this.core.scoutPlan(place);
    if (!plan || !this.possible({ type: 'scout', place, ok: true })) return;
    const res = await this.ask('Scout report', [plan], 'event', {
      note: 'Read the report. The right answer finds the weak spot; after a wrong one the scout goes again next turn.',
    });
    const g = res?.[0];
    if (!g) return;
    this.act({ type: 'scout', place, ok: g.severity === 'none' });
    this.hints.first('scouting');
  }

  /** The old text in a ruin our soldiers hold. */
  async search(place: string): Promise<void> {
    const plan = this.core.scrollPlan(place);
    if (!plan || !this.possible({ type: 'search', place, ok: true })) return;
    const res = await this.ask('An old text', [plan], 'event', {
      note: 'Your soldiers found this in the ruin. Understand it, and you find what it tells of; after a wrong answer you can read it again next turn.',
    });
    const g = res?.[0];
    if (g) this.act({ type: 'search', place, ok: g.severity === 'none' });
  }

  /** The conversation that opens a village's trade. */
  async talk(place: string): Promise<void> {
    if (!this.possible({ type: 'talk', place, score: 1 })) return;
    const res = await this.ask('In the village', this.core.talkPlans(place), 'event', {
      note: 'Choose the reply that fits. Two good replies out of three open the trade.',
      pass: this.content.pack.balance.talkPass,
    });
    if (!res || res.length === 0) return;
    const score = res.filter((g) => g.severity === 'none').length / res.length;
    this.act({ type: 'talk', place, score });
  }

  async equip(group: number, kit: Kit): Promise<void> {
    await this.order(
      kit === 'ram' ? 'makeRam' : 'makeLadders',
      {},
      kit === 'ram' ? 'Build a ram' : 'Build ladders',
      (said) => ({ type: 'equip', group, kit, said }),
      'Give the order in German. Wrong: nothing is built and you keep the action.',
    );
  }

  /** A group settles down before a castle or camp. */
  besiege(group: number, place: string): void {
    if (this.act({ type: 'besiege', group, place }).ok) this.assault.set(place);
  }

  /** One load by cart, to soldiers away from home or to a ruin they hold. */
  async cart(from: string, good: string, amount: number, goal: CartGoal): Promise<void> {
    await this.order(
      'send',
      { goods: { good, amount } },
      `A cart with ${amount} ${goodName(this, good)}`,
      (said) => ({ type: 'cart', from, good, amount, goal, said }),
      'Say what you send. A small slip: the cart sets out a turn later. Raiders, castles and camps rob carts that pass right beside them.',
    );
  }

  async rebuild(place: string): Promise<void> {
    await this.order(
      'rebuild',
      {},
      'Rebuild the ruin',
      (said) => ({ type: 'rebuild', place, said }),
      'Give the order in German. A small slip: it takes one turn more. Your soldiers must stay until it is done.',
    );
  }

  /** Armies away from home that are out of food, or will be. */
  armyWarnings(): string[] {
    return (this.state()?.groups ?? [])
      .filter((g) => !this.state()?.tiles[g.at] && (g.food === 0 || g.hungry !== undefined))
      .map(
        (g) =>
          `An army of ${Object.values(g.units).reduce((n, x) => n + x, 0)} away from home has no food left: it fights worse and then loses soldiers. Send a cart or bring it home.`,
      );
  }

  /** Our sieges still waiting for this turn's order. */
  openAssaults(): string[] {
    return (this.state()?.assaults ?? []).filter((x) => !x.order).map((x) => x.place);
  }

  /** This turn's order before a castle, in the German of that castle. */
  async attack(place: string, tactic: AttackTactic): Promise<void> {
    const s = this.state();
    const level = s && placeById(s, place)?.level;
    await this.order(
      tactic,
      {},
      TACTIC_NAMES[tactic],
      (said) => ({ type: 'assault', place, tactic, said }),
      'Give the order in German. Wrong: your army only holds its position this turn.',
      level,
    );
    if (!this.openAssaults().includes(place)) this.assault.set(this.openAssaults()[0]);
  }

  /** A battle round: its German first (the first three rounds), else the rest is fought out. */
  async battleRound(): Promise<void> {
    const plan = this.core.battlePlan();
    if (!plan) {
      this.act({ type: 'battleFinish' });
      return;
    }
    const res = await this.ask('Battle', [plan], 'minigame', {
      note: 'Right: your soldiers hit harder this round. A slip: a little harder.',
    });
    const g = res?.[0];
    if (g) this.act({ type: 'battleRound', said: this.core.saidOf(g) });
  }

  /** Sieges still waiting for this turn's order. */
  openSieges(): number[] {
    return (this.state()?.sieges ?? []).filter((x) => !x.order).map((x) => x.enemy);
  }

  /** This turn's order in a siege, said in German. */
  async tactic(enemy: number, tactic: DefenceTactic): Promise<void> {
    await this.order(
      tactic,
      {},
      TACTIC_NAMES[tactic],
      (said) => ({ type: 'tactic', enemy, tactic, said }),
      'Give the order in German. Wrong: your soldiers hold their position this turn.',
    );
    if (!this.openSieges().includes(enemy)) this.siege.set(this.openSieges()[0]);
  }

  /** End turn, after asking while actions are left or a city runs out of food. */
  requestEndTurn(): void {
    const s = this.state();
    if (!s || s.battle) return;
    if (
      this.actionsLeft() > 0 ||
      this.foodWarnings().length > 0 ||
      this.armyWarnings().length > 0 ||
      this.openSieges().length > 0 ||
      this.openAssaults().length > 0
    )
      this.confirmEnd.set(true);
    else this.endTurn();
  }

  endTurn(): void {
    const s = this.state();
    if (!s) return;
    this.confirmEnd.set(false);
    const r = this.act({ type: 'endTurn' });
    if (!r.ok) return;
    this.noActionsToast.set(false);
    this.turnChange.set(goodsChange(s, r.state));
    this.siege.set(this.openSieges()[0]);
    this.assault.set(this.openAssaults()[0]);
    const kinds = new Set(r.state.flows.map((f) => f.kind));
    if (kinds.has('lost')) this.hints.first('storage');
    if (kinds.has('paused')) this.hints.first('refresh');
    if (kinds.has('cut')) this.hints.first('producers');
    if (kinds.has('starved')) this.hints.first('food');
    if (r.state.groups.some((g) => g.food !== undefined)) this.hints.first('supplies');
    if ([...kinds].some((k) => k.startsWith('empty-'))) this.hints.first('wear');
    const lines = r.events
      .map((e) => describeCastleEvent(e, this, r.state))
      .filter((l) => l !== undefined);
    this.report.set({
      turn: s.turn,
      lines,
      flows: r.state.flows.map((f) => flowText(f, this, r.state)),
      ...(r.state.chronicle[0] ? { chronicle: r.state.chronicle[0] } : {}),
    });
  }

  // ---------------------------------------------------------------- news

  note(text: string, tone: Tone = 'info'): void {
    const turn = this.state()?.turn ?? 1;
    this.feed.update((f) => [{ id: ++this.feedId, turn, text, tone }, ...f].slice(0, FEED_LIMIT));
  }

  showToast(text: string): void {
    this.toast.set(text);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast.set(undefined);
    }, 5000);
  }

  private pushEvent(e: CastleEvent): void {
    const s = this.state();
    if (!s) return;
    const line = describeCastleEvent(e, this, s);
    if (line) this.note(line.text, line.tone);
    if (e.type === 'placeSeen') {
      const kind = s.world.places.find((p) => p.id === e.place)?.kind;
      if (kind === 'village') this.hints.first('villages');
      if (kind === 'camp') this.hints.first('camps');
    }
    const first = FIRSTS[e.type];
    if (first !== undefined) this.hints.first(first);
    if (
      e.type === 'unlocked' ||
      e.type === 'placeTaken' ||
      e.type === 'rebuilt' ||
      e.type === 'eraReached' ||
      e.type === 'searched' ||
      e.type === 'talked' ||
      e.type === 'cityClosed'
    ) {
      if (line) this.showToast(line.text);
    }
  }

  /** Learner views recompute (unlocks may have changed with new answers). */
  private refresh(): void {
    this.learnerVersion.update((v) => v + 1);
  }
}

/** The change of every good from one state to the next. */
function goodsChange(before: CastleState, after: CastleState): GoodsChange {
  const diff = (
    a: Readonly<Record<string, number>>,
    b: Readonly<Record<string, number>>,
  ): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const g of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = (b[g] ?? 0) - (a[g] ?? 0);
      if (d !== 0) out[g] = d;
    }
    return out;
  };
  const cities: Record<string, Record<string, number>> = {};
  for (const [id, city] of Object.entries(after.cities))
    cities[id] = diff(before.cities[id]?.goods ?? {}, city.goods);
  return { treasury: diff(before.treasury, after.treasury), cities };
}
