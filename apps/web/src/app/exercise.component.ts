import {
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
  type OnDestroy,
} from '@angular/core';
import {
  cellKey,
  localText,
  READING_COMPREHENSION,
  type ReadingComprehensionExercise,
  sameStrict,
  topicOf,
  type AnswerContext,
  type GradeResult,
  type MinigamePlan,
} from '@sprachzoo/core';
import { LEARNER } from './learner';
import { TopicCardComponent } from './topic-card.component';
import { altLetter, digitIndex, digitLabel, enterOnButton, shortcutKey } from './keys';
import {
  ERROR_LABELS,
  isArticlePicker,
  isGapFill,
  isSentenceBuilder,
  isTableFill,
  isTranslateWord,
  isWordChoice,
  isWordForm,
  targetName,
} from './presentation';
import { TileBuilderComponent } from './tile-builder.component';

/** One exercise: prompt, optional timer and hints, then feedback. */
@Component({
  selector: 'app-exercise',
  imports: [TileBuilderComponent, TopicCardComponent],
  template: `
    @let ex = plan().exercise;
    <div class="exercise">
      @if (timed() && !grade()) {
        <div class="timer"><div [style.width.%]="timeLeftPct()"></div></div>
      }
      @if (translate(); as t) {
        <p class="prompt">
          Say it in German: <strong>{{ t.prompt.text }}</strong>
        </p>
        <form (submit)="$event.preventDefault(); submit(answer())">
          <input
            #field
            [value]="answer()"
            (input)="answer.set(field.value)"
            [disabled]="!!grade()"
            autocomplete="off"
            spellcheck="false"
            placeholder="der/die/das …"
          />
          @if (!grade()) {
            <button type="submit">Check</button>
          }
        </form>
      }
      @if (articles(); as a) {
        <p class="prompt">
          Which article? <strong class="de">{{ a.prompt.word }}</strong>
        </p>
        <div class="choices">
          @for (option of a.prompt.options; track option; let i = $index) {
            <button
              type="button"
              [disabled]="!!grade()"
              [class.picked]="answer() === option"
              (click)="answer.set(option); submit(option)"
            >
              <kbd>{{ digit(i) }}</kbd> {{ option }}
            </button>
          }
        </div>
      }
      @if (gap(); as gf) {
        @if (cue(); as c) {
          <p class="prompt">{{ c }}</p>
        } @else {
          <p class="prompt">Fill the gap:</p>
        }
        <p class="gap-sentence de">
          {{ gf.prompt.before
          }}<span class="gap" [class.filled]="!!grade()">{{
            grade() ? gf.solution.answer : '…'
          }}</span
          >{{ gf.prompt.after }}
        </p>
        @if (gf.prompt.translation) {
          <p class="muted">{{ gf.prompt.translation }}</p>
        }
        @if (!showChoices() && !grade()) {
          <form class="toolbar" (submit)="$event.preventDefault(); submit(answer())">
            <input
              #field
              class="de"
              [value]="answer()"
              (input)="answer.set(field.value)"
              autocomplete="off"
              spellcheck="false"
              placeholder="type the missing word(s)"
            />
            <button type="submit" [disabled]="answer().trim().length === 0">Check</button>
            <button
              type="button"
              class="link"
              (click)="revealChoices()"
              title="Easier, but the word sticks less"
            >
              show choices
            </button>
          </form>
        } @else {
          <div class="choices">
            @for (option of gf.prompt.options; track option; let i = $index) {
              <button
                type="button"
                class="de"
                [disabled]="!!grade()"
                [class.picked]="answer() === option"
                (click)="answer.set(option); submit(option)"
              >
                <kbd>{{ digit(i) }}</kbd> {{ option }}
              </button>
            }
          </div>
        }
      }
      @if (table(); as tf) {
        <p class="prompt">
          Fill in the table: <strong>{{ tf.prompt.title }}</strong>
        </p>
        <form (submit)="$event.preventDefault(); submit(cells())">
          <table class="forms fill">
            <thead>
              <tr>
                <th></th>
                @for (c of tf.prompt.columns; track $index) {
                  <th>{{ c }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of tf.prompt.rows; track $index; let r = $index) {
                <tr>
                  <th>{{ row.label }}</th>
                  @for (cell of row.cells; track $index; let c = $index) {
                    @if (cell !== null) {
                      <td class="de">{{ cell }}</td>
                    } @else if (grade()) {
                      <td [class]="cellRight(r, c) ? 'cell-right' : 'cell-wrong'">
                        <span class="de">{{ answerAt(r, c) }}</span>
                        @if (!cellRight(r, c) && typedAt(r, c)) {
                          <s class="typed">{{ typedAt(r, c) }}</s>
                        }
                      </td>
                    } @else {
                      <td>
                        <input
                          class="de cell"
                          autocomplete="off"
                          spellcheck="false"
                          [attr.aria-label]="row.label + ', ' + tf.prompt.columns[c]"
                          (input)="setCell(r, c, $any($event.target).value)"
                        />
                      </td>
                    }
                  }
                </tr>
              }
            </tbody>
          </table>
          @if (!grade()) {
            <div class="toolbar">
              <button type="submit">Check</button>
            </div>
          }
        </form>
      }
      @if (choice(); as wc) {
        <p class="prompt">
          @if (wc.prompt.direction === 'target') {
            What does <strong class="de">{{ wc.prompt.word }}</strong> mean?
          } @else {
            Which is German for <strong>{{ wc.prompt.word }}</strong>?
          }
        </p>
        <div class="choices">
          @for (option of wc.prompt.options; track option.itemId; let i = $index) {
            <button
              type="button"
              [class.de]="wc.prompt.direction === 'base'"
              [disabled]="!!grade()"
              [class.picked]="answer() === option.itemId"
              (click)="answer.set(option.itemId); submit(option.itemId)"
            >
              <kbd>{{ digit(i) }}</kbd> {{ option.text }}
            </button>
          }
        </div>
      }
      @if (reading(); as rc) {
        <p class="reading de">{{ rc.prompt.text }}</p>
        <div class="choices column">
          @for (option of rc.prompt.options; track option.id; let i = $index) {
            <button
              type="button"
              [disabled]="!!grade()"
              [class.picked]="answer() === option.id"
              (click)="answer.set(option.id); submit(option.id)"
            >
              <kbd>{{ digit(i) }}</kbd> {{ option.label }}
            </button>
          }
        </div>
        @if (grade()) {
          <p class="muted">{{ rc.solution.translation }}</p>
        }
      }
      @if (tiles(); as sb) {
        <p class="prompt">
          Say in German: <strong>{{ sb.prompt.instruction }}</strong>
        </p>
        <app-tile-builder
          [tiles]="sb.prompt.tiles"
          [disabled]="!!grade()"
          (changed)="placed.set($event)"
          (submit)="submit(placed())"
        />
        @if (!grade()) {
          <div class="toolbar">
            <button type="button" (click)="submit(placed())" [disabled]="placed().length === 0">
              Check
            </button>
          </div>
        }
      }
      @if (!grade() && ex.hints.length > 0) {
        <div class="hints">
          @for (hint of ex.hints.slice(0, hintsUsed()); track $index) {
            <span class="hint de">{{ hint }}</span>
          }
          @if (hintsUsed() < ex.hints.length) {
            <button type="button" class="link" (click)="hintsUsed.set(hintsUsed() + 1)">
              Hint ({{ ex.hints.length - hintsUsed() }} left)
            </button>
          }
        </div>
      }
      @if (masterable(); as word) {
        <p class="mark-known">
          @if (markedKnown()) {
            <span class="marked" role="status"
              >✓ Marked as mastered: <span class="de">{{ word }}</span></span
            >
          } @else {
            <button
              type="button"
              title="You won’t be quizzed on it for a while. A wrong answer later brings it back."
              (click)="markMastered()"
            >
              @if (grade()) {
                ✓ I know <span class="de">{{ word }}</span> — mark as mastered
              } @else {
                ✓ I already know this word — mark as mastered
              }
            </button>
            <small class="muted"><kbd>Alt</kbd>+<kbd>M</kbd></small>
          }
        </p>
      }
      @if (!grade()) {
        <p class="muted keys">
          Keys:
          @if (choiceCount() > 0) {
            1–{{ choiceCount() }} pick ·
          } @else {
            Enter checks ·
          }
          @if (ex.hints.length > hintsUsed()) {
            Tab to leave the field, then H for a hint ·
          }
          @if (gap() && !showChoices()) {
            Tab, then C shows choices ·
          }
          Enter goes on
        </p>
      }
      @if (grade(); as g) {
        <div class="feedback" [class]="g.verdict">
          <strong>{{ verdictText(g) }}</strong>
          @if (g.verdict !== 'correct' && !table()) {
            <span>
              Answer: <span class="de">{{ g.expected }}</span></span
            >
          }
          <ul [hidden]="!!table()">
            @for (e of g.errors; track $index) {
              <li>
                {{ errorLabel(e.code) }}
                @if (e.actual && e.expected) {
                  : <s class="de">{{ e.actual }}</s> → <span class="de">{{ e.expected }}</span>
                }
                <small>({{ e.severity }})</small>
              </li>
            }
          </ul>
          @if (why(); as w) {
            <p class="note why"><strong>Why not?</strong> {{ w }}</p>
          }
          @if (gap()?.solution?.note; as note) {
            <p class="note">{{ note }}</p>
          }
          @if (topic(); as t) {
            @if (showRule()) {
              <app-topic-card [topic]="t" />
            } @else {
              <button type="button" class="link" (click)="showRule.set(true)">
                📖 The rule: {{ topicName() }}
              </button>
            }
          }
          <button type="button" (click)="done.emit(g)" #next>Continue</button>
        </div>
      }
    </div>
  `,
})
export class ExerciseComponent implements OnDestroy {
  private readonly learner = inject(LEARNER);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly plan = input.required<MinigamePlan>();
  readonly context = input.required<AnswerContext>();
  readonly timed = input(true);
  /** Free training: answers are graded but not recorded. */
  readonly training = input(false);
  readonly done = output<GradeResult>();
  /** Offer "I know this word": only where the player chooses what to practise (Academy). */
  readonly canMarkMastered = input(false);
  /** The word was marked as mastered; carries the grade if it had been answered already. */
  readonly mastered = output<GradeResult | undefined>();

  readonly answer = signal('');
  readonly hintsUsed = signal(0);
  readonly grade = signal<GradeResult | undefined>(undefined);
  readonly timeLeftPct = signal(100);
  readonly translate = computed(() => {
    const e = this.plan().exercise;
    return isTranslateWord(e) ? e : undefined;
  });
  readonly articles = computed(() => {
    const e = this.plan().exercise;
    return isArticlePicker(e) ? e : undefined;
  });
  readonly gap = computed(() => {
    const e = this.plan().exercise;
    return isGapFill(e) ? e : undefined;
  });
  readonly choice = computed(() => {
    const e = this.plan().exercise;
    return isWordChoice(e) ? e : undefined;
  });
  readonly tiles = computed(() => {
    const e = this.plan().exercise;
    return isSentenceBuilder(e) ? e : undefined;
  });
  readonly table = computed(() => {
    const e = this.plan().exercise;
    return isTableFill(e) ? e : undefined;
  });
  readonly reading = computed(() => {
    const e = this.plan().exercise;
    return e.typeId === READING_COMPREHENSION ? (e as ReadingComprehensionExercise) : undefined;
  });
  /** Typed table cells, keyed `<row>.<column>`. */
  readonly cells = signal<Readonly<Record<string, string>>>({});
  setCell(r: number, c: number, value: string): void {
    this.cells.update((x) => ({ ...x, [cellKey(r, c)]: value }));
  }
  answerAt(r: number, c: number): string {
    return this.table()?.solution.answers[cellKey(r, c)] ?? '';
  }
  typedAt(r: number, c: number): string {
    return (this.cells()[cellKey(r, c)] ?? '').trim();
  }
  cellRight(r: number, c: number): boolean {
    return sameStrict(this.learner.theme.profile, this.typedAt(r, c), this.answerAt(r, c));
  }
  /** What a word-form question asks ("The plural of der Löwe …"). */
  readonly cue = computed(() => {
    const e = this.plan().exercise;
    return isWordForm(e) ? e.prompt.cue : undefined;
  });
  /** Why the given wrong answer is wrong, when the exercise knows that answer. */
  readonly why = computed(() => {
    const g = this.grade();
    const gf = this.gap();
    if (!g || !gf || g.verdict === 'correct') return undefined;
    const profile = this.learner.theme.profile;
    return gf.solution.distractors.find((d) => sameStrict(profile, d.text, g.normalizedResponse))
      ?.why;
  });
  /**
   * The grammar topic behind the exercise, for the rule card: the concept of
   * the mistake if it has a topic, else what the exercise practises.
   */
  readonly topic = computed(() => {
    const g = this.grade();
    if (!g) return undefined;
    const profile = this.learner.theme.profile;
    const gf = this.gap();
    const sb = this.tiles();
    const tf = this.table();
    const practised = tf
      ? [tf.solution.concept]
      : gf
        ? [gf.solution.concept]
        : sb
          ? (sb.solution.concepts ?? [])
          : this.articles()
            ? [profile.concepts.gender]
            : [];
    const candidates = [...g.errors.flatMap((x) => x.concepts), ...practised];
    for (const c of candidates) {
      const t = topicOf(profile, c);
      if (t) return t;
    }
    return undefined;
  });
  readonly topicName = computed(() => {
    const t = this.topic();
    return t ? (localText(t.name, 'en') ?? '') : '';
  });
  readonly showRule = signal(false);
  /** Words placed so far (sentence exercises). */
  readonly placed = signal<readonly string[]>([]);
  /** Gap fills are typed; the choices are shown only on request (it counts as a hint). */
  readonly showChoices = signal(false);
  readonly digit = digitLabel;

  /** The options the number keys pick from (in display order), with what each submits. */
  private readonly choices = computed((): readonly string[] => {
    const a = this.articles();
    if (a) return a.prompt.options;
    const gf = this.gap();
    if (gf) return this.showChoices() ? gf.prompt.options : [];
    const rc = this.reading();
    if (rc) return rc.prompt.options.map((o) => o.id);
    const wc = this.choice();
    return wc ? wc.prompt.options.map((o) => o.itemId) : [];
  });
  readonly choiceCount = computed(() => Math.min(10, this.choices().length));

  /** The single word this exercise is about, if it can be marked as mastered. */
  readonly masterable = computed(() => {
    if (!this.canMarkMastered()) return undefined;
    const ids = this.plan().exercise.itemIds;
    const [id] = ids;
    const item =
      ids.length === 1 && id !== undefined ? this.learner.theme.items.get(id) : undefined;
    return item?.kind === 'word' ? targetName(this.learner.theme, item.id) : undefined;
  });

  /** Shown for a moment after marking, before the next question. */
  readonly markedKnown = signal(false);

  async markMastered(): Promise<void> {
    if (this.marking) return;
    this.marking = true;
    this.stopTimer();
    const graded = this.grade();
    const plan = this.plan();
    await this.learner.markMastered(plan.exercise, this.context());
    this.learner.note(`Marked as mastered: ${this.masterable() ?? ''}`, 'good');
    this.markedKnown.set(true);
    setTimeout(() => {
      // Still the same question (the player may have moved on meanwhile)?
      if (this.plan() === plan) this.mastered.emit(graded);
    }, 900);
  }

  revealChoices(): void {
    this.showChoices.set(true);
    this.hintsUsed.update((n) => n + 1);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    // Alt+M works while typing an answer; plain M only outside the answer field.
    if (altLetter(this.host.nativeElement, e, 'm') && this.masterable() !== undefined) {
      e.preventDefault();
      void this.markMastered();
      return;
    }
    const key = shortcutKey(this.host.nativeElement, e);
    if (key === undefined) return;
    if ((key === 'm' || key === 'M') && this.masterable() !== undefined) {
      e.preventDefault();
      void this.markMastered();
      return;
    }
    const g = this.grade();
    if (g) {
      if (key !== 'Enter' || enterOnButton(e)) return;
      this.done.emit(g);
    } else if (this.tiles()) {
      return; // the tile builder has its own keys
    } else {
      const i = digitIndex(key);
      const pick = i === undefined ? undefined : this.choices()[i];
      const hints = this.plan().exercise.hints.length;
      if (pick !== undefined) {
        this.answer.set(pick);
        void this.submit(pick);
      } else if ((key === 'h' || key === 'H') && this.hintsUsed() < hints) {
        this.hintsUsed.update((n) => n + 1);
      } else if ((key === 'c' || key === 'C') && this.gap() && !this.showChoices()) {
        this.revealChoices();
      } else {
        return;
      }
    }
    e.preventDefault();
  }

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly next = viewChild<ElementRef<HTMLButtonElement>>('next');
  private started = performance.now();
  private timer: ReturnType<typeof setInterval> | undefined;
  private submitting = false;
  private marking = false;

  constructor() {
    // Restart for each new plan (the Academy reuses the component).
    effect(() => {
      this.plan();
      this.answer.set('');
      this.placed.set([]);
      this.hintsUsed.set(0);
      this.showChoices.set(false);
      this.showRule.set(false);
      this.cells.set({});
      this.grade.set(undefined);
      this.submitting = false;
      this.marking = false;
      this.markedKnown.set(false);
      this.started = performance.now();
      this.timeLeftPct.set(100);
      this.stopTimer();
      if (this.timed()) {
        this.timer = setInterval(() => {
          this.tickTimer();
        }, 100);
      }
      setTimeout(() => {
        const field = this.field()?.nativeElement;
        if (field) field.focus();
        else this.host.nativeElement.querySelector<HTMLInputElement>('input.cell')?.focus();
      });
    });
    effect(() => {
      if (this.grade()) setTimeout(() => this.next()?.nativeElement.focus());
    });
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  private stopTimer(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }

  private tickTimer(): void {
    const left = 1 - (performance.now() - this.started) / this.plan().timeLimitMs;
    this.timeLeftPct.set(Math.max(0, left * 100));
    if (left <= 0) {
      void this.submit(this.tiles() ? this.placed() : this.table() ? this.cells() : this.answer());
    }
  }

  async submit(response: unknown): Promise<void> {
    if (this.submitting || this.grade()) return;
    this.submitting = true;
    this.stopTimer();
    if (this.training()) {
      this.grade.set(this.learner.rehearse(this.plan().exercise, response));
      return;
    }
    const result = await this.learner.answer(
      this.plan().exercise,
      response,
      this.context(),
      performance.now() - this.started,
      this.hintsUsed(),
    );
    this.grade.set(result.grade);
  }

  verdictText(g: GradeResult): string {
    if (g.verdict === 'correct') return 'Correct!';
    const tf = this.table();
    if (tf) {
      const total = Object.keys(tf.solution.answers).length;
      const wrong = g.errors.filter((e) => e.severity === 'major').length;
      const slips = g.errors.length - wrong;
      return `${total - wrong - slips} of ${total} right${slips > 0 ? `, ${slips} with a small slip` : ''}.`;
    }
    return g.verdict === 'partial' ? 'Almost — small mistakes.' : 'Not quite.';
  }

  errorLabel(code: GradeResult['errors'][number]['code']): string {
    return ERROR_LABELS[code];
  }
}
