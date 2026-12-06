import {
  fits,
  type Asset,
  type GameState,
  type LoadedTheme,
  type StructureDef,
} from '@sprachzoo/core';
import * as Phaser from 'phaser';

export const TILE = 32;

export interface WorldCallbacks {
  /** A structure was clicked (null: empty ground). */
  select(uid: string | null): void;
  /** A tile was chosen while placing. */
  place(x: number, y: number): void;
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

const toColor = (hex: string): number => Number.parseInt(hex.slice(1), 16);

/**
 * Draws the zoo from `GameState`: tiles, structures, wandering animals, keepers
 * and visitors. Purely a view: movement is decoration, the simulation decides
 * everything. Talks back only through `WorldCallbacks`.
 */
export class WorldScene extends Phaser.Scene {
  private state: GameState | undefined;
  private placing: StructureDef | undefined;
  private selected: string | undefined;

  private readonly structureViews = new Map<string, Phaser.GameObjects.Container>();
  private readonly walkers = new Map<string, Walker>();
  private visitors: Walker[] = [];
  private ghost: Phaser.GameObjects.Rectangle | undefined;
  private selection: Phaser.GameObjects.Rectangle | undefined;
  private ready = false;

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
    g.lineStyle(1, GRID, 0.6);
    for (let x = 0; x <= this.mapW; x++) g.lineBetween(x * TILE, 0, x * TILE, this.mapH * TILE);
    for (let y = 0; y <= this.mapH; y++) g.lineBetween(0, y * TILE, this.mapW * TILE, y * TILE);

    this.selection = this.add.rectangle(0, 0, TILE, TILE).setOrigin(0).setDepth(5);
    this.selection.setStrokeStyle(3, 0xffffff).setVisible(false);
    this.ghost = this.add.rectangle(0, 0, TILE, TILE, 0xffffff, 0.35).setOrigin(0).setDepth(6);
    this.ghost.setVisible(false);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.moveGhost(p);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.click(p);
    });
    this.ready = true;
    if (this.state) this.sync(this.state);
  }

  /** Called by Angular whenever the game state changes. */
  sync(state: GameState): void {
    this.state = state;
    if (!this.ready) return;
    this.syncStructures(state);
    this.syncAgents(state);
    this.syncVisitors(state);
    this.syncSelection();
  }

  setPlacing(def: StructureDef | undefined): void {
    this.placing = def;
    if (!this.ghost) return;
    this.ghost.setVisible(def !== undefined);
    if (def) this.ghost.setSize(def.size.w * TILE, def.size.h * TILE);
  }

  setSelected(uid: string | undefined): void {
    this.selected = uid;
    if (this.ready) this.syncSelection();
  }

  override update(_time: number, delta: number): void {
    for (const w of [...this.walkers.values(), ...this.visitors]) this.walk(w, delta);
  }

  // ------------------------------------------------------------ structures

  private syncStructures(state: GameState): void {
    const alive = new Set(state.structures.map((s) => s.uid));
    for (const [uid, view] of this.structureViews) {
      if (!alive.has(uid)) {
        view.destroy();
        this.structureViews.delete(uid);
      }
    }
    for (const s of state.structures) {
      const def = this.theme.structure(s.defId);
      if (!def) continue;
      let view = this.structureViews.get(s.uid);
      if (!view) {
        view = this.drawStructure(def, s.x, s.y);
        this.structureViews.set(s.uid, view);
      }
      // Run-down buildings fade a little.
      view.setAlpha(0.55 + 0.45 * (s.condition / 100));
    }
  }

  private drawStructure(def: StructureDef, x: number, y: number): Phaser.GameObjects.Container {
    const w = def.size.w * TILE;
    const h = def.size.h * TILE;
    const asset = this.theme.pack.assets[def.sprite];
    const container = this.add.container(x * TILE, y * TILE).setDepth(1);
    if (asset?.kind === 'image') {
      container.add(this.add.image(0, 0, def.sprite).setOrigin(0).setDisplaySize(w, h));
    } else {
      const color = asset ? toColor(asset.color) : 0xaaaaaa;
      const isHabitat = (def.capacity ?? 0) > 0;
      const rect = this.add.rectangle(0, 0, w, h, color).setOrigin(0);
      // Habitats get a wooden fence.
      rect.setStrokeStyle(isHabitat ? 4 : 1, isHabitat ? 0x7a5a30 : 0x444444);
      container.add(rect);
      if (asset?.label) {
        container.add(
          this.add
            .text(w / 2, h / 2, asset.label, {
              fontSize: '14px',
              color: '#ffffff',
              fontStyle: 'bold',
            })
            .setOrigin(0.5),
        );
      }
    }
    return container;
  }

  // ------------------------------------------------------------ walkers

  private homeBounds(uid: string | null): Phaser.Geom.Rectangle {
    const s = uid === null ? undefined : this.state?.structures.find((x) => x.uid === uid);
    const def = s ? this.theme.structure(s.defId) : undefined;
    if (!s || !def) return new Phaser.Geom.Rectangle(0, 0, this.mapW * TILE, this.mapH * TILE);
    const pad = 8;
    return new Phaser.Geom.Rectangle(
      s.x * TILE + pad,
      s.y * TILE + pad,
      def.size.w * TILE - 2 * pad,
      def.size.h * TILE - 2 * pad,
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
        // Unhappy animals move slowly and look a bit faded.
        existing.shape.setAlpha(0.5 + 0.5 * ((a.stats.happiness ?? 50) / 100));
        continue;
      }
      const start = randomPoint(bounds);
      const shape = this.drawToken(this.theme.pack.assets[def.sprite], def.sprite, 11);
      shape.setPosition(start.x, start.y).setDepth(def.role === 'staff' ? 4 : 3);
      this.walkers.set(a.uid, {
        shape,
        bounds,
        target: randomPoint(bounds),
        speed: def.role === 'staff' ? 60 : 25,
      });
    }
  }

  private syncVisitors(state: GameState): void {
    const visitorDef = this.theme.pack.agents.find((d) => d.role === 'visitor');
    const last = state.history.at(-1)?.visitors ?? 0;
    const hasResidents = state.agents.some((a) => a.homeUid !== null);
    const wanted = visitorDef && hasResidents ? Math.min(25, Math.ceil(last / 5)) : 0;
    while (this.visitors.length > wanted) this.visitors.pop()?.shape.destroy();
    while (this.visitors.length < wanted && visitorDef) {
      const bounds = this.homeBounds(null);
      const shape = this.drawToken(this.theme.pack.assets[visitorDef.sprite], visitorDef.sprite, 6);
      const start = randomPoint(bounds);
      shape.setPosition(start.x, start.y).setDepth(2);
      this.visitors.push({ shape, bounds, target: randomPoint(bounds), speed: 40 });
    }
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
      if (!w.bounds.contains(shape.x, shape.y)) {
        const p = randomPoint(w.bounds);
        shape.setPosition(p.x, p.y);
      }
      return;
    }
    shape.setPosition(shape.x + (dx / dist) * step, shape.y + (dy / dist) * step);
  }

  // ------------------------------------------------------------ input

  private tileAt(p: Phaser.Input.Pointer): { x: number; y: number } {
    return { x: Math.floor(p.worldX / TILE), y: Math.floor(p.worldY / TILE) };
  }

  private moveGhost(p: Phaser.Input.Pointer): void {
    if (!this.placing || !this.ghost || !this.state) return;
    const { x, y } = this.tileAt(p);
    const ok = fits(this.state, this.theme, this.placing, x, y);
    this.ghost.setPosition(x * TILE, y * TILE).setFillStyle(ok ? 0xffffff : 0xd04040, 0.45);
  }

  private click(p: Phaser.Input.Pointer): void {
    const { x, y } = this.tileAt(p);
    if (this.placing) {
      this.callbacks.place(x, y);
      return;
    }
    const hit = this.state?.structures.find((s) => {
      const def = this.theme.structure(s.defId);
      return def && x >= s.x && x < s.x + def.size.w && y >= s.y && y < s.y + def.size.h;
    });
    this.callbacks.select(hit?.uid ?? null);
  }

  private syncSelection(): void {
    if (!this.selection) return;
    const s = this.state?.structures.find((x) => x.uid === this.selected);
    const def = s ? this.theme.structure(s.defId) : undefined;
    if (!s || !def) {
      this.selection.setVisible(false);
      return;
    }
    this.selection
      .setPosition(s.x * TILE, s.y * TILE)
      .setSize(def.size.w * TILE, def.size.h * TILE)
      .setVisible(true);
  }
}

function randomPoint(r: Phaser.Geom.Rectangle): Phaser.Math.Vector2 {
  return new Phaser.Math.Vector2(r.x + Math.random() * r.width, r.y + Math.random() * r.height);
}
