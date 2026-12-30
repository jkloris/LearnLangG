import { computed, Injectable, signal, type OnDestroy } from '@angular/core';
import {
  createBackup,
  effectiveScope,
  restoredAnswers,
  createSave,
  parseBackup,
  type Backup,
  FAILED_OUTCOME,
  Game,
  InMemoryAnswerLog,
  languageOutcome,
  parseSave,
  systemClock,
  type ActionResult,
  type AnswerLog,
  type AnswerRecord,
  type SaveRepository,
  type GameAction,
  type GameState,
  type GradeResult,
  type HusbandryOrder,
  type ItemId,
  type LanguageOutcome,
  type MinigamePlan,
  type Order,
  type ServeResult,
  type ServiceOutcome,
} from '@sprachzoo/core';
import { loadZooTheme, zooActivities, zooBreeding, zooCardGame } from '@sprachzoo/theme-zoo';
import { DexieAnswerLog, DexieSaveRepository, sharedDb } from './persistence';
import { celebrationFor, describeEvent, type Celebration, type FeedEntry } from './presentation';

const AUTOSAVE = 'autosave';

export interface MinigameRequest {
  readonly plan: MinigamePlan;
  /** What the answer is for, e.g. "Build: das Gehege". */
  readonly purpose: string;
  readonly resolve: (outcome: LanguageOutcome) => void;
}

const FEED_LIMIT = 60;

/**
 * The app's single gateway to the game. Holds the core `Game`, mirrors its
 * state into signals, runs the clock and collects the feed. No game rules here.
 */
@Injectable({ providedIn: 'root' })
export class GameService implements OnDestroy {
  readonly theme = loadZooTheme();
  readonly state = signal<GameState | undefined>(undefined);
  /** Bumped after each answer, so views derived from the learner model recompute. */
  readonly learnerVersion = signal(0);
  readonly feed = signal<readonly FeedEntry[]>([]);
  /** Game hours per real tick interval: 0 = paused. */
  readonly speed = signal(1);
  readonly minigame = signal<MinigameRequest | undefined>(undefined);
  /** Set while the player composes a command: time waits, as for minigames. */
  readonly holdTime = signal(false);
  /** The counter activity being played (its id): time waits meanwhile. */
  readonly counter = signal<string | undefined>(undefined);
  /** The home whose breeding page is open: time waits meanwhile. */
  readonly breeding = signal<string | undefined>(undefined);
  /** The café's card table is open: time waits meanwhile. */
  readonly cafe = signal(false);
  /** The shop for packs and prizes is open: time waits meanwhile. */
  readonly shop = signal(false);
  /** A new day starts with the morning briefing; time waits until it's done. */
  readonly briefingDue = computed(() => {
    this.state();
    return this.game?.briefingDue() ?? false;
  });
  /**
   * Set when an event or a visitor question arrives: the game stops and shows
   * it, until the player answers or puts it off ("later").
   */
  readonly interruption = signal(false);
  readonly paused = computed(
    () =>
      this.speed() === 0 ||
      this.minigame() !== undefined ||
      this.holdTime() ||
      this.counter() !== undefined ||
      this.breeding() !== undefined ||
      this.cafe() ||
      this.shop() ||
      this.briefingDue() ||
      this.interruption(),
  );

  readonly lastSaved = signal<number | undefined>(undefined);
  /** Big news (unlocks), shown briefly over the game. */
  readonly toast = signal<string | undefined>(undefined);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  /** Big moments (goals, achievements, unlocks, babies …), celebrated on screen. */
  readonly celebrations = signal<readonly (Celebration & { readonly id: number })[]>([]);
  private celebrationId = 0;

  private game: Game | undefined;
  private unsubscribe: (() => void) | undefined;
  private answerLog: DexieAnswerLog | undefined;
  private saves: SaveRepository | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private lastFrame = 0;
  private carryMs = 0;
  private feedId = 0;

  /** Opens storage, loads the autosave (if any) and starts the clock. */
  async start(): Promise<void> {
    let log: AnswerLog = new InMemoryAnswerLog();
    let saved: GameState | undefined;
    try {
      const db = sharedDb();
      await db.open();
      this.answerLog = new DexieAnswerLog(db);
      this.saves = new DexieSaveRepository(db);
      log = this.answerLog;
      const raw = await this.saves.load(AUTOSAVE);
      if (raw !== undefined) {
        const parsed = parseSave(raw, this.theme);
        if (parsed.ok) saved = parsed.save.state;
        else this.note(`Could not load your zoo (${parsed.error}); starting a new one`, 'bad');
      }
    } catch (e) {
      this.note(`Storage unavailable, progress won’t be kept (${String(e)})`, 'bad');
    }
    await this.launch(log, saved);
    if (saved) this.note('Welcome back!', 'good');
    else this.note('Welcome to your zoo! Build an enclosure to get started.', 'good');
    this.timer = setInterval(() => {
      this.frame();
    }, 200);
    addEventListener('visibilitychange', this.saveOnHide);
    addEventListener('pagehide', this.saveOnHide);
  }

  private async launch(log: AnswerLog, saved: GameState | undefined): Promise<void> {
    this.unsubscribe?.();
    const game = await Game.create({
      theme: this.theme,
      clock: systemClock,
      log,
      activities: zooActivities,
      breeding: zooBreeding,
      cardGame: zooCardGame,
      ...(saved ? { state: saved } : { seed: Date.now() % 2_147_483_647 }),
    });
    this.game = game;
    this.unsubscribe = game.onChange((state, result) => {
      this.state.set(state);
      if (result.ok) {
        this.pushEvents(result);
        this.scheduleSave();
      }
    });
    this.state.set(game.state);
    // A new zoo (or an old save) gets its first goal before the first briefing.
    if (game.briefingDue()) game.dispatch({ type: 'planDay' });
    this.lastFrame = performance.now();
    this.learnerVersion.update((v) => v + 1);
  }

  ngOnDestroy(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    removeEventListener('visibilitychange', this.saveOnHide);
    removeEventListener('pagehide', this.saveOnHide);
  }

  private readonly saveOnHide = (): void => {
    if (document.visibilityState === 'hidden') void this.save();
  };

  /** Autosave a few seconds after the latest change (at most one pending save). */
  private scheduleSave(): void {
    if (this.saveTimer !== undefined) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      void this.save();
    }, 3000);
  }

  async save(): Promise<void> {
    if (!this.saves || !this.game) return;
    try {
      await this.saves.save(AUTOSAVE, createSave(this.game.state, this.theme, Date.now()));
      this.lastSaved.set(Date.now());
    } catch (e) {
      this.note(`Saving failed: ${String(e)}`, 'bad');
    }
  }

  /** A fresh zoo. The learner's answer history is kept: it belongs to the player, not the zoo. */
  async newGame(): Promise<void> {
    await this.saves?.delete(AUTOSAVE);
    this.feed.set([]);
    this.interruption.set(false);
    this.counter.set(undefined);
    this.breeding.set(undefined);
    this.cafe.set(false);
    this.shop.set(false);
    await this.launch(this.answerLog ?? new InMemoryAnswerLog(), undefined);
    this.note('A new zoo! Your vocabulary progress carries over.', 'good');
    await this.save();
  }

  /** The zoo and the whole answer history, as one file's content. */
  async backup(): Promise<Backup> {
    return createBackup(
      { zoo: createSave(this.core.state, this.theme, Date.now()) },
      await this.allAnswers(),
      Date.now(),
    );
  }

  /**
   * Replaces the zoo and the answer history with a backup's. Checks the whole
   * file first: a bad file changes nothing.
   */
  async restore(raw: unknown): Promise<boolean> {
    const parsed = parseBackup(raw);
    const zoo = parsed.ok ? parseSave(parsed.backup.saves.zoo, this.theme) : undefined;
    if (!parsed.ok || !zoo?.ok) {
      const error = !parsed.ok ? parsed.error : zoo && !zoo.ok ? zoo.error : 'no zoo in the file';
      this.note(`Could not restore the backup: ${error}`, 'bad');
      return false;
    }
    const save = zoo.save;
    const answers = restoredAnswers(
      await this.allAnswers(),
      parsed.backup,
      effectiveScope(parsed.backup, { kind: 'all' }),
    );
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    let log: AnswerLog;
    if (this.answerLog && this.saves) {
      await this.answerLog.replaceAll(answers);
      await this.saves.save(AUTOSAVE, save);
      log = this.answerLog;
    } else {
      const memory = new InMemoryAnswerLog();
      for (const a of answers) await memory.append(a);
      log = memory;
    }
    this.feed.set([]);
    this.interruption.set(false);
    this.minigame.set(undefined);
    this.holdTime.set(false);
    this.counter.set(undefined);
    this.breeding.set(undefined);
    this.cafe.set(false);
    this.shop.set(false);
    await this.launch(log, save.state);
    const when = new Date(parsed.backup.createdAt).toLocaleString();
    this.note(`Backup from ${when} restored (${answers.length} answers)`, 'good');
    this.lastSaved.set(Date.now());
    return true;
  }

  /** All answers, oldest first (only with persistent storage). */
  async allAnswers(): Promise<readonly AnswerRecord[]> {
    return this.answerLog ? this.answerLog.all() : [];
  }

  get core(): Game {
    if (!this.game) throw new Error('game not started');
    return this.game;
  }

  /** Real milliseconds per game hour at speed 1. */
  get tickMs(): number {
    const dayMs = this.theme.pack.balancing['day.lengthMs'] ?? 60_000;
    return dayMs / this.core.balance.dayTicks;
  }

  private frame(): void {
    const now = performance.now();
    const elapsed = now - this.lastFrame;
    this.lastFrame = now;
    if (this.paused() || !this.game) return;
    this.carryMs += elapsed * this.speed();
    // Never run past dawn: the next day waits for its briefing.
    const dayTicks = this.game.balance.dayTicks;
    const toDawn = dayTicks - (this.game.state.tick % dayTicks);
    const ticks = Math.min(Math.floor(this.carryMs / this.tickMs), toDawn);
    if (ticks > 0) {
      this.carryMs -= ticks * this.tickMs;
      this.game.dispatch({ type: 'advance', ticks });
      if (ticks === toDawn) this.carryMs = 0;
    }
  }

  openCounter(activityId: string): void {
    if (this.core.activity(activityId)) this.counter.set(activityId);
  }

  closeCounter(): void {
    this.counter.set(undefined);
  }

  openBreeding(homeUid: string): void {
    this.breeding.set(homeUid);
  }

  closeBreeding(): void {
    this.breeding.set(undefined);
  }

  openCafe(): void {
    this.cafe.set(true);
  }

  closeCafe(): void {
    this.cafe.set(false);
  }

  openShop(): void {
    this.shop.set(true);
  }

  closeShop(): void {
    this.shop.set(false);
  }

  /** Grades a husbandry sentence and has it carried out; learner views recompute. */
  async giveHusbandry(
    order: HusbandryOrder,
    exercise: Parameters<Game['giveHusbandry']>[1],
    tiles: readonly string[],
    responseTimeMs: number,
  ): ReturnType<Game['giveHusbandry']> {
    const result = await this.core.giveHusbandry(order, exercise, tiles, responseTimeMs);
    this.answered();
    return result;
  }

  /** Why an action can't be done, in words (for messages). */
  errorText(error: string): string {
    return errorText(error);
  }

  /** Grades a served order and records it; views of the learner model recompute. */
  async serveOrder(
    order: Order,
    outcome: ServiceOutcome,
    responseTimeMs: number,
  ): Promise<ServeResult> {
    const result = await this.core.serveOrder(order, outcome, responseTimeMs);
    this.answered();
    return result;
  }

  /** Ends the morning briefing: time runs again. */
  startDay(): void {
    this.core.startDay();
    this.lastFrame = performance.now();
  }

  dispatch(action: GameAction): ActionResult {
    const result = this.core.dispatch(action);
    if (!result.ok) this.note(`Can’t do that: ${errorText(result.error)}`, 'bad');
    return result;
  }

  /**
   * Whether an action can be done now; if not, says why (in the news). Checked
   * before a quiz, so nobody answers a question for something that can't happen.
   */
  possible(action: GameAction): boolean {
    const error = this.core.check(action);
    if (error) this.note(`Can’t do that: ${errorText(error)}`, 'bad');
    return error === null;
  }

  dispatchCommand(action: GameAction, grade: GradeResult): ActionResult {
    const result = this.core.dispatchCommand(action, grade);
    if (!result.ok) this.note(`Can’t do that: ${errorText(result.error)}`, 'bad');
    return result;
  }

  answered(): void {
    this.learnerVersion.update((v) => v + 1);
  }

  /**
   * Opens the minigame overlay for an item and resolves with the outcome.
   * Items without a fitting minigame count as a plain success.
   */
  playMinigame(itemId: ItemId, purpose: string): Promise<LanguageOutcome> {
    // Well-known words need no quiz: routine building stays quick, and the
    // result is as good as the learner's mastery.
    if (!this.core.quizNeeded(itemId)) {
      const mastery = this.core.itemMastery(itemId);
      return Promise.resolve(languageOutcome({ score: mastery, severity: 'none' }));
    }
    const plan = this.core.planMinigame(itemId);
    if (!plan) return Promise.resolve(languageOutcome({ score: 1, severity: 'none' }));
    return this.playPlan(plan, purpose);
  }

  /** Opens the minigame overlay for a prepared exercise and resolves with the outcome. */
  playPlan(plan: MinigamePlan, purpose: string): Promise<LanguageOutcome> {
    return new Promise((resolve) => {
      this.minigame.set({
        plan,
        purpose,
        resolve: (outcome) => {
          this.minigame.set(undefined);
          resolve(outcome);
        },
      });
    });
  }

  cancelMinigame(): void {
    this.minigame()?.resolve(FAILED_OUTCOME);
  }

  note(text: string, tone: FeedEntry['tone'] = 'info'): void {
    const state = this.state();
    const day = state ? Math.floor(state.tick / this.core.balance.dayTicks) + 1 : 1;
    this.feed.update((f) => [{ id: ++this.feedId, day, text, tone }, ...f].slice(0, FEED_LIMIT));
  }

  private pushEvents(result: Extract<ActionResult, { ok: true }>): void {
    // Several unlocks at once (a new star) make one card, not a pile.
    const unlocks: Celebration[] = [];
    for (const e of result.events) {
      const line = describeEvent(e, this.theme, result.state);
      if (line) this.note(line.text, line.tone);
      const party = celebrationFor(e, this.theme, result.state);
      if (party && e.type === 'unlocked') unlocks.push(party);
      else if (party) this.celebrate(party);
      if (e.type === 'eventRaised' || e.type === 'questionRaised') this.interruption.set(true);
    }
    const [first] = unlocks;
    if (unlocks.length === 1 && first) this.celebrate(first);
    else if (unlocks.length > 1) {
      this.celebrate({
        icon: '🔓',
        title: `${unlocks.length} new things unlocked`,
        de: unlocks.map((u) => u.de).join(', '),
        en: unlocks.map((u) => u.en).join(', '),
      });
    }
  }

  /** Shows a celebration for a while; at most four at once (the oldest go first). */
  celebrate(c: Celebration): void {
    const id = ++this.celebrationId;
    this.celebrations.update((list) => [...list, { ...c, id }].slice(-4));
    setTimeout(() => {
      this.dismissCelebration(id);
    }, 7000);
  }

  dismissCelebration(id: number): void {
    this.celebrations.update((list) => list.filter((c) => c.id !== id));
  }

  showToast(text: string): void {
    this.toast.set(text);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast.set(undefined);
    }, 5000);
  }
}

function errorText(error: string): string {
  const texts: Readonly<Record<string, string>> = {
    locked: 'not unlocked yet',
    blocked: 'no room there',
    cannotAfford: 'not enough resources',
    noHome: 'needs a home',
    wrongHome: 'can’t live there',
    homeFull: 'that home is full',
    homeOccupied: 'another species lives there',
    occupied: 'someone still lives there',
    nobodyHome: 'nobody lives there',
    notOpen: 'that event is over',
    noStaff: 'your keepers have no time left today (hire more staff)',
    notReady: 'the keepers need more practice: give this order a few more times without mistakes',
    misunderstood: 'the word wasn’t right, so nothing was bought. Try again',
    badSize: 'that size isn’t possible',
    maxLevel: 'that is already the top level',
    underConstruction: 'it is still a construction site: order the workers to build it first',
    notSite: 'there is nothing left to build there',
    alreadyToday: 'that was already done today',
    noCage: 'there is no free breeding cage in this enclosure (place a Zuchtkäfig)',
    sameSex: 'two males or two females won’t have chicks',
    tooYoung: 'chicks are too young for that',
    alreadyPaired: 'those two already share a cage',
    notPaired: 'that bird isn’t in a breeding cage',
    alreadyRecorded: 'that chick is already in the stud book',
    notRecorded: 'enter the chick in the stud book first',
    noMatch: 'that bird doesn’t look the way the letter asks',
    notStarted: 'no card game is running',
    noJetons: 'not enough Jetons',
    noItem: 'you don’t have that',
    unknown: 'unknown',
  };
  return texts[error] ?? error;
}
