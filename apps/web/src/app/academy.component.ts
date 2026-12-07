import { Component, computed, inject, signal } from '@angular/core';
import type { GradeResult, MinigamePlan } from '@sprachzoo/core';
import { ExerciseComponent } from './exercise.component';
import { GameService } from './game.service';
import { percent } from './presentation';

/**
 * Untimed drills on due, weak and new words. A good session (≥ 70 %) raises the
 * zoo's visitor appeal a little, so studying pays off in the game too.
 */
@Component({
  selector: 'app-academy',
  imports: [ExerciseComponent],
  template: `
    <section>
      <h2>Academy</h2>
      @if (current(); as plan) {
        <p class="muted">Question {{ index() + 1 }} of {{ plans().length }}</p>
        <app-exercise [plan]="plan" context="academy" [timed]="false" (done)="next($event)" />
      } @else if (summary(); as s) {
        <p>
          Session done: {{ s.correct }} / {{ s.total }} correct ({{ percent(s.accuracy) }}).
          @if (s.accuracy >= 0.7) {
            Your keepers learned something — visitors like that.
          } @else {
            Keep practising: 70 % earns an appeal bonus.
          }
        </p>
        <div class="choices">
          <button type="button" (click)="start('words')">Vocabulary session</button>
          <button type="button" (click)="start('grammar')">Grammar session</button>
        </div>
      } @else {
        <p>
          <strong>Vocabulary:</strong> ten quick questions on words you are about to forget, words
          you often get wrong, and some new ones.
        </p>
        <p>
          <strong>Grammar:</strong> eight sentences about your zoo — cases, prepositions, adjective
          endings, verb forms and word order — chosen from what you get wrong most.
        </p>
        <div class="choices">
          <button type="button" (click)="start('words')">Vocabulary session</button>
          <button type="button" (click)="start('grammar')">Grammar session</button>
        </div>
      }
    </section>
  `,
})
export class AcademyComponent {
  private readonly game = inject(GameService);
  readonly plans = signal<readonly MinigamePlan[]>([]);
  readonly index = signal(0);
  readonly results = signal<readonly GradeResult[]>([]);
  readonly summary = signal<{ correct: number; total: number; accuracy: number } | undefined>(
    undefined,
  );
  readonly current = computed(() => this.plans()[this.index()]);
  readonly percent = percent;

  start(kind: 'words' | 'grammar'): void {
    this.summary.set(undefined);
    this.results.set([]);
    this.index.set(0);
    this.plans.set(
      kind === 'words' ? this.game.core.academySession(10) : this.game.core.grammarSession(8),
    );
  }

  next(grade: GradeResult): void {
    this.results.update((r) => [...r, grade]);
    if (this.index() + 1 < this.plans().length) {
      this.index.update((i) => i + 1);
      return;
    }
    const results = this.results();
    const correct = results.filter((r) => r.verdict === 'correct').length;
    const accuracy =
      results.length === 0 ? 0 : results.reduce((s, r) => s + r.score, 0) / results.length;
    this.summary.set({ correct, total: results.length, accuracy });
    this.plans.set([]);
    this.game.dispatch({ type: 'academyReward', accuracy, answers: results.length });
  }
}
