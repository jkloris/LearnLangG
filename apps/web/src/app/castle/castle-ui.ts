import { Injectable, signal } from '@angular/core';

export type CastleTab = 'home' | 'rival';

/** What the castle screen shows and has selected (not part of the game). */
@Injectable({ providedIn: 'root' })
export class CastleUi {
  readonly tab = signal<CastleTab>('home');
  readonly selTile = signal<string | undefined>(undefined);
  /** The hand tile being placed, and how it is turned. */
  readonly selHand = signal<number | undefined>(undefined);
  readonly rot = signal(0);
  /** The group about to move. */
  readonly selGroup = signal<number | undefined>(undefined);
  /** The tile opened up (its plots), and the plot picked in it. */
  readonly interior = signal<string | undefined>(undefined);
  readonly plot = signal<string | undefined>(undefined);
  /** The group being split. */
  readonly splitting = signal<number | undefined>(undefined);
  readonly zoom = signal(1);
  /** The first view picked its zoom (by screen size); later ones keep the player's. */
  zoomed = false;
  /** The ☰ menu on small screens. */
  readonly moreOpen = signal(false);
  /** Asks the map to centre on the keep (the counter makes repeats count). */
  readonly centre = signal(0);

  pickHand(i: number, rot: number): void {
    if (this.selHand() === i) {
      this.selHand.set(undefined);
      return;
    }
    this.selHand.set(i);
    this.rot.set(rot);
    this.selGroup.set(undefined);
  }

  rotate(): void {
    if (this.selHand() !== undefined) this.rot.update((r) => (r + 1) % 4);
  }

  cancel(): void {
    this.selHand.set(undefined);
    this.selGroup.set(undefined);
  }

  openTile(k: string): void {
    this.interior.set(k);
    this.plot.set(undefined);
  }

  reset(): void {
    this.cancel();
    this.selTile.set(undefined);
    this.interior.set(undefined);
    this.plot.set(undefined);
    this.splitting.set(undefined);
  }
}
