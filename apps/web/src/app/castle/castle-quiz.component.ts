import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  type Provider,
} from '@angular/core';
import type { GradeResult } from '@sprachzoo/core';
import { ExerciseComponent } from '../exercise.component';
import { LEARNER, type Learner } from '../learner';
import { CastleService } from './castle.service';
import { pct } from './castle-text';

/** Everything inside the castle answers to the castle: its records are tagged "castle". */
export const CASTLE_LEARNER: Provider = {
  provide: LEARNER,
  useFactory: (): Learner => {
    const castle = inject(CastleService);
    return {
      get theme() {
        return castle.theme;
      },
      async answer(exercise, response, context, ms, hints) {
        const result = await castle.core.tutor.answer(exercise, response, context, ms, hints);
        castle.answered();
        return result;
      },
      rehearse: (exercise, response) => castle.core.tutor.rehearse(exercise, response),
      async markMastered(exercise, context) {
        await castle.core.tutor.markMastered(exercise, context);
        castle.answered();
      },
      note: (text, tone) => {
        castle.note(text, tone);
      },
    };
  },
};

/** The castle's exercises, one after another; a longer run ends with its score. */
@Component({
  selector: 'app-castle-quiz',
  imports: [ExerciseComponent],
  template: `
    @if (castle.quiz(); as q) {
      <div class="overlay castle-overlay">
        <div
          class="dialog castle-dialog"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="q.title"
        >
          <div class="mhead">
            <h2>{{ q.title }}</h2>
            @if (q.plans.length > 1 && !finished()) {
              <span class="muted">{{ step() + 1 }} of {{ q.plans.length }}</span>
            }
          </div>
          @if (!finished()) {
            @if (q.note && step() === 0) {
              <p class="muted">{{ q.note }}</p>
            }
            @for (p of current(); track step()) {
              <app-exercise
                [plan]="p"
                [context]="q.context"
                [timed]="false"
                [training]="q.training ?? false"
                (done)="next($event)"
              />
            }
            <p class="row">
              <button type="button" class="link" (click)="leave()">
                {{ step() === 0 ? 'Cancel' : 'Stop here' }}
              </button>
            </p>
          } @else {
            <p class="big">{{ scoreText() }}</p>
            @if (q.pass !== undefined) {
              <p [class]="passed() ? 'fb ok' : 'fb major'">
                {{ passed() ? 'Passed' : 'Not passed' }} ({{ pctOf(q.pass) }} needed)
              </p>
            }
            <ul class="answers">
              @for (r of results(); track $index) {
                <li [class]="r.severity">
                  {{ r.severity === 'none' ? '✓' : r.severity === 'minor' ? '≈' : '✗' }}
                  {{ r.expected }}
                </li>
              }
            </ul>
            <p class="row">
              <button type="button" class="primary" (click)="finish()" autofocus>Continue</button>
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class CastleQuizComponent {
  readonly castle = inject(CastleService);
  readonly step = signal(0);
  readonly results = signal<readonly GradeResult[]>([]);
  readonly finished = signal(false);
  readonly pctOf = pct;
  readonly current = computed(() => {
    const p = this.castle.quiz()?.plans[this.step()];
    return p ? [p] : [];
  });

  constructor() {
    // A new quiz starts from its first exercise.
    effect(() => {
      this.castle.quiz();
      untracked(() => {
        this.step.set(0);
        this.results.set([]);
        this.finished.set(false);
      });
    });
  }

  readonly score = computed(() => {
    const r = this.results();
    return r.length === 0 ? 0 : this.castle.core.testScore(r);
  });
  readonly passed = computed(() => this.score() >= (this.castle.quiz()?.pass ?? 0));
  readonly scoreText = computed(
    () =>
      `${this.results().filter((r) => r.severity === 'none').length} of ${this.results().length} right · ${pct(this.score())}`,
  );

  next(g: GradeResult): void {
    const q = this.castle.quiz();
    if (!q) return;
    const results = [...this.results(), g];
    this.results.set(results);
    if (results.length >= q.plans.length) {
      if (q.plans.length === 1) q.resolve(results);
      else this.finished.set(true);
      return;
    }
    this.step.set(results.length);
  }

  finish(): void {
    this.castle.quiz()?.resolve([...this.results()]);
  }

  leave(): void {
    const q = this.castle.quiz();
    if (!q) return;
    // Stopped early: nothing is decided (the answers given are still recorded).
    q.resolve(undefined);
  }
}
