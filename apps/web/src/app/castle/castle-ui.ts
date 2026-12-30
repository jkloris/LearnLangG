import { Injectable, signal } from '@angular/core';

export type CastleTab = 'home' | 'rival';

/** The side panel's tabs (on a phone, the bottom tab bar adds the map). */
export type CastlePanel = 'now' | 'kingdom' | 'german' | 'log';

/** What the castle screen shows and has selected (not part of the game). */
@Injectable({ providedIn: 'root' })
export class CastleUi {
  readonly tab = signal<CastleTab>('home');
  readonly panel = signal<CastlePanel>('now');
  /** On a phone: the map fills the screen, or a panel does. */
  readonly phoneMap = signal(true);
  readonly selTile = signal<string | undefined>(undefined);
  /** The hand tile being placed, and how it is turned. */
  readonly selHand = signal<number | undefined>(undefined);
  readonly rot = signal(0);
  /** The group about to move. */
  readonly selGroup = signal<number | undefined>(undefined);
  /** The tile opened up (its plots), the plot picked in it, and where on screen it opened from. */
  readonly interior = signal<string | undefined>(undefined);
  readonly plot = signal<string | undefined>(undefined);
  readonly openFrom = signal<{ x: number; y: number } | undefined>(undefined);
  /** The group being split. */
  readonly splitting = signal<number | undefined>(undefined);
  readonly zoom = signal(1);
  /** The first view picked its zoom (by screen size); later ones keep the player's. */
  zoomed = false;
  /** The ☰ menu on small screens. */
  readonly moreOpen = signal(false);
  /** Asks the map to centre on the keep (the counter makes repeats count). */
  readonly centre = signal(0);
  /** Help mode: hints come back and explanations show next to things. */
  readonly help = signal(false);
  /** The Handbook, opened at an entry (or at its top: ''). */
  readonly handbook = signal<string | undefined>(undefined);

  pickHand(i: number, rot: number): void {
    if (this.selHand() === i) {
      this.selHand.set(undefined);
      return;
    }
    this.selHand.set(i);
    this.rot.set(rot);
    this.selGroup.set(undefined);
    this.phoneMap.set(true);
  }

  rotate(): void {
    if (this.selHand() !== undefined) this.rot.update((r) => (r + 1) % 4);
  }

  cancel(): void {
    this.selHand.set(undefined);
    this.selGroup.set(undefined);
  }

  openTile(k: string, from?: { x: number; y: number }): void {
    this.interior.set(k);
    this.plot.set(undefined);
    this.openFrom.set(from);
  }

  /** Shows a panel: on a phone it replaces the map. */
  show(panel: CastlePanel): void {
    this.tab.set('home');
    this.panel.set(panel);
    this.phoneMap.set(false);
  }

  /** Back to the map with a tile picked (from a panel's "Show" button). */
  showTile(k: string): void {
    this.tab.set('home');
    this.phoneMap.set(true);
    this.selTile.set(k);
  }

  reset(): void {
    this.cancel();
    this.selTile.set(undefined);
    this.interior.set(undefined);
    this.plot.set(undefined);
    this.splitting.set(undefined);
  }
}
