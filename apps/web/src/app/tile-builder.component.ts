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
} from '@angular/core';
import { digitIndex, digitLabel, shortcutKey } from './keys';

interface Tile {
  readonly key: number;
  readonly text: string;
}

/**
 * Word tiles: click words below to append them to the sentence, click a word
 * in the sentence to take it back. Emits the placed words on every change.
 * Keyboard: 1–9/0 place the numbered tile, Backspace takes the last one back,
 * Enter submits.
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
        <span class="muted">Click the words below in the right order (or press their numbers)</span>
      }
    </div>
    <div class="tiles">
      @for (t of all(); track t.key; let i = $index) {
        <button
          type="button"
          class="tile de"
          [class.used]="used().has(t.key)"
          [disabled]="disabled() || used().has(t.key)"
          (click)="place(t)"
        >
          @if (!disabled() && digit(i)) {
            <kbd>{{ digit(i) }}</kbd>
          }
          {{ t.text }}
        </button>
      }
    </div>
    @if (!disabled() && placed().length > 0) {
      <button type="button" class="link" (click)="clear()">clear</button>
      <small class="muted keys">⌫ takes the last word back · Enter checks</small>
    }
  `,
})
export class TileBuilderComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly tiles = input.required<readonly string[]>();
  readonly disabled = input(false);
  readonly changed = output<readonly string[]>();
  /** Enter pressed with at least one word placed. */
  readonly submit = output();

  readonly placed = signal<readonly Tile[]>([]);
  /** Tiles keep their place (and number) once used; they are only dimmed. */
  readonly all = computed(() => this.tiles().map((text, key) => ({ key, text })));
  readonly used = computed(() => new Set(this.placed().map((t) => t.key)));
  readonly digit = digitLabel;

  constructor() {
    // New tiles = new sentence: start empty.
    effect(() => {
      this.tiles();
      this.placed.set([]);
      this.changed.emit([]);
    });
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.disabled()) return;
    const key = shortcutKey(this.host.nativeElement, e);
    // Enter always means "check" here, even with a tile button focused.
    if (key === undefined) return;
    const i = digitIndex(key);
    if (i !== undefined) {
      const t = this.all()[i];
      if (t && !this.used().has(t.key)) this.place(t);
    } else if (key === 'Backspace') {
      this.update(this.placed().slice(0, -1));
    } else if (key === 'Enter' && this.placed().length > 0) {
      this.submit.emit();
    } else {
      return;
    }
    e.preventDefault();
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
