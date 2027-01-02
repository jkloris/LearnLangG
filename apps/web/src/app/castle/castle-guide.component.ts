import { Component, computed, effect, inject, input } from '@angular/core';
import { CastleService } from './castle.service';
import { CastleHints, HANDBOOK, helpEntry } from './castle-help';
import { CastleUi } from './castle-ui';

/** An (i) next to a thing, shown in help mode: opens its Handbook entry. */
@Component({
  selector: 'app-castle-info',
  template: `
    @if (ui.help()) {
      <button
        type="button"
        class="info"
        [attr.aria-label]="'Explain: ' + title()"
        [title]="title()"
        (click)="open($event)"
      >
        i
      </button>
    }
  `,
})
export class CastleInfoComponent {
  readonly ui = inject(CastleUi);
  readonly id = input.required<string>();
  readonly title = computed(() => helpEntry(this.id())?.title ?? '');

  open(e: Event): void {
    e.stopPropagation();
    this.ui.handbook.set(this.id());
  }
}

/**
 * The castle's help: the Handbook, the card shown the first time something
 * happens, and the question before ending a turn with actions left.
 */
@Component({
  selector: 'app-castle-guide',
  template: `
    @if (ui.handbook() !== undefined) {
      <div class="overlay castle-overlay" (click)="closeBook($event)">
        <div class="dialog castle-dialog" role="dialog" aria-modal="true" aria-label="Handbook">
          <div class="mhead sticky">
            <h2>Handbook</h2>
            <button type="button" (click)="ui.handbook.set(undefined)" aria-label="Close (Esc)">
              ✕ Close
            </button>
          </div>
          <nav class="book-index">
            @for (e of book; track e.id) {
              <a [href]="'#help-' + e.id" (click)="jump($event, e.id)">{{ e.title }}</a>
            }
          </nav>
          @for (e of book; track e.id) {
            <section class="book-entry" [id]="'help-' + e.id" [class.hl]="ui.handbook() === e.id">
              <h3>{{ e.title }}</h3>
              <p>{{ e.text }}</p>
            </section>
          }
        </div>
      </div>
    } @else if (castle.confirmEnd()) {
      <div class="overlay castle-overlay">
        <div class="dialog castle-dialog narrow" role="alertdialog" aria-modal="true">
          @for (w of castle.foodWarnings(); track $index) {
            <p class="fb major">{{ w }} Pause buildings or bring food (Kingdom tab).</p>
          }
          @for (w of castle.armyWarnings(); track $index) {
            <p class="fb major">{{ w }}</p>
          }
          @if (castle.openSieges().length + castle.openAssaults().length > 0) {
            <p class="fb major">
              A siege has no order yet: your soldiers would only hold their position.
              <button type="button" class="small" (click)="toSiege()">Give the order</button>
            </p>
          }
          @if (castle.actionsLeft() > 0) {
            <h2>
              End turn with {{ castle.actionsLeft() }} action{{
                castle.actionsLeft() === 1 ? '' : 's'
              }}
              left?
            </h2>
            <p class="muted">Unused actions are lost. Tile tests and practice stay free.</p>
          } @else {
            <h2>End turn anyway?</h2>
          }
          <p class="row">
            <button type="button" class="primary" (click)="end()">End turn</button>
            <button type="button" (click)="castle.confirmEnd.set(false)">Keep playing</button>
          </p>
        </div>
      </div>
    } @else if (first(); as f) {
      @if (!busy()) {
        <aside class="first-card" role="status">
          <b>{{ f.title }}</b>
          <p>{{ short(f.text) }}</p>
          <p class="row">
            <button type="button" class="small primary" (click)="hints.dismissFirst()">
              Got it
            </button>
            <button type="button" class="small" (click)="more(f.id)">Read more</button>
          </p>
        </aside>
      }
    }
  `,
})
export class CastleGuideComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  readonly hints = inject(CastleHints);
  readonly book = HANDBOOK;

  readonly first = computed(() => {
    const id = this.hints.queue()[0];
    return id === undefined ? undefined : helpEntry(id);
  });

  /** A quiz, a battle or the turn report comes first. */
  readonly busy = computed(
    () =>
      !!this.castle.quiz() ||
      !!this.castle.report() ||
      !!this.castle.state()?.battle ||
      this.castle.siege() !== undefined ||
      this.ui.interior() !== undefined,
  );

  /** The first two sentences: the card is short, the Handbook has the rest. */
  short(text: string): string {
    const parts = text.match(/[^.!?]+[.!?]+/gu) ?? [text];
    return parts.slice(0, 2).join('').trim();
  }

  more(id: string): void {
    this.hints.dismissFirst();
    this.ui.handbook.set(id);
  }

  toSiege(): void {
    this.castle.confirmEnd.set(false);
    this.castle.siege.set(this.castle.openSieges()[0]);
    this.castle.assault.set(this.castle.openAssaults()[0]);
  }

  end(): void {
    this.ui.cancel();
    this.castle.endTurn();
  }

  jump(e: Event, id: string): void {
    e.preventDefault();
    this.ui.handbook.set(id);
    document.getElementById(`help-${id}`)?.scrollIntoView({ block: 'start' });
  }

  closeBook(e: Event): void {
    if (e.target === e.currentTarget) this.ui.handbook.set(undefined);
  }

  constructor() {
    // Opened at an entry: scroll to it once drawn.
    effect(() => {
      const id = this.ui.handbook();
      if (!id) return;
      requestAnimationFrame(() => {
        document.getElementById(`help-${id}`)?.scrollIntoView({ block: 'start' });
      });
    });
  }
}
