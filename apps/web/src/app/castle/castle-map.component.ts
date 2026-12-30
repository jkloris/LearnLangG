import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
  type AfterViewInit,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { coords, isLegal, key, KEEP_KEY, reach } from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { homeBounds, homeMapSvg, rivalMapSvg, TS, type Bounds } from './castle-svg';
import { CastleUi } from './castle-ui';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;

/**
 * The map: drawn as one SVG, scrolled to pan, zoomed with the buttons,
 * Ctrl + wheel or two fingers. A tap picks a tile, places the hand tile or
 * moves the selected group.
 */
@Component({
  selector: 'app-castle-map',
  template: `
    <div
      class="mapwrap"
      #wrap
      (click)="click($event)"
      (wheel)="wheel($event)"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="up($event)"
      (pointercancel)="up($event)"
    >
      <div class="svg-host" [style.width.px]="size().w * ui.zoom()" [innerHTML]="svg()"></div>
    </div>
    <p class="maphint">{{ hint() }}</p>
    <div class="zoom">
      @if (ui.selHand() !== undefined) {
        <button type="button" class="primary" (click)="ui.rotate()" title="Rotate (R)">⟳</button>
      }
      <button type="button" (click)="zoomBy(0.8)" aria-label="Zoom out">−</button>
      <button type="button" (click)="zoomBy(1.25)" aria-label="Zoom in">+</button>
      <button
        type="button"
        (click)="ui.centre.update((n) => n + 1)"
        aria-label="Centre on the keep"
      >
        ⌖
      </button>
    </div>
  `,
  host: { class: 'castle-map' },
})
export class CastleMapComponent implements AfterViewInit {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  /** The home map never shrinks while playing (it would jump). */
  private kept: Bounds | undefined;
  private shownBounds: Bounds | undefined;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; zoom: number } | undefined;
  private dragged = false;

  readonly placing = computed(() => {
    const s = this.castle.state();
    const i = this.ui.selHand();
    const t = i === undefined ? undefined : s?.hand[i];
    return t ? { ...t, rot: this.ui.rot() } : undefined;
  });

  readonly reachable = computed(() => {
    const s = this.castle.state();
    const id = this.ui.selGroup();
    const g = id === undefined ? undefined : s?.groups.find((x) => x.id === id);
    if (!s || !g || g.moved) return undefined;
    const r = reach(this.castle.content, s, g.at, this.castle.content.pack.balance.movement);
    r.delete(g.at);
    return new Set(r.keys());
  });

  readonly bounds = computed(() => {
    const s = this.castle.state();
    if (!s) return { x0: -3, y0: -3, x1: 3, y1: 3 };
    const b = homeBounds(
      s,
      untracked(() => this.kept),
    );
    return b;
  });

  readonly size = computed(() => {
    if (this.ui.tab() === 'rival') {
      const tiles = this.castle.content.pack.rival.tiles;
      const w = Math.max(...tiles.map((t) => t.at[0])) + 2;
      const h = Math.max(...tiles.map((t) => t.at[1])) + 2;
      return { w: w * TS, h: h * TS };
    }
    const b = this.bounds();
    return { w: (b.x1 - b.x0 + 1) * TS, h: (b.y1 - b.y0 + 1) * TS };
  });

  readonly svg = computed<SafeHtml>(() => {
    const s = this.castle.state();
    if (!s) return '';
    const c = this.castle.content;
    const markup =
      this.ui.tab() === 'rival'
        ? rivalMapSvg(c, s)
        : homeMapSvg(
            c,
            s,
            {
              selTile: this.ui.selTile(),
              placing: this.placing(),
              reach: this.reachable(),
              selGroup: this.ui.selGroup(),
            },
            this.bounds(),
          );
    // Our own markup from the game's content (text escaped): safe to insert.
    return this.sanitizer.bypassSecurityTrustHtml(markup);
  });

  readonly hint = computed(() => {
    if (this.ui.tab() === 'rival') {
      return 'Graf Konrad’s land. Pick a castle beside the map: open its gate with its grammar, scout it, then send a group.';
    }
    if (this.ui.selHand() !== undefined) {
      return this.castle.actionsLeft() <= 0
        ? 'No actions left: the tile can be placed next turn. Esc cancels.'
        : 'Tap a gold square to place the tile (faint ones fit once turned). ⟳ or R rotates. Esc cancels.';
    }
    if (this.ui.selGroup() !== undefined) {
      return 'Tap a blue square to move the group there (road ½, land 1, forest 2). Moving onto raiders attacks them.';
    }
    return 'Tap a tile to see it. Red dashes are gaps in a city wall; dashed squares are free plots; ✕ marks a spot no tile can fill.';
  });

  constructor() {
    // Keep what is in view still when the map grows to the west or north.
    effect(() => {
      const b = this.bounds();
      const tab = this.ui.tab();
      if (tab !== 'home') return;
      const prev = this.shownBounds;
      this.kept = b;
      this.shownBounds = b;
      if (!prev || (prev.x0 === b.x0 && prev.y0 === b.y0)) return;
      const z = untracked(() => this.ui.zoom());
      const el = this.wrap().nativeElement;
      requestAnimationFrame(() => {
        el.scrollLeft += (prev.x0 - b.x0) * TS * z;
        el.scrollTop += (prev.y0 - b.y0) * TS * z;
      });
    });
    effect(() => {
      this.ui.centre();
      this.ui.tab();
      requestAnimationFrame(() => {
        this.centreOn(KEEP_KEY);
      });
    });
  }

  ngAfterViewInit(): void {
    if (!this.ui.zoomed) this.ui.zoom.set(innerWidth < 760 ? 0.9 : 1.5);
    this.ui.zoomed = true;
    requestAnimationFrame(() => {
      this.centreOn(KEEP_KEY);
    });
  }

  private centreOn(k: string): void {
    const el = this.wrap().nativeElement;
    const z = this.ui.zoom();
    let px: number;
    let py: number;
    if (this.ui.tab() === 'rival') {
      px = (this.size().w * z) / 2;
      py = (this.size().h * z) / 2;
    } else {
      const [x, y] = coords(k);
      const b = this.bounds();
      px = ((x - b.x0) * TS + TS / 2) * z;
      py = ((y - b.y0) * TS + TS / 2) * z;
    }
    el.scrollLeft = px - el.clientWidth / 2;
    el.scrollTop = py - el.clientHeight / 2;
  }

  /** Zooms around a point of the view (its middle by default). */
  zoomBy(f: number, cx?: number, cy?: number): void {
    const el = this.wrap().nativeElement;
    const old = this.ui.zoom();
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, old * f));
    if (z === old) return;
    const ax = cx ?? el.clientWidth / 2;
    const ay = cy ?? el.clientHeight / 2;
    const mx = (el.scrollLeft + ax) / old;
    const my = (el.scrollTop + ay) / old;
    this.ui.zoom.set(z);
    requestAnimationFrame(() => {
      el.scrollLeft = mx * z - ax;
      el.scrollTop = my * z - ay;
    });
  }

  wheel(e: WheelEvent): void {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = this.wrap().nativeElement.getBoundingClientRect();
    this.zoomBy(e.deltaY < 0 ? 1.1 : 0.9, e.clientX - r.left, e.clientY - r.top);
  }

  down(e: PointerEvent): void {
    if (e.pointerType !== 'touch') return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      this.pinch = { dist: this.spread(), zoom: this.ui.zoom() };
      this.dragged = true;
    } else this.dragged = false;
  }

  move(e: PointerEvent): void {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch && this.pointers.size === 2) {
      const d = this.spread();
      if (this.pinch.dist > 0) {
        const pts = [...this.pointers.values()];
        const r = this.wrap().nativeElement.getBoundingClientRect();
        const cx = pts.reduce((sum, p) => sum + p.x, 0) / 2 - r.left;
        const cy = pts.reduce((sum, p) => sum + p.y, 0) / 2 - r.top;
        const target = this.pinch.zoom * (d / this.pinch.dist);
        this.zoomBy(target / this.ui.zoom(), cx, cy);
      }
    }
  }

  up(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = undefined;
  }

  private spread(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  click(e: MouseEvent): void {
    if (this.dragged) {
      this.dragged = false;
      return;
    }
    if (this.ui.tab() !== 'home') return;
    const svg = this.wrap().nativeElement.querySelector('svg');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const z = r.width / this.size().w;
    const b = this.bounds();
    const x = Math.floor((e.clientX - r.left) / z / TS) + b.x0;
    const y = Math.floor((e.clientY - r.top) / z / TS) + b.y0;
    this.tap(key(x, y));
  }

  private tap(k: string): void {
    const s = this.castle.state();
    if (!s) return;
    const ui = this.ui;
    const placing = this.placing();
    const hand = ui.selHand();
    if (placing && hand !== undefined) {
      if (s.tiles[k]) {
        ui.selHand.set(undefined);
        ui.selTile.set(k);
        return;
      }
      // Tapping a spot that fits only when turned turns it there.
      const rot = [0, 1, 2, 3]
        .map((r) => (placing.rot + r) % 4)
        .find((r) => isLegal(this.castle.content.tileTypes, s.tiles, { ...placing, rot: r }, k));
      if (rot === undefined) return;
      if (rot !== placing.rot) {
        ui.rot.set(rot);
        return;
      }
      const r = this.castle.act({ type: 'place', index: hand, at: k, rot });
      if (r.ok) {
        ui.selHand.set(undefined);
        ui.selTile.set(k);
      }
      return;
    }
    const group = ui.selGroup();
    if (group !== undefined) {
      if (this.reachable()?.has(k)) {
        const r = this.castle.act({ type: 'move', group, to: k });
        ui.selGroup.set(undefined);
        if (r.ok && s.tiles[k]) ui.selTile.set(k);
        return;
      }
      ui.selGroup.set(undefined);
    }
    ui.selTile.set(s.tiles[k] ? k : undefined);
  }
}
