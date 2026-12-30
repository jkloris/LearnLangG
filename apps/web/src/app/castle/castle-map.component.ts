import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
  type AfterViewInit,
  type OnDestroy,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { coords, groupsAt, isLegal, key, KEEP_KEY, reach } from '@sprachzoo/core';
import { CastleService } from './castle.service';
import { CastleHints } from './castle-help';
import {
  badgeAt,
  homeBounds,
  homeMapSvg,
  placedTileSvg,
  rivalMapSvg,
  TS,
  type Bounds,
} from './castle-svg';
import { CastleUi } from './castle-ui';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;
/** Holding a tile this long opens it. */
const HOLD_MS = 400;
/** The tile starts to grow after this long (a quick tap shows nothing). */
const HOLD_SHOW_MS = 90;
/** Moving the finger further than this pans instead. */
const HOLD_SLOP = 8;

interface Tip {
  readonly id: string;
  readonly text: string;
  /** Shown whatever the hint store says (a state, not a lesson). */
  readonly always?: boolean;
}

interface Held {
  readonly k: string;
  readonly left: number;
  readonly top: number;
  readonly size: number;
  readonly svg: SafeHtml;
}

/**
 * The map: drawn as one SVG, scrolled to pan, zoomed with the buttons,
 * Ctrl + wheel or two fingers. A tap picks a tile, places the hand tile or
 * moves the selected group; a tap on a shield picks the group; holding a
 * tile (or a double-click) opens it.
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
      (dblclick)="dbl($event)"
      (contextmenu)="$event.preventDefault()"
    >
      <div class="svg-host" [style.width.px]="size().w * ui.zoom()" [innerHTML]="svg()"></div>
    </div>
    @if (held(); as h) {
      <div
        class="held"
        aria-hidden="true"
        [style.left.px]="h.left"
        [style.top.px]="h.top"
        [style.width.px]="h.size"
        [style.height.px]="h.size"
        [innerHTML]="h.svg"
      ></div>
    }
    @if (tip(); as t) {
      <p class="maptip" role="status">
        <span>{{ t.text }}</span>
        @if (!t.always) {
          <button type="button" class="small" (click)="gotIt(t.id)">Got it</button>
        }
      </p>
    }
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
  // A finger lifted over something else (the tile that opened under it) still counts.
  host: {
    class: 'castle-map',
    '[class.home]': "ui.tab() === 'home'",
    '(window:pointerup)': 'up($event)',
    '(window:pointercancel)': 'up($event)',
  },
})
export class CastleMapComponent implements AfterViewInit, OnDestroy {
  readonly castle = inject(CastleService);
  readonly ui = inject(CastleUi);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly hints = inject(CastleHints);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  /** The home map never shrinks while playing (it would jump). */
  private kept: Bounds | undefined;
  private shownBounds: Bounds | undefined;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; zoom: number } | undefined;
  private dragged = false;
  /** A press on a tile that may become a hold. */
  private press:
    { id: number; x: number; y: number; k: string; show: number; fire: number } | undefined;
  /**
   * The hold opened a tile: the click the lifted finger makes is dropped,
   * wherever it lands (the opened tile is under the finger by then).
   */
  private swallow: ((e: Event) => void) | undefined;
  readonly held = signal<Held | undefined>(undefined);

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

  readonly tip = computed<Tip | undefined>(() => {
    const help = this.ui.help();
    let t: Tip;
    if (this.ui.tab() === 'rival') {
      t = {
        id: 'rival',
        text: 'Graf Konrad’s land. Pick a castle beside the map: open its gate with its grammar, scout it, then send a group.',
      };
    } else if (this.ui.selHand() !== undefined) {
      if (this.castle.actionsLeft() <= 0) {
        return {
          id: 'noact',
          text: 'No actions left: the tile can be placed next turn. Esc cancels.',
          always: true,
        };
      }
      t = {
        id: 'place',
        text: 'Tap a gold square to place the tile; a faint one turns it to fit. ⟳ or R rotates.',
      };
    } else if (this.ui.selGroup() !== undefined) {
      t = {
        id: 'move',
        text: 'Tap a blue square to move there (road ½, land 1, forest 2). A red square attacks the raiders on it.',
      };
    } else {
      t = {
        id: 'select',
        text: help
          ? 'Tap a tile to see it; hold it (or double-click) to open it. Tap a shield to move soldiers. Red dashes: gaps in a city wall. Dashed squares: free plots. ✕: no tile fits there.'
          : 'Tap a tile to see it; hold it (or double-click) to open it. Tap a shield to move soldiers.',
      };
    }
    return this.hints.shows(t.id, help) ? t : undefined;
  });

  constructor() {
    // A tile picked under the sheet scrolls up into view.
    effect(() => {
      const k = this.ui.selTile();
      if (k === undefined) return;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          this.keepInView(k);
        }),
      );
    });
    // Count each time a hint comes up; after three it stays away.
    let last: string | undefined;
    effect(() => {
      const t = this.tip();
      const id = t && !t.always ? t.id : undefined;
      if (id !== undefined && id !== last && !untracked(() => this.ui.help()))
        untracked(() => {
          this.hints.seen(id);
        });
      last = id;
    });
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

  ngOnDestroy(): void {
    this.release();
    this.unswallow();
  }

  private swallowClick(): void {
    this.unswallow();
    const drop = (e: Event): void => {
      e.stopPropagation();
      e.preventDefault();
      this.unswallow();
    };
    this.swallow = drop;
    document.addEventListener('click', drop, true);
  }

  private unswallow(): void {
    if (this.swallow) document.removeEventListener('click', this.swallow, true);
    this.swallow = undefined;
  }

  /** Scrolls the map so a tile is not hidden under the sheet at its bottom. */
  private keepInView(k: string): void {
    const el = this.wrap().nativeElement;
    const svg = el.querySelector('svg');
    const sheet = this.host.nativeElement.parentElement?.querySelector('.map-bottom');
    if (!svg || !sheet || this.ui.tab() !== 'home') return;
    const r = svg.getBoundingClientRect();
    const z = r.width / this.size().w;
    const b = this.bounds();
    const [, y] = coords(k);
    const bottom = r.top + (y - b.y0 + 1) * TS * z;
    const limit = sheet.getBoundingClientRect().top - 8;
    if (bottom > limit) el.scrollTop += bottom - limit;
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
    // A new press: the click after an earlier hold, if any, has come and gone.
    this.unswallow();
    if (e.pointerType === 'touch') {
      // The first finger down: no other finger is on the screen, whatever was missed.
      if (e.isPrimary) this.forget();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        this.pinch = { dist: this.spread(), zoom: this.ui.zoom() };
        this.dragged = true;
        this.release();
        return;
      }
      this.dragged = false;
    }
    if (e.button === 0 && this.pointers.size < 2) this.startHold(e);
  }

  move(e: PointerEvent): void {
    const p = this.press;
    if (p?.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > HOLD_SLOP)
      this.release();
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
    if (this.press?.id === e.pointerId) this.release();
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = undefined;
  }

  /** A press on a placed tile: it grows, wobbles, and opens if held. */
  private startHold(e: PointerEvent): void {
    this.release();
    if (this.ui.tab() !== 'home' || this.ui.selHand() !== undefined) return;
    const k = this.keyAt(e.clientX, e.clientY);
    const s = this.castle.state();
    if (k === undefined || !s?.tiles[k]) return;
    const id = e.pointerId;
    const x = e.clientX;
    const y = e.clientY;
    const show = window.setTimeout(() => {
      this.showHeld(k);
    }, HOLD_SHOW_MS);
    const fire = window.setTimeout(() => {
      this.release();
      this.forget();
      this.swallowClick();
      // A short buzz where phones have one (not Safari).
      if ('vibrate' in navigator) navigator.vibrate(15);
      this.open(k, x, y);
    }, HOLD_MS);
    this.press = { id, x, y, k, show, fire };
  }

  /** Drops every finger (the opened tile takes over the screen). */
  private forget(): void {
    this.pointers.clear();
    this.pinch = undefined;
  }

  private release(): void {
    const p = this.press;
    if (p) {
      clearTimeout(p.show);
      clearTimeout(p.fire);
    }
    this.press = undefined;
    this.held.set(undefined);
  }

  private showHeld(k: string): void {
    const s = this.castle.state();
    const svg = this.wrap().nativeElement.querySelector('svg');
    if (!s || !svg) return;
    const r = svg.getBoundingClientRect();
    const host = this.host.nativeElement.getBoundingClientRect();
    const z = r.width / this.size().w;
    const b = this.bounds();
    const [x, y] = coords(k);
    this.held.set({
      k,
      left: r.left - host.left + (x - b.x0) * TS * z,
      top: r.top - host.top + (y - b.y0) * TS * z,
      size: TS * z,
      // Our own markup from the game's content: safe to insert.
      svg: this.sanitizer.bypassSecurityTrustHtml(placedTileSvg(this.castle.content, s, k)),
    });
  }

  private open(k: string, x: number, y: number): void {
    this.ui.selTile.set(k);
    this.ui.openTile(k, { x, y });
    this.hints.done('select');
  }

  dbl(e: MouseEvent): void {
    if (this.ui.tab() !== 'home' || this.ui.selHand() !== undefined) return;
    if (this.ui.selGroup() !== undefined) return;
    const k = this.keyAt(e.clientX, e.clientY);
    if (k !== undefined && this.castle.state()?.tiles[k]) this.open(k, e.clientX, e.clientY);
  }

  gotIt(id: string): void {
    this.hints.done(id);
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
    const at = this.spotAt(e.clientX, e.clientY);
    if (!at) return;
    if (this.ui.selHand() === undefined && this.shield(at.k, at.lx, at.ly)) return;
    this.tap(at.k);
  }

  /** The map square under a point of the screen, and where in it (in tile pixels). */
  private spotAt(cx: number, cy: number): { k: string; lx: number; ly: number } | undefined {
    const svg = this.wrap().nativeElement.querySelector('svg');
    if (!svg) return undefined;
    const r = svg.getBoundingClientRect();
    const z = r.width / this.size().w;
    const b = this.bounds();
    const px = (cx - r.left) / z;
    const py = (cy - r.top) / z;
    const x = Math.floor(px / TS);
    const y = Math.floor(py / TS);
    return { k: key(x + b.x0, y + b.y0), lx: px - x * TS, ly: py - y * TS };
  }

  private keyAt(cx: number, cy: number): string | undefined {
    return this.spotAt(cx, cy)?.k;
  }

  /** A tap on a group's shield picks the group to move (or drops it). */
  private shield(k: string, lx: number, ly: number): boolean {
    const s = this.castle.state();
    if (!s) return false;
    const groups = groupsAt(s, k);
    const i = groups.findIndex((_, n) => {
      const p = badgeAt(n);
      return Math.abs(lx - p.x) <= 11 && ly >= p.y - 11 && ly <= p.y + 17;
    });
    const g = groups[i];
    if (!g) return false;
    this.ui.selTile.set(k);
    this.ui.selGroup.set(g.moved || this.ui.selGroup() === g.id ? undefined : g.id);
    return true;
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
        this.hints.done('place');
        ui.selHand.set(undefined);
        ui.selTile.set(k);
      }
      return;
    }
    const group = ui.selGroup();
    if (group !== undefined) {
      if (this.reachable()?.has(k)) {
        const r = this.castle.act({ type: 'move', group, to: k });
        if (r.ok) this.hints.done('move');
        ui.selGroup.set(undefined);
        if (r.ok && s.tiles[k]) ui.selTile.set(k);
        return;
      }
      ui.selGroup.set(undefined);
    }
    ui.selTile.set(s.tiles[k] ? k : undefined);
  }
}
