import {
  cellsOf,
  clipToCell,
  contains,
  decorAt,
  entranceCells,
  fits,
  groundOf,
  landPrice,
  lifeStage,
  needsPath,
  outlineOf,
  ownsCell,
  parcelGrid,
  parcelStatus,
  polygonArea,
  reachable,
  selfIntersects,
  sizeOf,
  structureAt,
  type AgentInstance,
  type Asset,
  type BreedingPack,
  type Cell,
  type GameState,
  type LoadedTheme,
  type Skin,
  type StructureDef,
  type StructureInstance,
} from '@sprachzoo/core';
import * as Phaser from 'phaser';
import type { Selection } from '../map-ui.service';
import { varietyCanvas, varietyColors, varietyKey } from '../variety-sprite';

export const TILE = 32;

/** What a click or drag on the map does. */
export type Tool =
  /** Fixed-size building: click to place. */
  | { readonly kind: 'place'; readonly def: StructureDef }
  /** Resizable building: drag out a rectangle. */
  | { readonly kind: 'area'; readonly def: StructureDef }
  /** Drawn building: click fence posts, click the first post again to close. */
  | {
      readonly kind: 'outline';
      readonly def: StructureDef;
      /** Continuing an unfinished fence. */
      readonly draftUid?: string;
      /** A new fence for this existing structure (instead of building one). */
      readonly reshape?: { readonly uid: string; readonly cells: number };
      readonly points?: readonly Cell[];
    }
  /** Paths: drag to lay a line of tiles. */
  | { readonly kind: 'line'; readonly def: StructureDef }
  /** New ground: drag over cells of one enclosure, or (no uid) anywhere on the land. */
  | { readonly kind: 'paint'; readonly uid?: string; readonly color: string }
  /** Furnishing: click a free cell of one enclosure, or (no uid) any free cell it may go to. */
  | { readonly kind: 'furnish'; readonly uid?: string; readonly natural?: boolean }
  /** Take a furnishing out: click it (no uid: wherever it stands). */
  | { readonly kind: 'remove'; readonly uid?: string }
  /** Drag a furnishing to another cell of its enclosure. */
  | { readonly kind: 'arrange'; readonly uid: string }
  /** Pick a new place for a structure: click where its top-left corner goes. */
  | {
      readonly kind: 'move';
      readonly uid: string;
      readonly w: number;
      readonly h: number;
      /** Drawn structures: the fence posts relative to the corner. */
      readonly outline?: readonly Cell[];
    }
  /** Drag out a new size (and place) for a resizable structure. */
  | { readonly kind: 'resize'; readonly uid: string; readonly def: StructureDef };

export interface WorldCallbacks {
  /** Something was clicked (null: nothing of interest). */
  select(sel: Selection | null): void;
  /** A building was placed (size only for resizable ones). */
  place(x: number, y: number, w?: number, h?: number): void;
  /** Cells dragged over with the line or paint tool. */
  cells(cells: readonly Cell[]): void;
  /** A cell clicked with the furnish or remove tool. */
  cell(x: number, y: number): void;
  /** A furnishing dragged from one cell to another (arrange tool). */
  moveItem(from: Cell, to: Cell): void;
  /** Right click or Esc with nothing being dragged: put the tool away. */
  cancel(): void;
  /** The fence posts of the outline being drawn changed. */
  posts(points: readonly Cell[]): void;
  /** The outline was closed (the first post clicked again). */
  closeOutline(points: readonly Cell[]): void;
  /** Colour varieties of a bred species (its animals are drawn in their colours). */
  breeding(species: string): BreedingPack | undefined;
}

interface Walker {
  readonly shape: Phaser.GameObjects.Container;
  /** Rectangles (pixels) the walker stays in: one per cell of its home, or one big one. */
  area: readonly Phaser.Geom.Rectangle[];
  target: Phaser.Math.Vector2;
  readonly speed: number;
  /** Texture it is drawn with (a variety's own, for bred species). */
  readonly key?: string;
}

interface Pan {
  readonly x: number;
  readonly y: number;
  readonly scrollX: number;
  readonly scrollY: number;
  readonly button: 'left' | 'right' | 'middle';
  moved: boolean;
}

const GRASS = 0x9cc97a;
const GRID = 0x8bb86b;
const FENCE = 0x7a5a30;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;
const MARGIN = 6 * TILE;
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

const toColor = (hex: string): number => Number.parseInt(hex.slice(1), 16);
const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;
const vec = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);

/** A darker (f < 1) or lighter (f > 1) shade. */
function shade(color: number, f: number): number {
  const c = (shift: number): number =>
    Math.max(0, Math.min(255, Math.round(((color >> shift) & 0xff) * f)));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}

/** A dashed line (Graphics has none of its own). */
function dashed(
  g: Phaser.GameObjects.Graphics,
  a: { x: number; y: number },
  b: { x: number; y: number },
  dash = 8,
  gap = 6,
): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) return;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  for (let d = 0; d < len; d += dash + gap) {
    const e = Math.min(len, d + dash);
    g.lineBetween(a.x + ux * d, a.y + uy * d, a.x + ux * e, a.y + uy * e);
  }
}

/** Distance from point p to segment ab. */
function segmentDistance(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Draws the zoo from `GameState`: land and parcels for sale, entrance,
 * structures with their ground and furnishings, ground and natural things on
 * the open land, unfinished fences, wandering animals, keepers and visitors.
 * The camera pans (drag, arrow keys, two fingers) and zooms (wheel, pinch). Purely a view: the
 * simulation decides everything; it talks back only through `WorldCallbacks`.
 */
export class WorldScene extends Phaser.Scene {
  private state: GameState | undefined;
  private tool: Tool | undefined;
  private selected: Selection | undefined;

  private readonly structureViews = new Map<
    string,
    { view: Phaser.GameObjects.Container; signature: string }
  >();
  private readonly walkers = new Map<string, Walker>();
  private visitors: Walker[] = [];
  private landLayer: Phaser.GameObjects.Container | undefined;
  private landShown = '';
  private groundLayer: Phaser.GameObjects.Graphics | undefined;
  /** Ground with a tile image, above the plain fills. */
  private groundTiles: Phaser.GameObjects.Container | undefined;
  private groundShown = '';
  private decorLayer: Phaser.GameObjects.Container | undefined;
  private decorShown = '';
  private draftLayer: Phaser.GameObjects.Graphics | undefined;
  private draftShown = '';
  private ghost: Phaser.GameObjects.Graphics | undefined;
  private selection: Phaser.GameObjects.Graphics | undefined;
  private ready = false;

  /** Drag in progress. */
  private dragStart: Cell | undefined;
  private dragLast: Cell | undefined;
  private dragCells: Cell[] = [];
  private pan: Pan | undefined;
  /** Two fingers on the screen: pinch zooms, moving both pans. */
  private pinch: { dist: number; x: number; y: number } | undefined;
  /** A pinch ended but a finger is still down: its lift must not count as a tap. */
  private afterPinch = false;
  /** Fence posts of the outline being drawn. */
  private posts: Cell[] = [];
  private hoverCell: Cell = { x: 0, y: 0 };
  private hoverCorner: Cell = { x: 0, y: 0 };
  private refused = 0;
  private readonly onKey = (e: KeyboardEvent): void => {
    this.key(e);
  };

  constructor(
    private readonly theme: LoadedTheme,
    private readonly mapW: number,
    private readonly mapH: number,
    private readonly callbacks: WorldCallbacks,
  ) {
    super('world');
  }

  preload(): void {
    for (const [key, asset] of Object.entries(this.theme.pack.assets)) {
      if (asset.kind === 'image') this.load.image(key, asset.src);
    }
  }

  create(): void {
    const g = this.add.graphics();
    g.fillStyle(GRASS);
    g.fillRect(0, 0, this.mapW * TILE, this.mapH * TILE);
    g.lineStyle(1, GRID, 0.5);
    for (let x = 0; x <= this.mapW; x++) g.lineBetween(x * TILE, 0, x * TILE, this.mapH * TILE);
    for (let y = 0; y <= this.mapH; y++) g.lineBetween(0, y * TILE, this.mapW * TILE, y * TILE);
    // Pixel art stays crisp when zoomed.
    for (const [key, asset] of Object.entries(this.theme.pack.assets)) {
      if (asset.kind === 'image' && this.textures.exists(key)) {
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }
    this.groundLayer = this.add.graphics().setDepth(0.5);
    this.groundTiles = this.add.container(0, 0).setDepth(0.6);
    this.drawEntrance();
    this.decorLayer = this.add.container(0, 0).setDepth(1.5);
    this.landLayer = this.add.container(0, 0).setDepth(7);
    this.draftLayer = this.add.graphics().setDepth(6);
    this.selection = this.add.graphics().setDepth(5);
    this.ghost = this.add.graphics().setDepth(8);

    const cam = this.cameras.main;
    cam.setBounds(-MARGIN, -MARGIN, this.mapW * TILE + 2 * MARGIN, this.mapH * TILE + 2 * MARGIN);

    this.input.mouse?.disableContextMenu();
    // A second touch pointer, for pinching.
    this.input.addPointer(1);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.pointerDown(p);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.pointerMove(p);
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      this.pointerUp(p);
    });
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => {
      this.pointerUp(p);
    });
    this.input.on(
      'wheel',
      (p: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
        this.zoomAt(p.x, p.y, dy < 0 ? 1.15 : 1 / 1.15);
      },
    );
    window.addEventListener('keydown', this.onKey);
    this.events.once('destroy', () => {
      window.removeEventListener('keydown', this.onKey);
    });
    this.ready = true;
    if (this.state) this.sync(this.state);
    this.home();
  }

  /** Called by Angular whenever the game state changes. */
  sync(state: GameState): void {
    this.state = state;
    if (!this.ready) return;
    this.syncLand(state);
    this.syncGround(state);
    this.syncDecor(state);
    this.syncStructures(state);
    this.syncDrafts(state);
    this.syncAgents(state);
    this.syncVisitors(state);
    this.syncSelection();
    this.drawGhost();
  }

  setTool(tool: Tool | undefined): void {
    this.tool = tool;
    this.dragStart = undefined;
    this.dragCells = [];
    this.posts = tool?.kind === 'outline' ? [...(tool.points ?? [])] : [];
    this.drawGhost();
  }

  setSelected(sel: Selection | undefined): void {
    this.selected = sel;
    if (this.ready) this.syncSelection();
  }

  /** Centres the camera on a cell. */
  showCell(c: Cell): void {
    if (!this.ready) return;
    this.cameras.main.pan(c.x * TILE + TILE / 2, c.y * TILE + TILE / 2, 350, 'Sine.easeInOut');
  }

  /** Back to the zoo's own land, at normal zoom. */
  home(): void {
    if (!this.ready) return;
    const state = this.state;
    const owned: Cell[] = [];
    const grid = parcelGrid(this.theme);
    if (state && grid) {
      for (const k of state.land ?? []) {
        const [x = 0, y = 0] = k.split(',').map(Number);
        owned.push({ x: (x + 0.5) * grid.size, y: (y + 0.5) * grid.size });
      }
    }
    const cam = this.cameras.main;
    cam.setZoom(1);
    if (owned.length === 0) {
      cam.centerOn((this.mapW * TILE) / 2, (this.mapH * TILE) / 2);
      return;
    }
    const cx = owned.reduce((s, c) => s + c.x, 0) / owned.length;
    const cy = owned.reduce((s, c) => s + c.y, 0) / owned.length;
    cam.centerOn(cx * TILE, cy * TILE);
  }

  zoomBy(f: number): void {
    const cam = this.cameras.main;
    this.zoomAt(cam.width / 2, cam.height / 2, f);
  }

  override update(_time: number, delta: number): void {
    for (const w of [...this.walkers.values(), ...this.visitors]) this.walk(w, delta);
    if (this.refused > 0) {
      this.refused = Math.max(0, this.refused - delta);
      if (this.refused === 0) this.drawGhost();
    }
  }

  // ------------------------------------------------------------ camera

  /** Zooms keeping the world point under (sx, sy) on screen where it is. */
  private zoomAt(sx: number, sy: number, f: number): void {
    const cam = this.cameras.main;
    const z0 = cam.zoom;
    const z1 = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z0 * f));
    if (z1 === z0) return;
    const hw = cam.width / 2;
    const hh = cam.height / 2;
    const wx = cam.scrollX + hw + (sx - hw) / z0;
    const wy = cam.scrollY + hh + (sy - hh) / z0;
    cam.setZoom(z1);
    cam.setScroll(wx - hw - (sx - hw) / z1, wy - hh - (sy - hh) / z1);
  }

  private key(e: KeyboardEvent): void {
    if (!this.ready || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target && (/^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName) || target.isContentEditable)) {
      return;
    }
    // Not while a dialog is open over the map.
    if (document.querySelector('.overlay')) return;
    const cam = this.cameras.main;
    const step = 64 / cam.zoom;
    switch (e.key) {
      case 'ArrowLeft':
        cam.scrollX -= step;
        break;
      case 'ArrowRight':
        cam.scrollX += step;
        break;
      case 'ArrowUp':
        cam.scrollY -= step;
        break;
      case 'ArrowDown':
        cam.scrollY += step;
        break;
      case '+':
      case '=':
        this.zoomBy(1.2);
        break;
      case '-':
        this.zoomBy(1 / 1.2);
        break;
      case 'Escape':
        this.cancel();
        return;
      case 'Backspace':
        if (this.tool?.kind !== 'outline' || this.posts.length === 0) return;
        this.removePost();
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  // ------------------------------------------------------------ land and entrance

  private drawEntrance(): void {
    const cells = entranceCells(this.theme);
    const first = cells[0];
    if (!first) return;
    const x = first.x * TILE;
    const y = (first.y + 1) * TILE;
    const w = cells.length * TILE;
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(0x6b4a2a);
    g.fillRect(x - 6, y - 22, 6, 22);
    g.fillRect(x + w, y - 22, 6, 22);
    g.fillRect(x - 6, y - 26, w + 12, 5);
    this.add
      .text(x + w / 2, y - 34, 'Eingang', {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#3a2a14',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(4);
  }

  /** Land the zoo doesn't own yet: shaded; parcels for sale say so, with the price. */
  private syncLand(state: GameState): void {
    const grid = parcelGrid(this.theme);
    const layer = this.landLayer;
    if (!grid || !layer) return;
    const price = landPrice(state, this.theme);
    const signature = JSON.stringify([state.land, state.bestStars, price]);
    if (signature === this.landShown) return;
    this.landShown = signature;
    layer.removeAll(true);
    const g = this.add.graphics();
    layer.add(g);
    const p = grid.size * TILE;
    for (let py = 0; py < grid.rows; py++) {
      for (let px = 0; px < grid.cols; px++) {
        const status = parcelStatus(state, this.theme, px, py);
        if (status === 'owned') continue;
        const x = px * p;
        const y = py * p;
        const w = Math.min(p, this.mapW * TILE - x);
        const h = Math.min(p, this.mapH * TILE - y);
        g.fillStyle(0x3d5a2e, status === 'forSale' ? 0.35 : 0.55);
        g.fillRect(x, y, w, h);
        if (status === 'forSale') {
          g.lineStyle(2, 0xffffff, 0.8);
          dashed(g, { x, y }, { x: x + w, y });
          dashed(g, { x: x + w, y }, { x: x + w, y: y + h });
          dashed(g, { x: x + w, y: y + h }, { x, y: y + h });
          dashed(g, { x, y: y + h }, { x, y });
          layer.add(
            this.add
              .text(x + w / 2, y + h / 2, `Zu verkaufen\n${price}`, {
                fontFamily: FONT,
                fontSize: '14px',
                color: '#ffffff',
                fontStyle: 'bold',
                align: 'center',
                stroke: '#24361b',
                strokeThickness: 4,
              })
              .setOrigin(0.5),
          );
        }
      }
    }
  }

  /** Ground laid on the open land. */
  private syncGround(state: GameState): void {
    const g = this.groundLayer;
    const tiles = this.groundTiles;
    if (!g || !tiles) return;
    const signature = JSON.stringify(state.groundAt);
    if (signature === this.groundShown) return;
    this.groundShown = signature;
    g.clear();
    tiles.removeAll(true);
    let i = 0;
    for (const [k, t] of Object.entries(state.groundAt)) {
      const [cx = 0, cy = 0] = k.split(',').map(Number);
      const def = this.theme.terrain(t);
      const tile = this.groundTile(def?.sprite, cx * TILE, cy * TILE);
      if (tile) {
        tiles.add(tile);
        continue;
      }
      const color = def ? toColor(def.color) : GRASS;
      g.fillStyle(color);
      g.fillRect(cx * TILE, cy * TILE, TILE, TILE);
      this.groundPattern(g, t, color, cx * TILE, cy * TILE, i++);
    }
  }

  /** A ground type's tile image for one cell, if it has one. */
  private groundTile(
    sprite: string | undefined,
    x: number,
    y: number,
  ): Phaser.GameObjects.Image | undefined {
    if (sprite === undefined || this.theme.pack.assets[sprite]?.kind !== 'image') return undefined;
    return this.add.image(x, y, sprite).setOrigin(0).setDisplaySize(TILE, TILE);
  }

  /** Natural things standing on the open land. */
  private syncDecor(state: GameState): void {
    const layer = this.decorLayer;
    if (!layer) return;
    const signature = JSON.stringify(state.decor);
    if (signature === this.decorShown) return;
    this.decorShown = signature;
    layer.removeAll(true);
    for (const d of state.decor) {
      const def = this.theme.furnishing(d.defId);
      if (!def) continue;
      layer.add(
        this.drawFurnishing(
          this.theme.pack.assets[def.sprite],
          def.sprite,
          d.x * TILE + TILE / 2,
          d.y * TILE + TILE / 2,
        ),
      );
    }
  }

  /** Fences still being drawn: dashed, with their posts. */
  private syncDrafts(state: GameState): void {
    const g = this.draftLayer;
    if (!g) return;
    const signature = JSON.stringify(state.drafts);
    if (signature === this.draftShown) return;
    this.draftShown = signature;
    g.clear();
    for (const d of state.drafts) {
      const pts = d.points.map((p) => ({ x: p.x * TILE, y: p.y * TILE }));
      g.lineStyle(3, FENCE, 0.9);
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (a && b) dashed(g, a, b);
      }
      g.fillStyle(shade(FENCE, 0.7));
      for (const p of pts) g.fillRect(p.x - 3, p.y - 3, 7, 7);
    }
  }

  // ------------------------------------------------------------ structures

  private syncStructures(state: GameState): void {
    const alive = new Set(state.structures.map((s) => s.uid));
    for (const [uid, v] of this.structureViews) {
      if (!alive.has(uid)) {
        v.view.destroy();
        this.structureViews.delete(uid);
      }
    }
    const reached = reachable(state, this.theme);
    const hasPaths = this.theme.pack.structures.some((d) => d.category === 'path');
    for (const s of state.structures) {
      const def = this.theme.structure(s.defId);
      if (!def) continue;
      const cut = hasPaths && needsPath(this.theme, s) && !reached.has(s.uid);
      const signature = JSON.stringify([
        s.x,
        s.y,
        s.w,
        s.h,
        s.outline,
        s.ground,
        s.items,
        cut,
        s.quality,
        s.skin,
        s.level,
        s.site,
      ]);
      const existing = this.structureViews.get(s.uid);
      if (existing?.signature !== signature) {
        existing?.view.destroy();
        const view = this.drawStructure(def, s, cut);
        this.structureViews.set(s.uid, { view, signature });
      }
      // Run-down buildings fade a little; construction sites are half there.
      const alpha = s.site !== undefined ? 0.55 : 0.6 + 0.4 * (s.condition / 100);
      this.structureViews.get(s.uid)?.view.setAlpha(alpha);
    }
  }

  private skinOf(s: StructureInstance): Skin | undefined {
    return s.skin ? this.theme.pack.skins.find((k) => k.id === s.skin) : undefined;
  }

  private drawStructure(
    def: StructureDef,
    s: StructureInstance,
    cut: boolean,
  ): Phaser.GameObjects.Container {
    const { w: cw, h: ch } = sizeOf(this.theme, s);
    const w = cw * TILE;
    const h = ch * TILE;
    // A skin may bring its own picture of the structure (another roof).
    const key = this.skinOf(s)?.sprites?.[def.id] ?? def.sprite;
    const asset = this.theme.pack.assets[key];
    const container = this.add.container(s.x * TILE, s.y * TILE).setDepth(1);
    if (asset?.kind === 'image') {
      container.add(this.add.image(0, 0, key).setOrigin(0).setDisplaySize(w, h));
    } else if (def.ground !== undefined) {
      this.drawHabitat(container, def, s, cw, ch);
    } else if (def.category === 'path') {
      this.drawPath(container, def, asset);
    } else {
      this.drawBuilding(container, def, asset, w, h, this.skinOf(s));
    }
    // Badges go to the first cell that belongs to it (a drawn one may not cover its corner).
    const anchor = cellsOf(this.theme, s)[0] ?? { x: s.x, y: s.y };
    const ax = (anchor.x - s.x) * TILE;
    const ay = (anchor.y - s.y) * TILE;
    if ((s.level ?? 1) > 1) {
      // Upgrades: a small star per level above the first.
      container.add(
        this.add
          .text(ax + 3, (s.outline ? ay + TILE : h) - 3, '★'.repeat((s.level ?? 1) - 1), {
            fontFamily: FONT,
            fontSize: '10px',
            color: '#ffd84a',
            stroke: '#5a4200',
            strokeThickness: 2,
          })
          .setOrigin(0, 1),
      );
    }
    if (cut) {
      // Not connected to the entrance by a path.
      const bx = s.outline ? ax + TILE - 7 : w - 7;
      const by = s.outline ? ay + 7 : 7;
      const badge = this.add.circle(bx, by, 7, 0xd04040).setStrokeStyle(1, 0xffffff);
      const mark = this.add
        .text(bx, by, '!', {
          fontFamily: FONT,
          fontSize: '11px',
          color: '#ffffff',
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      container.add([badge, mark]);
    }
    if (s.site !== undefined) this.drawSite(container, ax, ay, s.site);
    return container;
  }

  /** A construction site: yellow-black tape and how many orders it still needs. */
  private drawSite(
    container: Phaser.GameObjects.Container,
    ax: number,
    ay: number,
    left: number,
  ): void {
    const g = this.add.graphics();
    for (let i = 0; i < 4; i++) {
      g.fillStyle(i % 2 === 0 ? 0xf2c230 : 0x2b2b2b, 1);
      g.fillRect(ax + 2 + i * 7, ay + 2, 7, 5);
    }
    const label = this.add
      .text(ax + 3, ay + 9, `🚧 ${left}`, {
        fontFamily: FONT,
        fontSize: '11px',
        color: '#ffffff',
        backgroundColor: '#5a4200',
        padding: { x: 2, y: 1 },
      })
      .setOrigin(0, 0);
    container.add([g, label]);
  }

  private drawHabitat(
    container: Phaser.GameObjects.Container,
    def: StructureDef,
    s: StructureInstance,
    cw: number,
    ch: number,
  ): void {
    const g = this.add.graphics();
    const tiles: Phaser.GameObjects.Image[] = [];
    const ground = groundOf(this.theme, s);
    const fallback = this.theme.terrain(def.ground ?? '');
    const skin = this.skinOf(s);
    const fence = skin ? toColor(skin.color) : FENCE;
    const posts = skin?.accent ? toColor(skin.accent) : shade(fence, 0.7);
    if (s.outline) {
      const poly = s.outline;
      for (let cy = 0; cy < ch; cy++) {
        for (let cx = 0; cx < cw; cx++) {
          const piece = clipToCell(poly, cx, cy);
          const area = piece.length >= 3 ? polygonArea(piece) : 0;
          if (area < 1e-6) continue;
          const mine = contains(this.theme, s, { x: s.x + cx, y: s.y + cy });
          const t = mine ? (ground[cy * cw + cx] ?? def.ground ?? '') : (def.ground ?? '');
          const tdef = mine ? this.theme.terrain(t) : fallback;
          const tile =
            area > 0.999 ? this.groundTile(tdef?.sprite, cx * TILE, cy * TILE) : undefined;
          if (tile) {
            tiles.push(tile);
            continue;
          }
          const color = tdef ? toColor(tdef.color) : GRASS;
          g.fillStyle(color);
          g.fillPoints(
            piece.map((p) => vec(p.x * TILE, p.y * TILE)),
            true,
          );
          if (area > 0.999) this.groundPattern(g, t, color, cx * TILE, cy * TILE, cy * cw + cx);
        }
      }
      const pts = poly.map((p) => vec(p.x * TILE, p.y * TILE));
      g.lineStyle(skin ? 6 : 4, fence);
      g.strokePoints(pts, true, true);
      g.fillStyle(posts);
      // Posts at the corners and about one per cell along the fence.
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        if (!a || !b) continue;
        const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
        for (let k = 0; k < n; k++) {
          const x = (a.x + ((b.x - a.x) * k) / n) * TILE;
          const y = (a.y + ((b.y - a.y) * k) / n) * TILE;
          g.fillRect(x - 2.5, y - 2.5, 5, 5);
        }
      }
    } else {
      ground.forEach((t, i) => {
        const x = (i % cw) * TILE;
        const y = Math.floor(i / cw) * TILE;
        const tdef = this.theme.terrain(t);
        const tile = this.groundTile(tdef?.sprite, x, y);
        if (tile) {
          tiles.push(tile);
          return;
        }
        const color = tdef ? toColor(tdef.color) : GRASS;
        g.fillStyle(color);
        g.fillRect(x, y, TILE, TILE);
        this.groundPattern(g, t, color, x, y, i);
      });
      // Fence with posts, in the enclosure's look (skin) if it has one.
      g.lineStyle(skin ? 6 : 4, fence);
      g.strokeRect(1, 1, cw * TILE - 2, ch * TILE - 2);
      g.fillStyle(posts);
      for (let x = 0; x <= cw; x++) {
        g.fillRect(x * TILE - 2, -2, 5, 5);
        g.fillRect(x * TILE - 2, ch * TILE - 3, 5, 5);
      }
      for (let y = 0; y <= ch; y++) {
        g.fillRect(-2, y * TILE - 2, 5, 5);
        g.fillRect(cw * TILE - 3, y * TILE - 2, 5, 5);
      }
    }
    // Tiled cells first, then the plain fills and the fence over them.
    container.add([...tiles, g]);
    for (const item of s.items ?? []) {
      const fdef = this.theme.furnishing(item.defId);
      if (!fdef) continue;
      container.add(
        this.drawFurnishing(
          this.theme.pack.assets[fdef.sprite],
          fdef.sprite,
          item.x * TILE + TILE / 2,
          item.y * TILE + TILE / 2,
        ),
      );
    }
  }

  /** A little texture per ground type, so they read apart without colour too. */
  private groundPattern(
    g: Phaser.GameObjects.Graphics,
    terrain: string,
    color: number,
    x: number,
    y: number,
    seed: number,
  ): void {
    const r = (n: number): number => ((seed * 7919 + n * 104729) % 1000) / 1000;
    const dark = shade(color, 0.8);
    switch (terrain) {
      case 'wasser':
        g.lineStyle(1.5, shade(color, 1.35), 0.9);
        for (const dy of [9, 20]) {
          g.beginPath();
          g.moveTo(x + 4, y + dy);
          g.lineTo(x + 11, y + dy - 3);
          g.lineTo(x + 18, y + dy);
          g.lineTo(x + 25, y + dy - 3);
          g.strokePath();
        }
        break;
      case 'sand':
      case 'erde':
      case 'schnee':
        g.fillStyle(terrain === 'schnee' ? 0xc9d6e0 : dark);
        for (let k = 0; k < 6; k++) g.fillCircle(x + 3 + r(k) * 26, y + 3 + r(k + 9) * 26, 1.3);
        break;
      case 'stein':
        g.lineStyle(1, dark);
        g.strokeRect(x + 3, y + 3, 12, 10);
        g.strokeRect(x + 16, y + 15, 12, 12);
        break;
      default:
        g.lineStyle(1, dark, 0.8);
        for (let k = 0; k < 4; k++) {
          const bx = x + 4 + r(k) * 22;
          const by = y + 8 + r(k + 5) * 20;
          g.lineBetween(bx, by, bx - 2, by - 5);
          g.lineBetween(bx, by, bx + 2, by - 5);
        }
    }
  }

  private drawPath(
    container: Phaser.GameObjects.Container,
    def: StructureDef,
    asset: Asset | undefined,
  ): void {
    const color = asset?.kind === 'shape' ? toColor(asset.color) : 0xc9b79c;
    const g = this.add.graphics();
    g.fillStyle(color);
    g.fillRect(0, 0, TILE, TILE);
    const comfort = def.stats.comfort ?? 0;
    if (comfort >= 2) {
      // boardwalk planks
      g.lineStyle(1, shade(color, 0.7));
      for (let y = 6; y < TILE; y += 6) g.lineBetween(0, y, TILE, y);
    } else if (comfort >= 1) {
      // paving stones
      g.lineStyle(1, shade(color, 0.8));
      for (let k = 8; k < TILE; k += 8) {
        g.lineBetween(k, 0, k, TILE);
        g.lineBetween(0, k, TILE, k);
      }
    } else {
      // gravel
      g.fillStyle(shade(color, 0.8));
      for (let k = 0; k < 8; k++) g.fillCircle(4 + ((k * 11) % 26), 4 + ((k * 17) % 26), 1.2);
    }
    container.add(g);
  }

  private drawBuilding(
    container: Phaser.GameObjects.Container,
    def: StructureDef,
    asset: Asset | undefined,
    w: number,
    h: number,
    skin?: { color: string },
  ): void {
    const color = asset?.kind === 'shape' ? toColor(asset.color) : 0xaaaaaa;
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.18);
    g.fillRect(3, 3, w, h);
    g.fillStyle(color);
    g.fillRect(0, 0, w, h);
    // roof band for buildings, a paved floor for open attractions
    if (def.category === 'attraction') {
      g.lineStyle(2, shade(color, 0.6));
      g.strokeRect(1, 1, w - 2, h - 2);
      g.fillStyle(shade(color, 1.25));
      g.fillRect(4, 4, w - 8, Math.min(8, h / 4));
    } else {
      // The roof: a skin (thatch, tiles) colours it and makes it deeper.
      g.fillStyle(skin ? toColor(skin.color) : shade(color, 0.75));
      g.fillRect(0, 0, w, Math.min(skin ? 14 : 10, h / 2.5));
      g.lineStyle(1, 0x333333);
      g.strokeRect(0, 0, w, h);
    }
    container.add(g);
    if (asset?.kind === 'shape' && asset.label) {
      container.add(
        this.add
          .text(w / 2, h / 2 + 3, asset.label, {
            fontFamily: FONT,
            fontSize: '13px',
            color: '#ffffff',
            fontStyle: 'bold',
          })
          .setOrigin(0.5),
      );
    }
  }

  private drawFurnishing(
    asset: Asset | undefined,
    key: string,
    x: number,
    y: number,
  ): Phaser.GameObjects.GameObject {
    const r = 11;
    if (asset?.kind === 'image') return this.add.image(x, y, key).setDisplaySize(TILE, TILE);
    const color = asset ? toColor(asset.color) : 0x444444;
    const g = this.add.graphics({ x, y });
    g.fillStyle(0x000000, 0.2);
    g.fillEllipse(2, r - 2, 2 * r, 7);
    g.fillStyle(color);
    g.lineStyle(1.5, shade(color, 0.6));
    switch (asset?.shape) {
      case 'triangle':
        g.fillTriangle(-r, r - 3, r, r - 3, 0, -r);
        g.strokeTriangle(-r, r - 3, r, r - 3, 0, -r);
        break;
      case 'diamond':
        g.fillPoints([vec(0, -r), vec(r, 0), vec(0, r - 3), vec(-r, 0)], true);
        break;
      case 'hexagon': {
        const pts = Array.from({ length: 6 }, (_, k) =>
          vec(r * Math.cos((Math.PI / 3) * k), r * Math.sin((Math.PI / 3) * k)),
        );
        g.fillPoints(pts, true);
        g.strokePoints(pts, true);
        g.lineBetween(-r / 2, -r / 2, r / 2, r / 2);
        g.lineBetween(-r / 2, r / 2, r / 2, -r / 2);
        break;
      }
      case 'star': {
        const pts = Array.from({ length: 10 }, (_, k) => {
          const rad = k % 2 === 0 ? r - 2 : (r - 2) / 2.2;
          const a = (Math.PI / 5) * k - Math.PI / 2;
          return vec(rad * Math.cos(a), rad * Math.sin(a));
        });
        g.fillPoints(pts, true);
        break;
      }
      default:
        // trees and bushes: a canopy with a lighter highlight
        g.fillCircle(0, 0, r);
        g.strokeCircle(0, 0, r);
        g.fillStyle(shade(color, 1.3));
        g.fillCircle(-3, -3, r / 3);
    }
    return g;
  }

  // ------------------------------------------------------------ walkers

  /** Where a walker may go: the cells of its home, or the whole map. */
  private homeArea(uid: string | null): Phaser.Geom.Rectangle[] {
    const s = uid === null ? undefined : this.state?.structures.find((x) => x.uid === uid);
    if (!s) return [new Phaser.Geom.Rectangle(0, 0, this.mapW * TILE, this.mapH * TILE)];
    const pad = 6;
    return cellsOf(this.theme, s).map(
      (c) =>
        new Phaser.Geom.Rectangle(
          c.x * TILE + pad,
          c.y * TILE + pad,
          TILE - 2 * pad,
          TILE - 2 * pad,
        ),
    );
  }

  private syncAgents(state: GameState): void {
    const alive = new Set(state.agents.map((a) => a.uid));
    for (const [uid, w] of this.walkers) {
      if (!alive.has(uid)) {
        w.shape.destroy();
        this.walkers.delete(uid);
      }
    }
    for (const a of state.agents) {
      const def = this.theme.agent(a.defId);
      if (!def || def.role === 'visitor') continue;
      const area = this.homeArea(def.housedIn.length > 0 ? a.homeUid : null);
      const key = this.spriteKey(a, def.sprite);
      let existing = this.walkers.get(a.uid);
      // Genes given later (older saves): draw it again in its colours.
      if (existing && existing.key !== key) {
        existing.shape.destroy();
        this.walkers.delete(a.uid);
        existing = undefined;
      }
      if (existing) {
        existing.area = area;
        // Unhappy animals look a bit faded; young ones are smaller.
        existing.shape.setAlpha(0.5 + 0.5 * ((a.stats.happiness ?? 50) / 100));
        existing.shape.setScale(lifeStage(this.theme, a) === 'young' ? 0.6 : 1);
        continue;
      }
      const start = randomPoint(area);
      const shape = this.drawToken(this.theme.pack.assets[def.sprite], key, 11);
      shape.setPosition(start.x, start.y).setDepth(def.role === 'staff' ? 4 : 3);
      if (lifeStage(this.theme, a) === 'young') shape.setScale(0.6);
      this.walkers.set(a.uid, {
        shape,
        area,
        target: randomPoint(area),
        speed: def.role === 'staff' ? 60 : 25,
        key,
      });
    }
  }

  /** The sprite's texture, recoloured once per colour variety for bred species. */
  private spriteKey(a: AgentInstance, sprite: string): string {
    const pack = this.callbacks.breeding(a.defId);
    const colors = pack ? varietyColors(pack, a) : undefined;
    if (!colors || !this.textures.exists(sprite)) return sprite;
    const key = varietyKey(sprite, colors);
    if (!this.textures.exists(key)) {
      const src = this.textures.get(sprite).getSourceImage();
      if (!(src instanceof HTMLImageElement) || !src.complete) return sprite;
      const canvas = varietyCanvas(src, src.width, src.height, colors);
      this.textures.addCanvas(key, canvas)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    return key;
  }

  /** Visitors stroll along the paths connected to the entrance (anywhere if there are none). */
  private syncVisitors(state: GameState): void {
    const visitorDef = this.theme.pack.agents.find((d) => d.role === 'visitor');
    const last = state.history.at(-1)?.visitors ?? 0;
    const hasResidents = state.agents.some((a) => a.homeUid !== null);
    const wanted = visitorDef && hasResidents ? Math.min(30, Math.ceil(last / 5)) : 0;
    const reached = reachable(state, this.theme);
    const paths = state.structures.filter(
      (s) => this.theme.structure(s.defId)?.category === 'path' && reached.has(s.uid),
    );
    const area = (): Phaser.Geom.Rectangle[] => {
      const p = paths.length > 0 ? paths[Math.floor(Math.random() * paths.length)] : undefined;
      return p
        ? [new Phaser.Geom.Rectangle(p.x * TILE + 6, p.y * TILE + 6, TILE - 12, TILE - 12)]
        : this.homeArea(null);
    };
    while (this.visitors.length > wanted) this.visitors.pop()?.shape.destroy();
    while (this.visitors.length < wanted && visitorDef) {
      const a = area();
      const shape = this.drawToken(this.theme.pack.assets[visitorDef.sprite], visitorDef.sprite, 6);
      const start = randomPoint(a);
      // Visitors are background life: small and a little see-through.
      shape.setPosition(start.x, start.y).setDepth(2).setAlpha(0.6);
      this.visitors.push({ shape, area: a, target: randomPoint(a), speed: 40 });
    }
    // Every now and then visitors pick another stretch of path.
    for (const v of this.visitors) if (Math.random() < 0.3) v.area = area();
  }

  private drawToken(
    asset: Asset | undefined,
    key: string,
    r: number,
  ): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0);
    if (asset?.kind === 'image') {
      // Sprites are pixel art for a whole cell: big walkers fill one, small ones half.
      const size = r >= 10 ? TILE : TILE / 2;
      c.add(this.add.image(0, 0, key).setDisplaySize(size, size));
      return c;
    }
    const color = asset ? toColor(asset.color) : 0xffffff;
    const body =
      asset?.shape === 'triangle'
        ? this.add.triangle(0, 0, -r, r, r, r, 0, -r, color)
        : this.add.circle(0, 0, r, color);
    body.setStrokeStyle(1, 0x222222);
    c.add(body);
    if (asset?.label && r >= 10) {
      const light = (toColor(asset.color) & 0xff) + ((toColor(asset.color) >> 8) & 0xff) > 300;
      c.add(
        this.add
          .text(0, 0, asset.label, {
            fontFamily: FONT,
            fontSize: '10px',
            color: light ? '#222222' : '#ffffff',
          })
          .setOrigin(0.5),
      );
    }
    return c;
  }

  private walk(w: Walker, delta: number): void {
    const { shape, target } = w;
    const dx = target.x - shape.x;
    const dy = target.y - shape.y;
    const dist = Math.hypot(dx, dy);
    const step = (w.speed * delta) / 1000;
    if (dist <= step || !w.area.some((r) => r.contains(target.x, target.y))) {
      w.target = nextPoint(w.area, shape.x, shape.y);
      return;
    }
    shape.setPosition(shape.x + (dx / dist) * step, shape.y + (dy / dist) * step);
    // Sprites face right; turn them round when walking left.
    const sprite = shape.list[0];
    if (sprite instanceof Phaser.GameObjects.Image && Math.abs(dx) > 1) sprite.setFlipX(dx < 0);
  }

  // ------------------------------------------------------------ input

  private tileAt(p: Phaser.Input.Pointer): Cell {
    return {
      x: Math.max(0, Math.min(this.mapW - 1, Math.floor(p.worldX / TILE))),
      y: Math.max(0, Math.min(this.mapH - 1, Math.floor(p.worldY / TILE))),
    };
  }

  /** The grid corner nearest the pointer (where a fence post goes). */
  private cornerAt(p: Phaser.Input.Pointer): Cell {
    return {
      x: Math.max(0, Math.min(this.mapW, Math.round(p.worldX / TILE))),
      y: Math.max(0, Math.min(this.mapH, Math.round(p.worldY / TILE))),
    };
  }

  /** The touch pointers that are down. */
  private fingers(): Phaser.Input.Pointer[] {
    return this.input.manager.pointers.filter((q) => q.isDown && q.wasTouch);
  }

  private startPinch(a: Phaser.Input.Pointer, b: Phaser.Input.Pointer): void {
    // Whatever the first finger started (a pan, a drawn path) is dropped.
    this.pan = undefined;
    if (this.dragStart) this.cancelDrag();
    this.pinch = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }

  private movePinch(a: Phaser.Input.Pointer, b: Phaser.Input.Pointer): void {
    const pinch = this.pinch;
    if (!pinch) return;
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    const cam = this.cameras.main;
    cam.setScroll(cam.scrollX - (x - pinch.x) / cam.zoom, cam.scrollY - (y - pinch.y) / cam.zoom);
    this.zoomAt(x, y, dist / pinch.dist);
    this.pinch = { dist, x, y };
  }

  private pointerDown(p: Phaser.Input.Pointer): void {
    const fingers = this.fingers();
    const [a, b] = fingers;
    if (a && b) {
      this.startPinch(a, b);
      return;
    }
    if (this.pinch || this.afterPinch) return;
    const button = p.rightButtonDown() ? 'right' : p.middleButtonDown() ? 'middle' : 'left';
    // Right and middle drags pan the map; so does a left drag with no tool or while drawing a fence.
    if (button !== 'left' || !this.tool || this.tool.kind === 'outline') {
      const cam = this.cameras.main;
      this.pan = {
        x: p.x,
        y: p.y,
        scrollX: cam.scrollX,
        scrollY: cam.scrollY,
        button,
        moved: false,
      };
      return;
    }
    this.down(p);
  }

  private pointerMove(p: Phaser.Input.Pointer): void {
    if (this.pinch) {
      const [a, b] = this.fingers();
      if (a && b) this.movePinch(a, b);
      return;
    }
    if (this.afterPinch) return;
    const pan = this.pan;
    if (pan) {
      const dx = p.x - pan.x;
      const dy = p.y - pan.y;
      if (!pan.moved && Math.hypot(dx, dy) > 5) pan.moved = true;
      if (pan.moved) {
        const cam = this.cameras.main;
        cam.setScroll(pan.scrollX - dx / cam.zoom, pan.scrollY - dy / cam.zoom);
        return;
      }
    }
    this.move(p);
  }

  private pointerUp(p: Phaser.Input.Pointer): void {
    if (this.pinch || this.afterPinch) {
      // Ignore lifts until every finger is off the screen.
      this.pinch = undefined;
      this.afterPinch = this.fingers().length > 0;
      return;
    }
    const pan = this.pan;
    if (pan) {
      this.pan = undefined;
      if (pan.moved) return;
      if (pan.button === 'right') this.cancel();
      else if (pan.button === 'left') {
        if (this.tool?.kind === 'outline') this.addPost(this.cornerAt(p));
        else this.click(p);
      }
      return;
    }
    this.up(p);
  }

  /** A click with no tool: select what is there. */
  private click(p: Phaser.Input.Pointer): void {
    const state = this.state;
    if (!state) return;
    const cell = this.tileAt(p);
    const hit = structureAt(state, this.theme, cell);
    if (hit) {
      this.callbacks.select({ kind: 'structure', uid: hit.uid });
      return;
    }
    const at = { x: p.worldX / TILE, y: p.worldY / TILE };
    const draft = state.drafts.find((d) =>
      d.points.some((a, i) => segmentDistance(at, a, d.points[i + 1] ?? a) < 0.4),
    );
    if (draft) {
      this.callbacks.select({ kind: 'draft', uid: draft.uid });
      return;
    }
    const grid = parcelGrid(this.theme);
    if (grid && !ownsCell(state, this.theme, cell)) {
      this.callbacks.select({
        kind: 'parcel',
        x: Math.floor(cell.x / grid.size),
        y: Math.floor(cell.y / grid.size),
      });
      return;
    }
    this.callbacks.select(null);
  }

  private cancel(): void {
    if (this.dragStart) this.cancelDrag();
    else if (this.tool?.kind === 'outline' && this.posts.length > 0) this.removePost();
    else if (this.tool) this.callbacks.cancel();
  }

  /** Drops the drag in progress without doing anything. */
  cancelDrag(): void {
    this.dragStart = undefined;
    this.dragCells = [];
    this.drawGhost();
  }

  /** The rectangle dragged from `a` to `b`, kept within the structure's size limits. */
  private areaRect(def: StructureDef, a: Cell, b: Cell): Cell & { w: number; h: number } {
    const r = def.resizable;
    const clampW = (n: number): number => (r ? Math.min(r.max.w, Math.max(r.min.w, n)) : n);
    const clampH = (n: number): number => (r ? Math.min(r.max.h, Math.max(r.min.h, n)) : n);
    const moved = a.x !== b.x || a.y !== b.y;
    const w = moved ? clampW(Math.abs(b.x - a.x) + 1) : def.size.w;
    const h = moved ? clampH(Math.abs(b.y - a.y) + 1) : def.size.h;
    return {
      x: b.x >= a.x ? a.x : a.x - w + 1,
      y: b.y >= a.y ? a.y : a.y - h + 1,
      w,
      h,
    };
  }

  private down(p: Phaser.Input.Pointer): void {
    const cell = this.tileAt(p);
    const tool = this.tool;
    if (!tool) return;
    this.dragStart = cell;
    this.dragLast = cell;
    this.dragCells = [];
    if (tool.kind === 'line' || tool.kind === 'paint') this.addDragCell(cell);
    this.hoverCell = cell;
    this.drawGhost();
  }

  private move(p: Phaser.Input.Pointer): void {
    if (!this.tool) return;
    const cell = this.tileAt(p);
    this.hoverCorner = this.cornerAt(p);
    if (this.dragStart && (this.tool.kind === 'line' || this.tool.kind === 'paint')) {
      // Fill in the cells between two pointer events edge to edge (never only
      // diagonally touching), so a fast drag still makes a connected path.
      let c = this.dragLast ?? cell;
      while (c.x !== cell.x || c.y !== cell.y) {
        c =
          c.x !== cell.x
            ? { x: c.x + Math.sign(cell.x - c.x), y: c.y }
            : { x: c.x, y: c.y + Math.sign(cell.y - c.y) };
        this.addDragCell(c);
      }
      this.dragLast = cell;
    }
    this.hoverCell = cell;
    this.drawGhost();
  }

  private up(p: Phaser.Input.Pointer): void {
    const tool = this.tool;
    const start = this.dragStart;
    this.dragStart = undefined;
    if (!tool || !start) return;
    const cell = this.tileAt(p);
    switch (tool.kind) {
      case 'place':
        this.callbacks.place(cell.x, cell.y);
        break;
      case 'area': {
        const r = this.areaRect(tool.def, start, cell);
        this.callbacks.place(r.x, r.y, r.w, r.h);
        break;
      }
      case 'line':
      case 'paint':
        if (this.dragCells.length > 0) this.callbacks.cells([...this.dragCells]);
        break;
      case 'furnish':
      case 'remove':
        this.callbacks.cell(cell.x, cell.y);
        break;
      case 'move':
        this.callbacks.place(cell.x, cell.y);
        break;
      case 'resize': {
        const r = this.areaRect(tool.def, start, cell);
        this.callbacks.place(r.x, r.y, r.w, r.h);
        break;
      }
      case 'arrange':
        if (!same(start, cell)) this.callbacks.moveItem(start, cell);
        break;
      case 'outline':
        break;
    }
    this.dragCells = [];
    this.drawGhost();
  }

  // ------------------------------------------------------------ fence posts

  private addPost(c: Cell): void {
    const posts = this.posts;
    const first = posts[0];
    const last = posts[posts.length - 1];
    if (first && posts.length >= 3 && same(c, first)) {
      if (selfIntersects(posts, true)) {
        this.refuse();
        return;
      }
      this.callbacks.closeOutline([...posts]);
      return;
    }
    if (last && same(c, last)) return;
    if (posts.some((q) => same(q, c)) || selfIntersects([...posts, c], false)) {
      this.refuse();
      return;
    }
    this.posts = [...posts, c];
    this.callbacks.posts(this.posts);
    this.drawGhost();
  }

  private removePost(): void {
    this.posts = this.posts.slice(0, -1);
    this.callbacks.posts(this.posts);
    this.drawGhost();
  }

  /** A post that can't go there: the fence flashes red for a moment. */
  private refuse(): void {
    this.refused = 400;
    this.drawGhost();
  }

  // ------------------------------------------------------------ ghost (what the tool would do)

  private addDragCell(c: Cell): void {
    const tool = this.tool;
    const state = this.state;
    if (tool?.kind === 'paint' && state) {
      if (tool.uid !== undefined) {
        const home = state.structures.find((s) => s.uid === tool.uid);
        if (!home || !contains(this.theme, home, c)) return;
      } else if (!this.paintable(c)) return;
    }
    const at = this.dragCells.findIndex((d) => same(d, c));
    if (at < 0) this.dragCells.push(c);
    // Paths: dragging back over the line takes the tiles after that point away.
    else if (tool?.kind === 'line') this.dragCells = this.dragCells.slice(0, at + 1);
  }

  /** Whether ground can be laid on a cell with the free paint tool. */
  private paintable(c: Cell): boolean {
    const state = this.state;
    if (!state || !ownsCell(state, this.theme, c)) return false;
    const s = structureAt(state, this.theme, c);
    if (!s) return true;
    return this.theme.structure(s.defId)?.ground !== undefined && contains(this.theme, s, c);
  }

  /** Whether the free furnish tool can put its thing on a cell. */
  private furnishable(c: Cell, natural: boolean): boolean {
    const state = this.state;
    if (!state || !ownsCell(state, this.theme, c)) return false;
    const s = structureAt(state, this.theme, c);
    if (s) {
      const home = (this.theme.structure(s.defId)?.capacity ?? 0) > 0 && contains(this.theme, s, c);
      return home && !s.items?.some((i) => s.x + i.x === c.x && s.y + i.y === c.y);
    }
    return natural && !decorAt(state, c);
  }

  private drawGhost(): void {
    const g = this.ghost;
    const state = this.state;
    const tool = this.tool;
    if (!g || !state) return;
    g.clear();
    if (!tool) return;
    const cell = this.hoverCell;
    const box = (x: number, y: number, w: number, h: number, ok: boolean): void => {
      g.fillStyle(ok ? 0xffffff : 0xd04040, 0.45);
      g.fillRect(x * TILE, y * TILE, w * TILE, h * TILE);
      g.lineStyle(2, ok ? 0xffffff : 0xd04040, 0.9);
      g.strokeRect(x * TILE, y * TILE, w * TILE, h * TILE);
    };
    const polygon = (pts: readonly Cell[], ok: boolean): void => {
      const v = pts.map((p) => vec(p.x * TILE, p.y * TILE));
      g.fillStyle(ok ? 0xffffff : 0xd04040, 0.35);
      g.fillPoints(v, true);
      g.lineStyle(2, ok ? 0xffffff : 0xd04040, 0.9);
      g.strokePoints(v, true, true);
    };
    switch (tool.kind) {
      case 'place':
        box(
          cell.x,
          cell.y,
          tool.def.size.w,
          tool.def.size.h,
          fits(state, this.theme, tool.def, cell.x, cell.y),
        );
        break;
      case 'area': {
        const r = this.areaRect(tool.def, this.dragStart ?? cell, cell);
        box(r.x, r.y, r.w, r.h, fits(state, this.theme, tool.def, r.x, r.y, r));
        break;
      }
      case 'resize': {
        const r = this.areaRect(tool.def, this.dragStart ?? cell, cell);
        box(r.x, r.y, r.w, r.h, fits(state, this.theme, tool.def, r.x, r.y, r, tool.uid));
        break;
      }
      case 'move': {
        const s = state.structures.find((x) => x.uid === tool.uid);
        const def = s ? this.theme.structure(s.defId) : undefined;
        if (tool.outline) {
          const pts = tool.outline.map((p) => ({ x: cell.x + p.x, y: cell.y + p.y }));
          polygon(
            pts,
            def !== undefined && fits(state, this.theme, def, 0, 0, def.size, tool.uid, pts),
          );
          break;
        }
        const size = { w: tool.w, h: tool.h };
        const ok =
          def !== undefined && fits(state, this.theme, def, cell.x, cell.y, size, tool.uid);
        box(cell.x, cell.y, tool.w, tool.h, ok);
        break;
      }
      case 'outline':
        this.drawOutlineGhost(g, state, tool.def, tool.reshape?.uid);
        break;
      case 'arrange': {
        const home = state.structures.find((s) => s.uid === tool.uid);
        const itemAt = (c: Cell): boolean =>
          home?.items?.some((i) => home.x + i.x === c.x && home.y + i.y === c.y) === true;
        const inside = home !== undefined && contains(this.theme, home, cell);
        const from = this.dragStart;
        if (from) {
          box(from.x, from.y, 1, 1, itemAt(from));
          box(cell.x, cell.y, 1, 1, inside && (same(from, cell) || !itemAt(cell)) && itemAt(from));
        } else {
          box(cell.x, cell.y, 1, 1, inside && itemAt(cell));
        }
        break;
      }
      case 'line': {
        const cells = this.dragStart ? this.dragCells : [cell];
        for (const c of cells) box(c.x, c.y, 1, 1, fits(state, this.theme, tool.def, c.x, c.y));
        break;
      }
      case 'paint': {
        const cells = this.dragStart ? this.dragCells : [cell];
        const home =
          tool.uid === undefined ? undefined : state.structures.find((s) => s.uid === tool.uid);
        for (const c of cells) {
          const ok = home ? contains(this.theme, home, c) : this.paintable(c);
          if (ok) {
            g.fillStyle(toColor(tool.color), 0.85);
            g.fillRect(c.x * TILE, c.y * TILE, TILE, TILE);
          } else if (!home) box(c.x, c.y, 1, 1, false);
        }
        break;
      }
      case 'furnish':
      case 'remove': {
        if (tool.uid === undefined) {
          const ok =
            tool.kind === 'furnish'
              ? this.furnishable(cell, tool.natural === true)
              : decorAt(state, cell) !== undefined ||
                state.structures.some(
                  (s) =>
                    contains(this.theme, s, cell) &&
                    s.items?.some((i) => s.x + i.x === cell.x && s.y + i.y === cell.y),
                );
          box(cell.x, cell.y, 1, 1, ok);
          break;
        }
        const home = state.structures.find((s) => s.uid === tool.uid);
        const inside = home !== undefined && contains(this.theme, home, cell);
        const taken = home?.items?.some((i) => home.x + i.x === cell.x && home.y + i.y === cell.y);
        box(cell.x, cell.y, 1, 1, inside && (tool.kind === 'furnish' ? !taken : taken === true));
        break;
      }
    }
  }

  /** The fence so far, the next stretch to the pointer, and the closing line back to the first post. */
  private drawOutlineGhost(
    g: Phaser.GameObjects.Graphics,
    state: GameState,
    def: StructureDef,
    /** The enclosure being reshaped: its own cells are no obstacle. */
    ignoreUid?: string,
  ): void {
    const posts = this.posts;
    const hover = this.hoverCorner;
    const first = posts[0];
    const closing = first !== undefined && posts.length >= 3 && same(hover, first);
    const onLast = posts.length > 0 && same(hover, posts[posts.length - 1] ?? hover);
    const chain = closing || onLast ? posts : [...posts, hover];
    const bad = this.refused > 0 || (chain.length > 1 && selfIntersects(chain, closing));
    if (chain.length >= 3) {
      const ok = !bad && fits(state, this.theme, def, 0, 0, def.size, ignoreUid, chain);
      g.fillStyle(ok ? 0xffffff : 0xd04040, 0.28);
      g.fillPoints(
        chain.map((c) => vec(c.x * TILE, c.y * TILE)),
        true,
      );
    }
    const color = bad ? 0xd04040 : 0xffffff;
    g.lineStyle(4, color, 0.95);
    for (let i = 0; i + 1 < chain.length; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      if (a && b) g.lineBetween(a.x * TILE, a.y * TILE, b.x * TILE, b.y * TILE);
    }
    const last = chain[chain.length - 1];
    if (first && last && chain.length >= 3) {
      g.lineStyle(2, color, 0.7);
      dashed(g, { x: last.x * TILE, y: last.y * TILE }, { x: first.x * TILE, y: first.y * TILE });
    }
    g.fillStyle(FENCE);
    for (const c of posts) g.fillRect(c.x * TILE - 4, c.y * TILE - 4, 9, 9);
    if (first) {
      // The first post: click it again to close the fence.
      g.lineStyle(3, posts.length >= 3 ? 0xffd84a : 0xffffff, 1);
      g.strokeCircle(first.x * TILE, first.y * TILE, closing ? 11 : 8);
    }
    if (!closing) {
      g.fillStyle(color, 0.9);
      g.fillCircle(hover.x * TILE, hover.y * TILE, 5);
    }
  }

  private syncSelection(): void {
    const g = this.selection;
    const state = this.state;
    if (!g) return;
    g.clear();
    const sel = this.selected;
    if (!sel || !state) return;
    g.lineStyle(3, 0xffffff, 1);
    if (sel.kind === 'structure') {
      const s = state.structures.find((x) => x.uid === sel.uid);
      if (!s) return;
      const outline = outlineOf(s);
      if (outline) {
        g.strokePoints(
          outline.map((p) => vec(p.x * TILE, p.y * TILE)),
          true,
          true,
        );
        return;
      }
      const { w, h } = sizeOf(this.theme, s);
      g.strokeRect(s.x * TILE, s.y * TILE, w * TILE, h * TILE);
    } else if (sel.kind === 'draft') {
      const d = state.drafts.find((x) => x.uid === sel.uid);
      if (!d) return;
      g.lineStyle(6, 0xffffff, 0.8);
      g.strokePoints(
        d.points.map((p) => vec(p.x * TILE, p.y * TILE)),
        false,
        true,
      );
    } else {
      const grid = parcelGrid(this.theme);
      if (!grid) return;
      const p = grid.size * TILE;
      g.lineStyle(4, 0xffd84a, 1);
      g.strokeRect(sel.x * p, sel.y * p, p, p);
    }
  }
}

function randomPoint(area: readonly Phaser.Geom.Rectangle[]): Phaser.Math.Vector2 {
  const r = area[Math.floor(Math.random() * area.length)] ?? new Phaser.Geom.Rectangle(0, 0, 1, 1);
  return new Phaser.Math.Vector2(r.x + Math.random() * r.width, r.y + Math.random() * r.height);
}

/** A next target not too far away (so walkers in odd-shaped homes stay inside). */
function nextPoint(
  area: readonly Phaser.Geom.Rectangle[],
  x: number,
  y: number,
): Phaser.Math.Vector2 {
  const near = area.filter((r) => Math.hypot(r.centerX - x, r.centerY - y) < 2.2 * TILE);
  return randomPoint(near.length > 0 ? near : area);
}
