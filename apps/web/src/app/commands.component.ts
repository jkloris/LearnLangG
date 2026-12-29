import { Component, computed, inject, input, signal, type OnDestroy } from '@angular/core';
import type {
  ActionResult,
  CommandOption,
  GradeResult,
  SentenceBuilderExercise,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { FocusDirective } from './focus.directive';
import {
  COMMAND_ICONS,
  ERROR_LABELS,
  ORDER_VERBS,
  orderLabel,
  VERB_OF,
  type OrderVerb,
  type VerbId,
} from './presentation';
import { TileBuilderComponent } from './tile-builder.component';

interface Outcome {
  readonly grade: GradeResult;
  readonly message: string;
  readonly tone: 'good' | 'bad' | 'info';
}

/**
 * Give orders in German. First choose what to do from a short, fixed list of
 * verbs, then where (or click a thing on the map: the inspector shows only its
 * verbs). Then say it: the sentence for exactly that order is built from word
 * tiles. How well decides what happens: right → done now, small slip → done
 * later, wrong word → misunderstood (and it costs money).
 */
@Component({
  selector: 'app-commands',
  imports: [FocusDirective, TileBuilderComponent],
  template: `
    <section>
      @if (!compact()) {
        <h2>Commands</h2>
      }
      @if (!active()) {
        @if (!compact()) {
          <p class="muted">
            Give your staff orders in German. Correct sentences are carried out at once, small slips
            take longer, and a wrong word means nobody understands you.
          </p>
        }
        @if (pending() > 0) {
          <p class="muted">{{ pending() }} order(s) in progress…</p>
        }
        @if (here() && verbs().length > 0) {
          <h4>Orders</h4>
        }
        @if (!here() && options().length === 0) {
          <p class="muted">No orders possible right now.</p>
        }
        <div class="verbs">
          @for (v of verbs(); track v.id) {
            <button
              type="button"
              class="verb"
              [class.on]="verb() === v.id"
              [disabled]="count(v.id) === 0"
              [title]="v.en"
              (click)="pickVerb(v)"
            >
              <span class="icon" aria-hidden="true">{{ v.icon }}</span>
              <span class="de">{{ v.de }}</span>
              @if (!here() && count(v.id) > 0) {
                <small class="count">{{ count(v.id) }}</small>
              }
            </button>
          }
        </div>
        @if (verb(); as v) {
          <div class="choices column">
            @for (o of ofVerb(v); track o.id) {
              <button type="button" class="command" (click)="start(o)">
                <span class="icon" aria-hidden="true">{{ icon(o) }}</span>
                <span class="de">{{ orderText(o) }}</span>
                <small class="level">{{ o.cefr }}</small>
              </button>
            } @empty {
              <p class="muted">Nothing to do for that right now.</p>
            }
          </div>
        }
        @if (!here() && !compact()) {
          <p class="muted small">Or click something on the map to see what can be done there.</p>
        }
      } @else {
        @let a = active()!;
        <p class="prompt">
          Say in German: <strong>{{ a.option.instruction }}</strong>
        </p>
        @if (!outcome()) {
          <div class="timer"><div [style.width.%]="timeLeftPct()"></div></div>
        }
        <app-tile-builder
          [tiles]="a.exercise.prompt.tiles"
          [disabled]="!!outcome()"
          (changed)="placed.set($event)"
          (submit)="submit()"
        />
        @if (outcome(); as o) {
          <div class="feedback" [class]="o.grade.verdict">
            <strong [class]="o.tone">{{ o.message }}</strong>
            @if (o.grade.verdict !== 'correct') {
              <span>
                Correct: <span class="de">{{ o.grade.expected }}</span></span
              >
            }
            <ul>
              @for (e of o.grade.errors; track $index) {
                <li>
                  {{ label(e.code) }}
                  @if (e.actual && e.expected) {
                    : <s class="de">{{ e.actual }}</s> →
                    <span class="de">{{ e.expected }}</span>
                  }
                </li>
              }
            </ul>
            <button type="button" appFocus (click)="close()">Continue</button>
          </div>
        } @else {
          <div class="toolbar">
            <button type="button" (click)="submit()" [disabled]="placed().length === 0">
              Give the order
            </button>
            <button type="button" class="link" (click)="close()">cancel</button>
          </div>
        }
      }
    </section>
  `,
  styles: `
    .verbs {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
      gap: 0.35rem;
      margin: 0.4rem 0;
    }
    .verb {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
      text-align: left;
    }
    .verb.on {
      outline: 3px solid var(--accent);
    }
    .verb .count {
      margin-left: auto;
      opacity: 0.7;
    }
  `,
})
export class CommandsComponent implements OnDestroy {
  private readonly game = inject(GameService);
  /** Only orders about this structure (e.g. from the inspector). */
  readonly homeUid = input<string | undefined>(undefined);
  /** Only these actions (e.g. care orders in the morning briefing). */
  readonly actions = input<readonly string[] | undefined>(undefined);
  /** Without heading and explanation, for embedding. */
  readonly compact = input(false);

  readonly active = signal<
    { option: CommandOption; exercise: SentenceBuilderExercise; timeLimitMs: number } | undefined
  >(undefined);
  readonly placed = signal<readonly string[]>([]);
  readonly outcome = signal<Outcome | undefined>(undefined);
  readonly timeLeftPct = signal(100);
  readonly pending = computed(() => this.game.state()?.pending.length ?? 0);
  readonly options = computed(() => {
    this.game.state();
    const home = this.homeUid();
    const actions = this.actions();
    return this.game.core
      .commandOptions()
      .filter((o) => home === undefined || about(o, home))
      .filter((o) => actions === undefined || actions.includes(o.action.type));
  });

  /** In the inspector: only this thing's verbs. In the panel: the whole fixed list. */
  readonly here = computed(() => this.homeUid() !== undefined);
  readonly verbs = computed<readonly OrderVerb[]>(() =>
    this.here() ? ORDER_VERBS.filter((v) => this.count(v.id) > 0) : ORDER_VERBS,
  );

  /** The verb picked, for the thing it was picked for (a new selection starts afresh). */
  private readonly picked = signal<{ verb: VerbId; home: string | undefined } | undefined>(
    undefined,
  );
  readonly verb = computed(() => {
    const p = this.picked();
    return p && p.home === this.homeUid() ? p.verb : undefined;
  });

  /** Orders by verb; things on the map (a home, a site) before kinds (a new building). */
  private readonly byVerb = computed(() => {
    const map = new Map<VerbId, CommandOption[]>();
    const placed = (o: CommandOption): number => (o.homeUid === undefined ? 1 : 0);
    for (const o of [...this.options()].sort((a, b) => placed(a) - placed(b))) {
      const v = VERB_OF[o.kind];
      map.set(v, [...(map.get(v) ?? []), o]);
    }
    return map;
  });

  private started = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private submitting = false;

  ngOnDestroy(): void {
    this.stop();
    this.game.holdTime.set(false);
  }

  start(option: CommandOption): void {
    const plan = this.game.core.planCommand(option);
    this.active.set({ option, exercise: plan.exercise, timeLimitMs: plan.timeLimitMs });
    this.placed.set([]);
    this.outcome.set(undefined);
    this.submitting = false;
    this.started = performance.now();
    this.timeLeftPct.set(100);
    this.game.holdTime.set(true);
    this.stop();
    this.timer = setInterval(() => {
      const left = 1 - (performance.now() - this.started) / plan.timeLimitMs;
      this.timeLeftPct.set(Math.max(0, left * 100));
      if (left <= 0) void this.submit();
    }, 100);
  }

  async submit(): Promise<void> {
    const a = this.active();
    if (!a || this.submitting || this.outcome()) return;
    this.submitting = true;
    this.stop();
    const { submission, action } = await this.game.core.giveCommand(
      a.option,
      a.exercise,
      this.placed(),
      performance.now() - this.started,
    );
    this.game.answered();
    this.outcome.set({ grade: submission.grade, ...describe(submission.grade, action) });
  }

  close(): void {
    this.stop();
    this.active.set(undefined);
    this.outcome.set(undefined);
    this.game.holdTime.set(false);
  }

  count(verb: VerbId): number {
    return this.byVerb().get(verb)?.length ?? 0;
  }

  ofVerb(verb: VerbId): readonly CommandOption[] {
    return this.byVerb().get(verb) ?? [];
  }

  /** A verb: its places to choose from; on a thing with just one such order, say it at once. */
  pickVerb(v: OrderVerb): void {
    const home = this.homeUid();
    const [only, ...more] = this.ofVerb(v.id);
    if (home !== undefined && only && more.length === 0) {
      this.start(only);
      return;
    }
    this.picked.set(this.verb() === v.id ? undefined : { verb: v.id, home });
  }

  icon(o: CommandOption): string {
    return COMMAND_ICONS[o.kind];
  }

  orderText(o: CommandOption): string {
    return orderLabel(this.game.theme, o, this.game.state());
  }

  label(code: GradeResult['errors'][number]['code']): string {
    return ERROR_LABELS[code];
  }

  private stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}

/** Whether an order is about a structure (a move is about both homes). */
function about(o: CommandOption, uid: string): boolean {
  return o.homeUid === uid || (o.action.type === 'relocate' && o.action.from === uid);
}

function describe(
  grade: GradeResult,
  action: ActionResult | undefined,
): Pick<Outcome, 'message' | 'tone'> {
  if (!action) return { message: 'Too late: that order no longer makes sense.', tone: 'info' };
  if (!action.ok)
    return { message: `Understood, but it can’t be done (${action.error}).`, tone: 'bad' };
  if (grade.severity === 'none') return { message: 'Understood! Done.', tone: 'good' };
  if (grade.severity === 'minor') {
    return {
      message: 'Understood, despite small mistakes — it will take a little longer.',
      tone: 'info',
    };
  }
  return { message: 'Your staff didn’t understand. That cost some money.', tone: 'bad' };
}
