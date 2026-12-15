import {
  Component,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  output,
  viewChild,
  type AfterViewInit,
  type OnDestroy,
} from '@angular/core';
import type { Cell } from '@sprachzoo/core';
import * as Phaser from 'phaser';
import { GameService } from '../game.service';
import type { Selection } from '../map-ui.service';
import { WorldScene, type Tool } from './world-scene';

/** Hosts the Phaser canvas (filling its parent) and keeps the scene in step with the game state. */
@Component({
  selector: 'app-world',
  template: `
    <div #host class="world"></div>
    <div class="map-controls">
      <button type="button" title="Zoom in (+ or mouse wheel)" (click)="zoom(1.25)">+</button>
      <button type="button" title="Zoom out (− or mouse wheel)" (click)="zoom(0.8)">−</button>
      <button type="button" title="Back to the zoo" (click)="home()">⌂</button>
    </div>
  `,
})
export class WorldComponent implements AfterViewInit, OnDestroy {
  private readonly game = inject(GameService);
  private readonly zone = inject(NgZone);
  readonly tool = input<Tool | undefined>(undefined);
  readonly selected = input<Selection | undefined>(undefined);
  /** A cell to centre the camera on (a new object each time). */
  readonly focus = input<{ readonly cell: Cell } | undefined>(undefined);
  readonly select = output<Selection | null>();
  readonly place = output<{ x: number; y: number; w?: number; h?: number }>();
  readonly cells = output<readonly Cell[]>();
  readonly cell = output<Cell>();
  readonly moveItem = output<{ from: Cell; to: Cell }>();
  readonly cancel = output();
  readonly posts = output<readonly Cell[]>();
  readonly closeOutline = output<readonly Cell[]>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private phaser: Phaser.Game | undefined;
  private scene: WorldScene | undefined;

  constructor() {
    effect(() => {
      const state = this.game.state();
      if (state) this.scene?.sync(state);
    });
    // Read the signals before `?.`: a short-circuited call would never subscribe to them.
    effect(() => {
      const tool = this.tool();
      this.scene?.setTool(tool);
    });
    effect(() => {
      const selected = this.selected();
      this.scene?.setSelected(selected);
    });
    effect(() => {
      const focus = this.focus();
      if (focus) this.scene?.showCell(focus.cell);
    });
  }

  zoom(f: number): void {
    this.scene?.zoomBy(f);
  }

  home(): void {
    this.scene?.home();
  }

  ngAfterViewInit(): void {
    const { mapWidth, mapHeight } = this.game.core.balance;
    const run =
      <A extends unknown[]>(f: (...a: A) => void) =>
      (...a: A): void => {
        this.zone.run(() => {
          f(...a);
        });
      };
    this.scene = new WorldScene(this.game.theme, mapWidth, mapHeight, {
      select: run((sel) => {
        this.select.emit(sel);
      }),
      place: run((x, y, w, h) => {
        this.place.emit({ x, y, ...(w !== undefined && h !== undefined ? { w, h } : {}) });
      }),
      cells: run((cells) => {
        this.cells.emit(cells);
      }),
      cell: run((x, y) => {
        this.cell.emit({ x, y });
      }),
      cancel: run(() => {
        this.cancel.emit();
      }),
      moveItem: run((from, to) => {
        this.moveItem.emit({ from, to });
      }),
      posts: run((points) => {
        this.posts.emit(points);
      }),
      closeOutline: run((points) => {
        this.closeOutline.emit(points);
      }),
      breeding: (species) => this.game.core.breeding(species),
    });
    // Phaser's game loop runs outside Angular: nothing in it needs change detection.
    this.zone.runOutsideAngular(() => {
      this.phaser = new Phaser.Game({
        type: Phaser.AUTO,
        parent: this.host().nativeElement,
        backgroundColor: '#5f7d4c',
        scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
        banner: false,
        scene: this.scene,
      });
    });
    const state = this.game.state();
    const tool = this.tool();
    if (state) this.scene.sync(state);
    this.scene.setTool(tool);
    this.scene.setSelected(this.selected());
  }

  ngOnDestroy(): void {
    this.phaser?.destroy(true);
  }
}
