import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { candidates, isLegal, type HandTile } from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { handTileSvg } from './castle-svg';
import { CastleUi } from './castle-ui';

/** The hand: tiles to place, picked by a tap (turned the first way that fits). */
@Component({
  selector: 'app-castle-hand',
  template: `
    @if (castle.state(); as s) {
      <div class="hand" [class.compact]="compact()">
        @for (slot of slots(); track $index) {
          @if (slot; as t) {
            <button
              type="button"
              class="slot full"
              [class.sel]="ui.selHand() === $index"
              [attr.aria-label]="tileName(t)"
              [attr.aria-pressed]="ui.selHand() === $index"
              (click)="pick($index, t)"
              [innerHTML]="tileHtml(t, ui.selHand() === $index ? ui.rot() : t.rot)"
            ></button>
          } @else {
            <span class="slot" aria-label="Empty slot"></span>
          }
        }
        @if (ui.selHand() !== undefined) {
          <button
            type="button"
            class="small"
            title="Rotate (R)"
            aria-label="Rotate (R)"
            (click)="ui.rotate()"
          >
            ⟳
          </button>
          @if (s.tokens.reroll > 0) {
            <button type="button" class="small" title="Swap this tile" (click)="reroll()">
              Reroll ({{ s.tokens.reroll }})
            </button>
          }
        }
      </div>
      @if (!compact()) {
        <p class="muted">
          @if (selected(); as t) {
            {{ tileName(t) }}. Gold squares fit as turned; faint ones once turned.
          } @else {
            {{
              s.hand.length > 0
                ? 'Pick a tile to place it. Placing uses an action.'
                : 'Pass a tile test to draw a tile.'
            }}
          }
        </p>
      }
    }
  `,
})
export class CastleHandComponent {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly tileCache = new Map<string, SafeHtml>();
  /** The phone's strip under the map: slots only. */
  readonly compact = input(false);

  readonly slots = computed(() => {
    const s = this.castle.state();
    if (!s) return [];
    const n = Math.max(s.handMax, s.hand.length);
    return Array.from({ length: n }, (_, i) => s.hand[i]);
  });

  readonly selected = computed(() => {
    const i = this.ui.selHand();
    return i === undefined ? undefined : this.castle.state()?.hand[i];
  });

  tileName(t: HandTile): string {
    const ty = this.castle.content.tileType(t.type);
    const land = this.castle.content.land(t.land);
    return `${ty?.name.en ?? t.type}${land ? `, ${land.name.en}` : ''}`;
  }

  /** Picks a hand tile, turned the first way that fits somewhere. */
  pick(i: number, t: HandTile): void {
    const s = this.castle.state();
    const types = this.castle.content.tileTypes;
    const spots = s ? candidates(s.tiles) : [];
    const rot =
      [0, 1, 2, 3]
        .map((r) => (t.rot + r) % 4)
        .find((r) => spots.some((k) => s && isLegal(types, s.tiles, { ...t, rot: r }, k))) ?? t.rot;
    this.ui.tab.set('home');
    this.ui.pickHand(i, rot);
  }

  tileHtml(t: HandTile, rot: number): SafeHtml {
    const k = `${t.type}|${rot}|${t.land}`;
    let html = this.tileCache.get(k);
    if (!html) {
      // Our own markup, drawn from the game's content.
      html = this.sanitizer.bypassSecurityTrustHtml(
        handTileSvg(this.castle.content, { ...t, rot }, 64),
      );
      this.tileCache.set(k, html);
    }
    return html;
  }

  reroll(): void {
    const i = this.ui.selHand();
    if (i === undefined) return;
    const r = this.castle.act({ type: 'reroll', index: i });
    if (r.ok) this.ui.rot.set(r.state.hand[i]?.rot ?? 0);
  }
}
