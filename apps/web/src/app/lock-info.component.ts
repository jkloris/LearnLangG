import { Component, computed, inject, input } from '@angular/core';
import type { EntityKind, ItemId } from '@sprachzoo/core';
import { conditionText } from './conditions';
import { GameService } from './game.service';
import { MapUi } from './map-ui.service';
import { entityName, percent } from './presentation';

/**
 * Why something is still locked: each condition with its progress, and for
 * words a button that practises exactly those words in the Academy.
 */
@Component({
  selector: 'app-lock-info',
  template: `
    <div class="lock-info">
      @for (rule of rules(); track rule.id) {
        @if ($index > 0) {
          <p class="small muted">or</p>
        }
        <ul>
          @for (c of rule.conditions; track $index) {
            <li [class.good]="c.met">
              {{ c.met ? '✓' : '🔒' }} {{ c.text }}
              @if (c.progress !== undefined && !c.met) {
                <meter min="0" max="1" [value]="c.progress"></meter>
                <small class="muted">{{ c.progressLabel }}</small>
              }
            </li>
          }
        </ul>
        @if (rule.words.length > 0) {
          <button type="button" class="primary" (click)="practise(rule.words)">
            🎓 Practise these words
          </button>
        }
      }
    </div>
  `,
})
export class LockInfoComponent {
  private readonly game = inject(GameService);
  private readonly ui = inject(MapUi);
  readonly kind = input.required<EntityKind>();
  readonly id = input.required<string>();

  readonly rules = computed(() => {
    this.game.state();
    this.game.learnerVersion();
    const theme = this.game.theme;
    return this.game.core.locksOf(this.kind(), this.id()).map((status) => ({
      id: status.rule.id,
      words: status.conditions.flatMap((c) =>
        c.condition.kind === 'words' && !c.met ? c.condition.items : [],
      ),
      conditions: status.conditions.map((c) => {
        const graded = c.condition.kind === 'words' || c.condition.kind === 'vocabMastery';
        return {
          text: conditionText(theme, c.condition),
          met: c.met,
          progress: graded ? Math.min(1, c.current / Math.max(c.required, 0.01)) : undefined,
          progressLabel: graded ? `${percent(c.current)} of ${percent(c.required)}` : '',
        };
      }),
    }));
  });

  practise(words: readonly ItemId[]): void {
    this.ui.practise(words, entityName(this.game.theme, this.kind(), this.id()));
  }
}
