import { Component, inject } from '@angular/core';
import { GameService } from './game.service';

const COLORS = ['#f2c14e', '#f06aa0', '#4f9bd9', '#5aa84a', '#e8772e', '#7a5bc4'];

/** A burst of confetti pieces: position, delay and colour, fixed per card. */
const PIECES = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 40) / 100,
  drift: ((i * 29) % 60) - 30,
  color: COLORS[i % COLORS.length] ?? '#f2c14e',
  round: i % 3 === 0,
}));

/**
 * Big moments (a goal met, an achievement, a new animal or a baby) pop up as
 * cards with confetti, the German line large, its translation small. They go
 * by themselves; a click closes them early. Time keeps running.
 */
@Component({
  selector: 'app-celebrations',
  template: `
    <div class="celebrations" aria-live="polite">
      @for (c of game.celebrations(); track c.id) {
        <button type="button" class="celebration" (click)="game.dismissCelebration(c.id)">
          <span class="confetti" aria-hidden="true">
            @for (p of pieces; track $index) {
              <i
                [style.left.%]="p.left"
                [style.background]="p.color"
                [style.animation-delay.s]="p.delay"
                [style.--drift]="p.drift + 'px'"
                [class.round]="p.round"
              ></i>
            }
          </span>
          <span class="icon">{{ c.icon }}</span>
          <span class="body">
            <strong>{{ c.title }}</strong>
            @if (c.de) {
              <span class="de big">{{ c.de }}</span>
            }
            @if (c.en && c.en !== c.de) {
              <small class="muted">{{ c.en }}</small>
            }
            @if (c.detail) {
              <small class="reward">{{ c.detail }}</small>
            }
          </span>
        </button>
      }
    </div>
  `,
})
export class CelebrationsComponent {
  readonly game = inject(GameService);
  readonly pieces = PIECES;
}
