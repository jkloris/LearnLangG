import { Component, computed, inject, signal } from '@angular/core';
import { CommandsComponent } from './commands.component';
import { GameService } from './game.service';
import { formatCost } from './presentation';

/**
 * The morning briefing: the keepers' report and the director's letter in
 * German, then the day's orders. Time waits until the player starts the day.
 */
@Component({
  selector: 'app-briefing',
  imports: [CommandsComponent],
  template: `
    @let b = briefing();
    <h2>Morning briefing — day {{ b.day + 1 }}</h2>
    <div class="briefing">
      <div class="report">
        <h3>The keepers report</h3>
        <ul>
          @for (l of b.lines; track $index) {
            <li>
              <span class="de">{{ l.text }}</span>
              @if (translate()) {
                <br /><small class="muted">{{ l.translation }}</small>
              }
            </li>
          }
        </ul>
        @if (b.goal; as g) {
          <div class="letter">
            <h3>A letter from the director</h3>
            <p class="de">Guten Morgen! {{ g.text }}</p>
            @if (translate()) {
              <p class="muted small">{{ g.translation }}</p>
            }
            <p class="small">
              Reward: {{ reward(g.reward) }} ·
              @if (g.done) {
                <strong class="good">done ✓</strong>
              } @else {
                progress {{ g.progress }}/{{ g.required }}
              }
            </p>
          </div>
        }
        <label class="small">
          <input type="checkbox" [checked]="translate()" (change)="translate.set(!translate())" />
          show translations
        </label>
      </div>
      <div class="orders">
        <h3>Today's orders</h3>
        <p class="muted small">
          Keepers' time: {{ b.work.used }}/{{ b.work.capacity }} jobs. Nothing gets done unless you
          say so — feed, water and clean where the report says it's needed.
        </p>
        <app-commands [compact]="true" />
      </div>
    </div>
    <div class="toolbar">
      <button type="button" class="primary" (click)="game.startDay()">Start the day</button>
    </div>
  `,
})
export class BriefingComponent {
  readonly game = inject(GameService);
  readonly translate = signal(false);

  readonly briefing = computed(() => {
    this.game.state();
    return this.game.core.briefing();
  });

  reward(r: Readonly<Record<string, number>>): string {
    return formatCost(this.game.theme, r);
  }
}
