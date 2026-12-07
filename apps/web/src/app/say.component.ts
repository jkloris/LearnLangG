import { Component, input, output, signal, type OnInit } from '@angular/core';
import type { GradeResult, SentenceBuilderExercise } from '@sprachzoo/core';
import { FocusDirective } from './focus.directive';
import { ERROR_LABELS } from './presentation';
import { TileBuilderComponent } from './tile-builder.component';

export interface SaidSentence {
  readonly tiles: readonly string[];
  readonly ms: number;
}

/**
 * Say one sentence in German with word tiles: a reply to an event, directions
 * for a visitor. The parent grades it and passes the grade back for feedback.
 */
@Component({
  selector: 'app-say',
  imports: [FocusDirective, TileBuilderComponent],
  template: `
    <p class="prompt">
      {{ lead() }} <strong>{{ instruction() }}</strong>
    </p>
    <app-tile-builder
      [tiles]="exercise().prompt.tiles"
      [disabled]="!!grade()"
      (changed)="placed.set($event)"
      (submit)="submit()"
    />
    @if (grade(); as g) {
      <div class="feedback" [class]="g.verdict">
        <strong [class]="tone()">{{ message() }}</strong>
        @if (g.verdict !== 'correct') {
          <span>
            Correct: <span class="de">{{ g.expected }}</span></span
          >
        }
        <ul>
          @for (e of g.errors; track $index) {
            <li>
              {{ label(e.code) }}
              @if (e.actual && e.expected) {
                : <s class="de">{{ e.actual }}</s> → <span class="de">{{ e.expected }}</span>
              }
            </li>
          }
        </ul>
        <button type="button" appFocus (click)="closed.emit()">Continue</button>
      </div>
    } @else {
      <div class="toolbar">
        <button type="button" (click)="submit()" [disabled]="placed().length === 0">Say it</button>
        <button type="button" class="link" (click)="closed.emit()">cancel</button>
      </div>
    }
  `,
})
export class SayComponent implements OnInit {
  readonly exercise = input.required<SentenceBuilderExercise>();
  /** What to say, in the base language (or the question being answered). */
  readonly instruction = input.required<string>();
  readonly lead = input('Say in German:');
  readonly grade = input<GradeResult | undefined>(undefined);
  readonly message = input('');
  readonly tone = input<'good' | 'bad' | 'info'>('info');
  readonly said = output<SaidSentence>();
  readonly closed = output();

  readonly placed = signal<readonly string[]>([]);
  private started = 0;

  ngOnInit(): void {
    this.started = performance.now();
  }

  submit(): void {
    this.said.emit({ tiles: this.placed(), ms: performance.now() - this.started });
  }

  label(code: GradeResult['errors'][number]['code']): string {
    return ERROR_LABELS[code];
  }
}
