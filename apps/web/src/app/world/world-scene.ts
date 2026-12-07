import {
  contains,
  entranceCells,
  fits,
  groundOf,
  landWidth,
  lifeStage,
  needsPath,
  reachable,
  sizeOf,
  type Asset,
  type Cell,
  type GameState,
  type LoadedTheme,
  type StructureDef,
  type StructureInstance,
} from '@sprachzoo/core';
import * as Phaser from 'phaser';

export const TILE = 32;

/** What a click or drag on the map does. */
export type Tool =
  /** Fixed-size building: click to place. */
  | { readonly kind: 'place'; readonly def: StructureDef }
  /** Resizable building: drag out a rectangle. */
  | { readonly kind: 'area'; readonly def: StructureDef }
  /** Paths: drag to lay a line of tiles. */
  | { readonly kind: 'line'; readonly def: StructureDef }
  /** New ground: drag over cells of one enclosure. */
  | { readonly kind: 'paint'; readonly uid: string; readonly color: string }
  /** Furnishing: click a free cell of one enclosure. */
  | { readonly kind: 'furnish'; readonly uid: string }
  /** Take a furnishing out: click it. */
  | { readonly kind: 'remove'; readonly uid: string }
  /** Drag a furnishing to another cell of its enclosure. */
  | { readonly kind: 'arrange'; readonly uid: string }
  /** Pick a new place for a structure: click where its top-left corner goes. */
  | { readonly kind: 'move'; readonly uid: string; readonly w: number; readonly h: number }
  /** Drag out a new size (and place) for a resizable structure. */
  | { readonly kind: 'resize'; readonly uid: string; readonly def: StructureDef };

export interface WorldCallbacks {
  /** A structure was clicked (null: empty ground). */
  select(uid: string | null): void;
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
}

interface Walker {
  readonly shape: Phaser.GameObjects.Container;
  /** Area the walker stays in, in pixels. */
  bounds: Phaser.Geom.Rectangle;
  target: Phaser.Math.Vector2;
  readonly speed: number;
}

const GRASS = 0x9cc97a;
const GRID = 0x8bb86b;
const FENCE = 0x7a5a30;

const toColor = (hex: string): number => Number.parseInt(hex.slice(1), 16);

/** A darker (f < 1) or lighter (f > 1) shade. */
function shade(color: number, f: number): number {
  const c = (shift: number): number =>
    Math.max(0, Math.min(255, Math.round(((color >> shift) & 0xff) * f)));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}

/**
 * Draws the zoo from `GameState`: land, entrance, structures with their ground
 * and furnishings, wandering animals, keepers and visitors. Purely a view:
 * movement is decoration, the simulation decides everything. Talks back only
 * through `WorldCallbacks`.
 */
export class WorldScene extends Phaser.Scene {
  private state: GameState | undefined;
  private tool: Tool | undefined;
  private selected: string | undefined;

  private readonly structureViews = new Map<
    string,
    { view: Phaser.GameObjects.Container; signature: string }
  >();
  private readonly walkers = new Map<string, Walker>();
  private visitors: Walker[] = [];
  private land: Phaser.GameObjects.Graphics | undefined;
  private landShown = -1;
  private ghost: Phaser.GameObjects.Graphics | undefined;
  private selection: Phaser.GameObjects.Rectangle | undefined;
  private ready = false;

  /** Drag in progress. */
  private dragStart: Cell | undefined;
  private dragLast: Cell | undefined;
  private dragCells: Cell[] = [];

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
    this.drawEntrance();
    this.land = this.add.graphics().setDepth(7);

    this.selection = this.add.rectangle(0, 0, TILE, TILE).setOrigin(0).setDepth(5);
    this.selection.setStrokeStyle(3, 0xffffff).setVisible(false);
    this.ghost = this.add.graphics().setDepth(6);

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      // Right click: cancel the drag, or with none, the tool.
      if (p.rightButtonDown()) this.cancel();
      else this.down(p);
    });
    this.input.keyboard?.on('keydown-ESC', () => {
      this.cancel();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.move(p);
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      this.up(p);
    });
    this.ready = true;
    if (this.state) this.sync(this.state);
  }

  /** Called by Angular whenever the game state changes. */
  sync(state: GameState): void {
    this.state = state;
    if (!this.ready) return;
    this.syncLand(state);
    this.syncStructures(state);
    this.syncAgents(state);
    this.syncVisitors(state);
    this.syncSelection();
  }

  setTool(tool: Tool | undefined): void {
    this.tool = tool;
    this.dragStart = undefined;
    this.dragCells = [];
    this.ghost?.clear();
  }

  private cancel(): void {
    if (this.dragStart) this.cancelDrag();
    else if (this.tool) this.callbacks.cancel();
  }

  /** Drops the drag in progress without doing anything. */
  cancelDrag(): void {
    this.dragStart = undefined;
    this.dragCells = [];
    if (this.dragLast) this.drawGhost(this.dragLast);
  }

  setSelected(uid: string | undefined): void {
    this.selected = uid;
    if (this.ready) this.syncSelection();
  }

  override update(_time: number, delta: number): void {
    for (const w of [...this.walkers.values(), ...this.visitors]) this.walk(w, delta);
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
      .text(x + w / 2, y - 34, 'Eingang', { fontSize: '11px', color: '#3a2a14', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(4);
  }

  /** Land not yet open (more opens with a better zoo rating). */
  private syncLand(state: GameState): void {
    const open = landWidth(state, this.theme);
    if (!this.land || open === this.landShown) return;
    this.landShown = open;
    this.land.clear();
    if (open >= this.mapW) return;
    const x = open * TILE;
    const w = (this.mapW - open) * TILE;
    const h = this.mapH * TILE;
    this.land.fillStyle(0x4d6b3c, 0.55);
    this.land.fillRect(x, 0, w, h);
    this.land.lineStyle(1, 0x3b5530, 0.5);
    for (let d = -h; d < w; d += 16) this.land.lineBetween(x + d, h, x + d + h, 0);
    this.land.lineStyle(3, 0xffffff, 0.7);
    this.land.lineBetween(x, 0, x, h);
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
        s.w,
        s.h,
        s.ground,
        s.items,
        cut,
        s.quality,
        s.skin,
        s.level,
      ]);
      const existing = this.structureViews.get(s.uid);
      if (existing?.signature !== signature) {
        existing?.view.destroy();
        const view = this.drawStructure(def, s, cut);
        this.structureViews.set(s.uid, { view, signature });
      }
      // Run-down buildings fade a little.
      this.structureViews.get(s.uid)?.view.setAlpha(0.6 + 0.4 * (s.condition / 100));
    }
  }

  private skinOf(s: StructureInstance): { color: string; accent?: string } | undefined {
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
    const asset = this.theme.pack.assets[def.sprite];
    const container = this.add.container(s.x * TILE, s.y * TILE).setDepth(1);
    if (asset?.kind === 'image') {
      container.add(this.add.image(0, 0, def.sprite).setOrigin(0).setDisplaySize(w, h));
    } else if (def.ground !== undefined) {
      this.drawHabitat(container, s, cw, ch);
    } else if (def.category === 'path') {
      this.drawPath(container, def, asset);
    } else {
      this.drawBuilding(container, def, asset, w, h, this.skinOf(s));
    }
    if ((s.level ?? 1) > 1) {
      // Upgrades: a small star per level above the first.
      container.add(
        this.add
          .text(3, h - 3, '★'.repeat((s.level ?? 1) - 1), {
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
      const badge = this.add.circle(w - 7, 7, 7, 0xd04040).setStrokeStyle(1, 0xffffff);
      const mark = this.add
        .text(w - 7, 7, '!', { fontSize: '11px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5);
      container.add([badge, mark]);
    }
    return container;
  }

  private drawHabitat(
    container: Phaser.GameObjects.Container,
    s: StructureInstance,
    cw: number,
    ch: number,
  ): void {
    const g = this.add.graphics();
    const ground = groundOf(this.theme, s);
    ground.forEach((t, i) => {
      const x = (i % cw) * TILE;
      const y = Math.floor(i / cw) * TILE;
      const def = this.theme.terrain(t);
      const color = def ? toColor(def.color) : GRASS;
      g.fillStyle(color);
      g.fillRect(x, y, TILE, TILE);
      this.groundPattern(g, t, color, x, y, i);
    });
    // Fence with posts, in the enclosure's look (skin) if it has one.
    const skin = this.skinOf(s);
    const fence = skin ? toColor(skin.color) : FENCE;
    g.lineStyle(skin ? 6 : 4, fence);
    g.strokeRect(1, 1, cw * TILE - 2, ch * TILE - 2);
    g.fillStyle(skin?.accent ? toColor(skin.accent) : shade(fence, 0.7));
    for (let x = 0; x <= cw; x++) {
      g.fillRect(x * TILE - 2, -2, 5, 5);
      g.fillRect(x * TILE - 2, ch * TILE - 3, 5, 5);
    }
    for (let y = 0; y <= ch; y++) {
      g.fillRect(-2, y * TILE - 2, 5, 5);
      g.fillRect(cw * TILE - 3, y * TILE - 2, 5, 5);
    }
    container.add(g);
    for (const item of s.items ?? []) {
      const def = this.theme.furnishing(item.defId);
      if (!def) continue;
      container.add(
        this.drawFurnishing(
          this.theme.pack.assets[def.sprite],
          def.sprite,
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
    if (asset?.kind === 'image') return this.add.image(x, y, key).setDisplaySize(2 * r, 2 * r);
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
        g.fillPoints(
          [
            new Phaser.Math.Vector2(0, -r),
            new Phaser.Math.Vector2(r, 0),
            new Phaser.Math.Vector2(0, r - 3),
            new Phaser.Math.Vector2(-r, 0),
          ],
          true,
        );
        break;
      case 'hexagon': {
        const pts = Array.from(
          { length: 6 },
          (_, k) =>
            new Phaser.Math.Vector2(
              r * Math.cos((Math.PI / 3) * k),
              r * Math.sin((Math.PI / 3) * k),
            ),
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
          return new Phaser.Math.Vector2(rad * Math.cos(a), rad * Math.sin(a));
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

  private homeBounds(uid: string | null): Phaser.Geom.Rectangle {
    const s = uid === null ? undefined : this.state?.structures.find((x) => x.uid === uid);
    if (!s) return new Phaser.Geom.Rectangle(0, 0, this.mapW * TILE, this.mapH * TILE);
    const { w, h } = sizeOf(this.theme, s);
    const pad = 8;
    return new Phaser.Geom.Rectangle(
      s.x * TILE + pad,
      s.y * TILE + pad,
      w * TILE - 2 * pad,
      h * TILE - 2 * pad,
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
      const bounds = this.homeBounds(def.housedIn.length > 0 ? a.homeUid : null);
      const existing = this.walkers.get(a.uid);
      if (existing) {
        existing.bounds = bounds;
        // Unhappy animals look a bit faded; young ones are smaller.
        existing.shape.setAlpha(0.5 + 0.5 * ((a.stats.happiness ?? 50) / 100));
        existing.shape.setScale(lifeStage(this.theme, a) === 'young' ? 0.6 : 1);
        continue;
      }
      const start = randomPoint(bounds);
      const shape = this.drawToken(this.theme.pack.assets[def.sprite], def.sprite, 11);
      shape.setPosition(start.x, start.y).setDepth(def.role === 'staff' ? 4 : 3);
      if (lifeStage(this.theme, a) === 'young') shape.setScale(0.6);
      this.walkers.set(a.uid, {
        shape,
        bounds,
        target: randomPoint(bounds),
        speed: def.role === 'staff' ? 60 : 25,
      });
    }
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
    const area = (): Phaser.Geom.Rectangle => {
      const p = paths.length > 0 ? paths[Math.floor(Math.random() * paths.length)] : undefined;
      return p
        ? new Phaser.Geom.Rectangle(p.x * TILE + 6, p.y * TILE + 6, TILE - 12, TILE - 12)
        : this.homeBounds(null);
    };
    while (this.visitors.length > wanted) this.visitors.pop()?.shape.destroy();
    while (this.visitors.length < wanted && visitorDef) {
      const bounds = area();
      const shape = this.drawToken(this.theme.pack.assets[visitorDef.sprite], visitorDef.sprite, 6);
      const start = randomPoint(bounds);
      shape.setPosition(start.x, start.y).setDepth(2);
      this.visitors.push({ shape, bounds, target: randomPoint(bounds), speed: 40 });
    }
    // Every now and then visitors pick another stretch of path.
    for (const v of this.visitors) if (Math.random() < 0.3) v.bounds = area();
  }

  private drawToken(
    asset: Asset | undefined,
    key: string,
    r: number,
  ): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0);
    if (asset?.kind === 'image') {
      c.add(this.add.image(0, 0, key).setDisplaySize(r * 2, r * 2));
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
          .text(0, 0, asset.label, { fontSize: '10px', color: light ? '#222222' : '#ffffff' })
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
    if (dist <= step || !w.bounds.contains(target.x, target.y)) {
      w.target = randomPoint(w.bounds);
      return;
    }
    shape.setPosition(shape.x + (dx / dist) * step, shape.y + (dy / dist) * step);
  }

  // ------------------------------------------------------------ input

  private tileAt(p: Phaser.Input.Pointer): Cell {
    return {
      x: Math.max(0, Math.min(this.mapW - 1, Math.floor(p.worldX / TILE))),
      y: Math.max(0, Math.min(this.mapH - 1, Math.floor(p.worldY / TILE))),
    };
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
    if (!tool) {
      const hit = this.state?.structures.find((s) => contains(this.theme, s, cell));
      this.callbacks.select(hit?.uid ?? null);
      return;
    }
    this.dragStart = cell;
    this.dragLast = cell;
    this.dragCells = [];
    if (tool.kind === 'line' || tool.kind === 'paint') this.addDragCell(cell);
    this.drawGhost(cell);
  }

  private move(p: Phaser.Input.Pointer): void {
    if (!this.tool) return;
    const cell = this.tileAt(p);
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
    this.drawGhost(cell);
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
        if (start.x !== cell.x || start.y !== cell.y) this.callbacks.moveItem(start, cell);
        break;
    }
    this.dragCells = [];
    this.drawGhost(cell);
  }

  private addDragCell(c: Cell): void {
    const tool = this.tool;
    if (tool?.kind === 'paint') {
      const home = this.state?.structures.find((s) => s.uid === tool.uid);
      if (!home || !contains(this.theme, home, c)) return;
    }
    const at = this.dragCells.findIndex((d) => d.x === c.x && d.y === c.y);
    if (at < 0) this.dragCells.push(c);
    // Paths: dragging back over the line takes the tiles after that point away.
    else if (tool?.kind === 'line') this.dragCells = this.dragCells.slice(0, at + 1);
  }

  private drawGhost(cell: Cell): void {
    const g = this.ghost;
    const state = this.state;
    const tool = this.tool;
    if (!g || !state) return;
    g.clear();
    if (!tool) return;
    const box = (x: number, y: number, w: number, h: number, ok: boolean): void => {
      g.fillStyle(ok ? 0xffffff : 0xd04040, 0.45);
      g.fillRect(x * TILE, y * TILE, w * TILE, h * TILE);
      g.lineStyle(2, ok ? 0xffffff : 0xd04040, 0.9);
      g.strokeRect(x * TILE, y * TILE, w * TILE, h * TILE);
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
        const size = { w: tool.w, h: tool.h };
        const ok =
          def !== undefined && fits(state, this.theme, def, cell.x, cell.y, size, tool.uid);
        box(cell.x, cell.y, tool.w, tool.h, ok);
        break;
      }
      case 'arrange': {
        const home = state.structures.find((s) => s.uid === tool.uid);
        const itemAt = (c: Cell): boolean =>
          home?.items?.some((i) => home.x + i.x === c.x && home.y + i.y === c.y) === true;
        const inside = home !== undefined && contains(this.theme, home, cell);
        const from = this.dragStart;
        if (from) {
          box(from.x, from.y, 1, 1, itemAt(from));
          const same = from.x === cell.x && from.y === cell.y;
          box(cell.x, cell.y, 1, 1, inside && (same || !itemAt(cell)) && itemAt(from));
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
        g.fillStyle(toColor(tool.color), 0.85);
        const cells = this.dragStart ? this.dragCells : [cell];
        const home = state.structures.find((s) => s.uid === tool.uid);
        for (const c of cells) {
          if (home && contains(this.theme, home, c)) g.fillRect(c.x * TILE, c.y * TILE, TILE, TILE);
        }
        break;
      }
      case 'furnish':
      case 'remove': {
        const home = state.structures.find((s) => s.uid === tool.uid);
        const inside = home !== undefined && contains(this.theme, home, cell);
        const taken = home?.items?.some((i) => home.x + i.x === cell.x && home.y + i.y === cell.y);
        box(cell.x, cell.y, 1, 1, inside && (tool.kind === 'furnish' ? !taken : taken === true));
        break;
      }
    }
  }

  private syncSelection(): void {
    if (!this.selection) return;
    const s = this.state?.structures.find((x) => x.uid === this.selected);
    if (!s) {
      this.selection.setVisible(false);
      return;
    }
    const { w, h } = sizeOf(this.theme, s);
    this.selection
      .setPosition(s.x * TILE, s.y * TILE)
      .setSize(w * TILE, h * TILE)
      .setVisible(true);
    // keep the outline above the structure it marks
    this.selection.setDepth(5);
  }
}

function randomPoint(r: Phaser.Geom.Rectangle): Phaser.Math.Vector2 {
  return new Phaser.Math.Vector2(r.x + Math.random() * r.width, r.y + Math.random() * r.height);
}
