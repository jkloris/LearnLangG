import type { ItemId } from './ids.js';
import type { LearningItem, WordItem } from './items.js';

/** Immutable lookup over a set of learning items (usually the loaded theme pack's). */
export class ItemIndex {
  private readonly byId: ReadonlyMap<ItemId, LearningItem>;
  private readonly wordList: readonly WordItem[];

  constructor(private readonly items: readonly LearningItem[]) {
    const map = new Map<ItemId, LearningItem>();
    for (const item of items) {
      if (map.has(item.id)) throw new Error(`duplicate learning item id "${item.id}"`);
      map.set(item.id, item);
    }
    this.byId = map;
    this.wordList = items.filter((i): i is WordItem => i.kind === 'word');
  }

  get size(): number {
    return this.items.length;
  }

  all(): readonly LearningItem[] {
    return this.items;
  }

  words(): readonly WordItem[] {
    return this.wordList;
  }

  has(id: ItemId): boolean {
    return this.byId.has(id);
  }

  get(id: ItemId): LearningItem | undefined {
    return this.byId.get(id);
  }

  require(id: ItemId): LearningItem {
    const item = this.byId.get(id);
    if (!item) throw new Error(`unknown learning item "${id}"`);
    return item;
  }

  requireWord(id: ItemId): WordItem {
    const item = this.require(id);
    if (item.kind !== 'word')
      throw new Error(`learning item "${id}" is a ${item.kind}, not a word`);
    return item;
  }
}
