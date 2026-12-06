import { computed, Injectable, signal, type OnDestroy } from '@angular/core';
import {
  FAILED_OUTCOME,
  Game,
  InMemoryAnswerLog,
  languageOutcome,
  systemClock,
  type ActionResult,
  type AnswerLog,
  type GameAction,
  type GameState,
  type GradeResult,
  type ItemId,
  type LanguageOutcome,
  type MinigamePlan,
} from '@sprachzoo/core';
import { loadZooTheme } from '@sprachzoo/theme-zoo';
import { describeEvent, type FeedEntry } from './presentation';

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
  readonly paused = computed(() => this.speed() === 0 || this.minigame() !== undefined);

  private game: Game | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastFrame = 0;
  private carryMs = 0;
  private feedId = 0;

  async start(log: AnswerLog = new InMemoryAnswerLog(), saved?: GameState): Promise<void> {
    const game = await Game.create({
      theme: this.theme,
      clock: systemClock,
      log,
      ...(saved ? { state: saved } : { seed: Date.now() % 2_147_483_647 }),
    });
    this.game = game;
    game.onChange((state, result) => {
      this.state.set(state);
      if (result.ok) this.pushEvents(result);
    });
    this.state.set(game.state);
    this.lastFrame = performance.now();
    this.timer = setInterval(() => {
      this.frame();
    }, 200);
  }

  ngOnDestroy(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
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
    const ticks = Math.floor(this.carryMs / this.tickMs);
    if (ticks > 0) {
      this.carryMs -= ticks * this.tickMs;
      this.game.dispatch({ type: 'advance', ticks });
    }
  }

  dispatch(action: GameAction): ActionResult {
    const result = this.core.dispatch(action);
    if (!result.ok) this.note(`Can’t do that: ${errorText(result.error)}`, 'bad');
    return result;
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
    const plan = this.core.planMinigame(itemId);
    if (!plan) return Promise.resolve(languageOutcome({ score: 1, severity: 'none' }));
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
    for (const e of result.events) {
      const line = describeEvent(e, this.theme);
      if (line) this.note(line.text, line.tone);
    }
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
    unknown: 'unknown',
  };
  return texts[error] ?? error;
}
