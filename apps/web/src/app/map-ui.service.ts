import { computed, Injectable, signal } from '@angular/core';
import type { Cell, ItemId } from '@sprachzoo/core';
import type { Tool } from './world/world-scene';

/** What is selected on the map: a structure, an unfinished fence, or a parcel of land. */
export type Selection =
  | { readonly kind: 'structure'; readonly uid: string }
  | { readonly kind: 'draft'; readonly uid: string }
  | { readonly kind: 'parcel'; readonly x: number; readonly y: number };

export type PanelId = 'zoo' | 'build' | 'animals' | 'events' | 'commands' | 'academy' | 'progress';

const NEWS_KEY = 'sprachzoo.newsOpen';

/**
 * State shared by the map and the panels around it: the map tool in use,
 * what is selected, which menu panel is open, and camera requests.
 */
@Injectable({ providedIn: 'root' })
export class MapUi {
  readonly tool = signal<Tool | undefined>(undefined);
  /** Which ground or furnishing the paint / furnish tool uses. */
  readonly toolItem = signal<string | undefined>(undefined);
  readonly selected = signal<Selection | undefined>(undefined);
  readonly panel = signal<PanelId | undefined>(undefined);
  /** Fence posts of the outline being drawn (mirrors the map, for the hint bar). */
  readonly posts = signal<readonly Cell[]>([]);
  /** Ask the map to show a place (cells); the counter makes repeats count. */
  readonly focus = signal<{ readonly cell: Cell; readonly n: number } | undefined>(undefined);
  readonly newsOpen = signal(localStorage.getItem(NEWS_KEY) !== 'false');
  /** Words to practise next in the Academy (what a locked thing needs), and what for. */
  readonly practice = signal<
    { readonly words: readonly ItemId[]; readonly for: string } | undefined
  >(undefined);

  /** Opens the Academy on these words. */
  practise(words: readonly ItemId[], forWhat: string): void {
    this.stopTool();
    this.practice.set({ words, for: forWhat });
    this.panel.set('academy');
  }

  setTool(tool: Tool | undefined, item?: string): void {
    this.toolItem.set(item);
    this.posts.set(tool?.kind === 'outline' ? (tool.points ?? []) : []);
    this.tool.set(tool);
  }

  stopTool(): void {
    this.setTool(undefined);
  }

  selectStructure(uid: string | undefined): void {
    this.selected.set(uid === undefined ? undefined : { kind: 'structure', uid });
  }

  selectedUid(): string | undefined {
    const s = this.selected();
    return s?.kind === 'structure' ? s.uid : undefined;
  }

  /**
   * While a tool is in use, the panel and inspector it came from are put away
   * (kept, not closed): they come back when the tool is done or cancelled.
   */
  readonly minimized = computed(() => this.tool() !== undefined);

  togglePanel(id: PanelId): void {
    // Picking a menu entry mid-tool means the player wants the panels back.
    if (this.tool()) {
      this.stopTool();
      this.panel.set(id);
      return;
    }
    this.panel.set(this.panel() === id ? undefined : id);
  }

  showOnMap(cell: Cell): void {
    this.focus.set({ cell, n: (this.focus()?.n ?? 0) + 1 });
  }

  toggleNews(): void {
    const open = !this.newsOpen();
    this.newsOpen.set(open);
    localStorage.setItem(NEWS_KEY, String(open));
  }
}
