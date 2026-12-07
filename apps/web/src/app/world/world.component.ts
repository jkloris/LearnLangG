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
import { TILE, WorldScene, type Tool } from './world-scene';

/** Hosts the Phaser canvas and keeps the scene in step with the game state. */
@Component({
  selector: 'app-world',
  template: `<div #host class="world"></div>`,
})
export class WorldComponent implements AfterViewInit, OnDestroy {
  private readonly game = inject(GameService);
  private readonly zone = inject(NgZone);
  readonly tool = input<Tool | undefined>(undefined);
  readonly selected = input<string | undefined>(undefined);
  readonly select = output<string | null>();
  readonly place = output<{ x: number; y: number; w?: number; h?: number }>();
  readonly cells = output<readonly Cell[]>();
  readonly cell = output<Cell>();
  readonly moveItem = output<{ from: Cell; to: Cell }>();
  readonly cancel = output();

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
  }

  ngAfterViewInit(): void {
    const { mapWidth, mapHeight } = this.game.core.balance;
    this.scene = new WorldScene(this.game.theme, mapWidth, mapHeight, {
      select: (uid) => {
        this.zone.run(() => {
          this.select.emit(uid);
        });
      },
      place: (x, y, w, h) => {
        this.zone.run(() => {
          this.place.emit({ x, y, ...(w !== undefined && h !== undefined ? { w, h } : {}) });
        });
      },
      cells: (cells) => {
        this.zone.run(() => {
          this.cells.emit(cells);
        });
      },
      cell: (x, y) => {
        this.zone.run(() => {
          this.cell.emit({ x, y });
        });
      },
      cancel: () => {
        this.zone.run(() => {
          this.cancel.emit();
        });
      },
      moveItem: (from, to) => {
        this.zone.run(() => {
          this.moveItem.emit({ from, to });
        });
      },
    });
    // Phaser's game loop runs outside Angular: nothing in it needs change detection.
    this.zone.runOutsideAngular(() => {
      this.phaser = new Phaser.Game({
        type: Phaser.AUTO,
        parent: this.host().nativeElement,
        width: mapWidth * TILE,
        height: mapHeight * TILE,
        backgroundColor: '#9cc97a',
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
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
