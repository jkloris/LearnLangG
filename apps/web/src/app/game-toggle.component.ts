import { Component, inject } from '@angular/core';
import { GameSwitch, type GameId } from './game-switch';

/** Zoo | Castle: always in the header; switching keeps both games as they are. */
@Component({
  selector: 'app-game-toggle',
  template: `
    <span class="game-toggle" role="group" aria-label="Game">
      @for (g of games; track g.id) {
        <button
          type="button"
          [class.on]="switcher.current() === g.id"
          [attr.aria-pressed]="switcher.current() === g.id"
          [title]="g.title"
          (click)="switcher.go(g.id)"
        >
          <span aria-hidden="true">{{ g.icon }}</span><span class="label">{{ g.label }}</span>
        </button>
      }
    </span>
  `,
})
export class GameToggleComponent {
  readonly switcher = inject(GameSwitch);
  readonly games: readonly { id: GameId; icon: string; label: string; title: string }[] = [
    { id: 'zoo', icon: '🦁', label: 'Zoo', title: 'Your zoo (its time waits while you are away)' },
    { id: 'castle', icon: '🏰', label: 'Castle', title: 'Your castle (turn-based)' },
  ];
}
