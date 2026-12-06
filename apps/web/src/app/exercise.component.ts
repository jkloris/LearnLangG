import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  type OnDestroy,
} from '@angular/core';
import type { AnswerContext, GradeResult, MinigamePlan } from '@sprachzoo/core';
import { GameService } from './game.service';
import { ERROR_LABELS, isArticlePicker, isTranslateWord } from './presentation';

/** One exercise: prompt, optional timer and hints, then feedback. */
@Component({
  selector: 'app-exercise',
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
          @for (option of a.prompt.options; track option) {
            <button
              type="button"
              [disabled]="!!grade()"
              [class.picked]="answer() === option"
              (click)="answer.set(option); submit(option)"
            >
              {{ option }}
            </button>
          }
        </div>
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
      @if (grade(); as g) {
        <div class="feedback" [class]="g.verdict">
          <strong>{{ verdictText(g) }}</strong>
          @if (g.verdict !== 'correct') {
            <span>
              Answer: <span class="de">{{ g.expected }}</span></span
            >
          }
          <ul>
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
          <button type="button" (click)="done.emit(g)" #next>Continue</button>
        </div>
      }
    </div>
  `,
})
export class ExerciseComponent implements OnDestroy {
  private readonly game = inject(GameService);
  readonly plan = input.required<MinigamePlan>();
  readonly context = input.required<AnswerContext>();
  readonly timed = input(true);
  readonly done = output<GradeResult>();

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

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly next = viewChild<ElementRef<HTMLButtonElement>>('next');
  private started = performance.now();
  private timer: ReturnType<typeof setInterval> | undefined;
  private submitting = false;

  constructor() {
    // Restart for each new plan (the Academy reuses the component).
    effect(() => {
      this.plan();
      this.answer.set('');
      this.hintsUsed.set(0);
      this.grade.set(undefined);
      this.submitting = false;
      this.started = performance.now();
      this.timeLeftPct.set(100);
      this.stopTimer();
      if (this.timed()) {
        this.timer = setInterval(() => {
          this.tickTimer();
        }, 100);
      }
      setTimeout(() => this.field()?.nativeElement.focus());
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
    if (left <= 0) void this.submit(this.answer());
  }

  async submit(response: string): Promise<void> {
    if (this.submitting || this.grade()) return;
    this.submitting = true;
    this.stopTimer();
    const result = await this.game.core.answer(
      this.plan().exercise,
      response,
      this.context(),
      performance.now() - this.started,
      this.hintsUsed(),
    );
    this.game.answered();
    this.grade.set(result.grade);
  }

  verdictText(g: GradeResult): string {
    if (g.verdict === 'correct') return 'Correct!';
    return g.verdict === 'partial' ? 'Almost — small mistakes.' : 'Not quite.';
  }

  errorLabel(code: GradeResult['errors'][number]['code']): string {
    return ERROR_LABELS[code];
  }
}
