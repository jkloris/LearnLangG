import { Component, computed, inject, input } from '@angular/core';
import {
  balanceOf,
  entranceCells,
  parcelGrid,
  routeTo,
  sizeOf,
  type QuestionView,
  type StructureInstance,
} from '@sprachzoo/core';
import { GameService } from './game.service';
import { targetName } from './presentation';

const CELL = 12;

interface Box {
  readonly uid: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fill: string;
  readonly kind: 'habitat' | 'path' | 'building';
}

/**
 * A small map for a visitor's question: where the place is (gold), the
 * landmark to describe it by (blue), an arrow between them and the walk from
 * the entrance along the paths. "hinter" is up (away from the entrance),
 * "vor" is down (towards it).
 */
@Component({
  selector: 'app-mini-map',
  template: `
    <figure class="mini-map">
      <svg
        [attr.viewBox]="viewBox()"
        role="img"
        [attr.aria-label]="'Map: ' + targetLabel() + ' and ' + refLabel()"
      >
        <defs>
          <marker
            id="mm-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill="#1f4f8a" />
          </marker>
        </defs>
        <rect x="0" y="0" [attr.width]="width()" [attr.height]="height()" fill="#9cc97a" />
        @for (b of boxes(); track b.uid) {
          <rect
            [attr.x]="b.x"
            [attr.y]="b.y"
            [attr.width]="b.w"
            [attr.height]="b.h"
            [attr.fill]="b.fill"
            [attr.stroke]="b.kind === 'habitat' ? '#7a5a30' : 'none'"
            stroke-width="1.5"
            [attr.opacity]="b.kind === 'path' ? 0.9 : 0.75"
          />
        }
        @if (route(); as r) {
          <polyline
            [attr.points]="r"
            fill="none"
            stroke="#d04040"
            stroke-width="3"
            stroke-dasharray="5 4"
            stroke-linecap="round"
          />
        }
        @if (ref(); as rb) {
          <rect
            [attr.x]="rb.x - 2"
            [attr.y]="rb.y - 2"
            [attr.width]="rb.w + 4"
            [attr.height]="rb.h + 4"
            fill="none"
            stroke="#1f4f8a"
            stroke-width="3"
          />
        }
        @if (target(); as tb) {
          <rect
            class="pulse"
            [attr.x]="tb.x - 2"
            [attr.y]="tb.y - 2"
            [attr.width]="tb.w + 4"
            [attr.height]="tb.h + 4"
            fill="#ffd54a"
            fill-opacity="0.35"
            stroke="#e0a800"
            stroke-width="3"
          />
          <text [attr.x]="tb.x + tb.w / 2" [attr.y]="tb.y + tb.h / 2 + 6" class="mm-mark">?</text>
        }
        @if (arrow(); as a) {
          <line
            [attr.x1]="a.x1"
            [attr.y1]="a.y1"
            [attr.x2]="a.x2"
            [attr.y2]="a.y2"
            stroke="#1f4f8a"
            stroke-width="2.5"
            marker-end="url(#mm-arrow)"
          />
        }
        @for (c of entrance(); track $index) {
          <rect
            [attr.x]="c.x"
            [attr.y]="c.y"
            [attr.width]="cell"
            [attr.height]="cell"
            fill="#6b4a2a"
          />
        }
      </svg>
      <figcaption>
        <span class="mm-dir">↑ hinten (far from the entrance) · ↓ vorne (the entrance)</span><br />
        <span class="mm-target">?</span> <span class="de">{{ targetLabel() }}</span> &nbsp;<span
          class="mm-ref"
        ></span>
        <span class="de">{{ refLabel() }}</span>
        @if (noRoute()) {
          <br /><small class="muted">No path leads there yet.</small>
        } @else {
          &nbsp;<span class="mm-route"></span> the way from the entrance
        }
      </figcaption>
    </figure>
  `,
})
export class MiniMapComponent {
  private readonly game = inject(GameService);
  readonly question = input.required<QuestionView>();
  readonly cell = CELL;

  private readonly bal = balanceOf(this.game.theme.pack);
  readonly width = computed(() => this.bal.mapWidth * CELL);
  readonly height = computed(() => this.bal.mapHeight * CELL);
  /** The zoo's own land (the whole map without parcels), a cell of margin around it. */
  readonly viewBox = computed(() => {
    const s = this.game.state();
    const grid = parcelGrid(this.game.theme);
    if (!s || !grid || !s.land?.length) return `0 0 ${this.width()} ${this.height()}`;
    const xs = s.land.map((k) => Number(k.split(',')[0]));
    const ys = s.land.map((k) => Number(k.split(',')[1]));
    const x0 = Math.min(...xs) * grid.size * CELL;
    const y0 = Math.min(...ys) * grid.size * CELL;
    const x1 = Math.min(this.width(), (Math.max(...xs) + 1) * grid.size * CELL);
    const y1 = Math.min(this.height(), (Math.max(...ys) + 1) * grid.size * CELL);
    return `${x0} ${y0} ${x1 - x0} ${y1 - y0}`;
  });

  private box(s: StructureInstance): Box {
    const theme = this.game.theme;
    const def = theme.structure(s.defId);
    const { w, h } = sizeOf(theme, s);
    const asset = def ? theme.pack.assets[def.sprite] : undefined;
    const color = asset?.kind === 'shape' ? asset.color : '#aaaaaa';
    const kind =
      def?.ground !== undefined ? 'habitat' : def?.category === 'path' ? 'path' : 'building';
    return {
      uid: s.uid,
      x: s.x * CELL,
      y: s.y * CELL,
      w: w * CELL,
      h: h * CELL,
      fill: kind === 'habitat' ? '#b9d99a' : kind === 'path' ? '#d8c8a8' : color,
      kind,
    };
  }

  readonly boxes = computed(() => (this.game.state()?.structures ?? []).map((s) => this.box(s)));
  readonly target = computed(() =>
    this.boxes().find((b) => b.uid === this.question().structureUid),
  );
  readonly ref = computed(() => this.boxes().find((b) => b.uid === this.question().refUid));

  readonly entrance = computed(() =>
    entranceCells(this.game.theme).map((c) => ({ x: c.x * CELL, y: c.y * CELL })),
  );

  private readonly routeCells = computed(() => {
    const s = this.game.state();
    return s ? routeTo(s, this.game.theme, this.question().structureUid) : undefined;
  });
  readonly noRoute = computed(() => this.routeCells() === undefined);
  readonly route = computed(() => {
    const cells = this.routeCells();
    const t = this.target();
    if (!cells || cells.length === 0 || !t) return undefined;
    const pts = cells.map((c) => `${c.x * CELL + CELL / 2},${c.y * CELL + CELL / 2}`);
    // end at the edge of the place
    const last = cells[cells.length - 1];
    if (last) {
      const cx = Math.min(Math.max(last.x * CELL + CELL / 2, t.x), t.x + t.w);
      const cy = Math.min(Math.max(last.y * CELL + CELL / 2, t.y), t.y + t.h);
      pts.push(`${cx},${cy}`);
    }
    return pts.join(' ');
  });

  /** From the landmark's edge towards the place. */
  readonly arrow = computed(() => {
    const t = this.target();
    const r = this.ref();
    if (!t || !r) return undefined;
    const tc = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
    const rc = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const edge = (b: Box, from: { x: number; y: number }, to: { x: number; y: number }) => {
      // where the line from `from` to `to` leaves box b
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const sx = dx === 0 ? Infinity : b.w / 2 / Math.abs(dx);
      const sy = dy === 0 ? Infinity : b.h / 2 / Math.abs(dy);
      const k = Math.min(sx, sy, 1);
      return { x: from.x + dx * k, y: from.y + dy * k };
    };
    const a = edge(r, rc, tc);
    const b = edge(t, tc, rc);
    if (Math.hypot(b.x - a.x, b.y - a.y) < 4) return undefined;
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  });

  private label(placeSlot: string, animalSlot: string): string {
    const b = this.question().bindings;
    const theme = this.game.theme;
    const placeItem = b[placeSlot];
    const animal = b[animalSlot];
    const place = placeItem ? targetName(theme, placeItem) : '';
    return animal ? `${place} (${targetName(theme, animal)})` : place;
  }

  readonly targetLabel = computed(() => this.label('place', 'animal'));
  readonly refLabel = computed(() => this.label('ref', 'refAnimal'));
}
