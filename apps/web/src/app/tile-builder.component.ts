import { Component, computed, effect, input, output, signal } from '@angular/core';

interface Tile {
  readonly key: number;
  readonly text: string;
}

/**
 * Word tiles: click words below to append them to the sentence, click a word
 * in the sentence to take it back. Emits the placed words on every change.
 */
@Component({
  selector: 'app-tile-builder',
  template: `
    <div class="sentence" [class.empty]="placed().length === 0">
      @for (t of placed(); track t.key) {
        <button type="button" class="tile de" [disabled]="disabled()" (click)="unplace(t)">
          {{ t.text }}
        </button>
      } @empty {
        <span class="muted">Click the words below in the right order</span>
      }
    </div>
    <div class="tiles">
      @for (t of available(); track t.key) {
        <button type="button" class="tile de" [disabled]="disabled()" (click)="place(t)">
          {{ t.text }}
        </button>
      }
    </div>
    @if (!disabled() && placed().length > 0) {
      <button type="button" class="link" (click)="clear()">clear</button>
    }
  `,
})
export class TileBuilderComponent {
  readonly tiles = input.required<readonly string[]>();
  readonly disabled = input(false);
  readonly changed = output<readonly string[]>();

  readonly placed = signal<readonly Tile[]>([]);
  private readonly all = computed(() => this.tiles().map((text, key) => ({ key, text })));
  readonly available = computed(() => {
    const used = new Set(this.placed().map((t) => t.key));
    return this.all().filter((t) => !used.has(t.key));
  });

  constructor() {
    // New tiles = new sentence: start empty.
    effect(() => {
      this.tiles();
      this.placed.set([]);
      this.changed.emit([]);
    });
  }

  place(t: Tile): void {
    this.update([...this.placed(), t]);
  }

  unplace(t: Tile): void {
    this.update(this.placed().filter((x) => x.key !== t.key));
  }

  clear(): void {
    this.update([]);
  }

  private update(next: readonly Tile[]): void {
    this.placed.set(next);
    this.changed.emit(next.map((t) => t.text));
  }
}
