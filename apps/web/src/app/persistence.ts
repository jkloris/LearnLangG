import {
  applyAnswerQuery,
  type AnswerLog,
  type AnswerQuery,
  type AnswerRecord,
  type CardState,
  type CustomCard,
  type Deck,
  type SaveRepository,
} from '@sprachzoo/core';
import { Dexie, type EntityTable } from 'dexie';

interface SaveRow {
  readonly slot: string;
  /** A game's save (the zoo's or the castle's), as stored JSON. */
  readonly save: object;
}

/** A custom card's memory in one direction (`cardId|direction`). */
export interface CardMemoryRow {
  readonly key: string;
  readonly card: CardState;
}

/** A card (and direction) that reached the learning mark once (it paid its Jeton share). */
export interface LearntRow {
  readonly key: string;
}

/**
 * IndexedDB: the answer log (the learner's history), save slots, and the
 * learner's own word cards with their decks and memory (these belong to the
 * player, not the zoo: a new zoo keeps them).
 */
export class SprachzooDb extends Dexie {
  answers!: EntityTable<AnswerRecord, 'id'>;
  saves!: EntityTable<SaveRow, 'slot'>;
  decks!: EntityTable<Deck, 'id'>;
  customCards!: EntityTable<CustomCard, 'id'>;
  cardMemory!: EntityTable<CardMemoryRow, 'key'>;
  learnt!: EntityTable<LearntRow, 'key'>;

  constructor(name = 'sprachzoo') {
    super(name);
    this.version(1).stores({
      answers: 'id, timestamp',
      saves: 'slot',
    });
    this.version(2).stores({
      decks: 'id',
      customCards: 'id, deckId',
      cardMemory: 'key',
      learnt: 'key',
    });
  }
}

let shared: SprachzooDb | undefined;

/** The app's one database connection. */
export function sharedDb(): SprachzooDb {
  shared ??= new SprachzooDb();
  return shared;
}

export class DexieAnswerLog implements AnswerLog {
  constructor(private readonly db: SprachzooDb) {}

  async append(record: AnswerRecord): Promise<void> {
    await this.db.answers.add(record);
  }

  async query(query: AnswerQuery = {}): Promise<readonly AnswerRecord[]> {
    const { since, until } = query;
    const range =
      since !== undefined || until !== undefined
        ? this.db.answers
            .where('timestamp')
            .between(since ?? -Infinity, until ?? Infinity, true, false)
        : this.db.answers.orderBy('timestamp');
    return applyAnswerQuery(await range.toArray(), query);
  }

  /** Every answer, oldest first, for export. */
  all(): Promise<AnswerRecord[]> {
    return this.db.answers.orderBy('timestamp').toArray();
  }

  /** Replaces the whole history (restoring a backup), all or nothing. */
  async replaceAll(records: readonly AnswerRecord[]): Promise<void> {
    await this.db.transaction('rw', this.db.answers, async () => {
      await this.db.answers.clear();
      await this.db.answers.bulkAdd([...records]);
    });
  }
}

export class DexieSaveRepository implements SaveRepository {
  constructor(private readonly db: SprachzooDb) {}

  async load(slot: string): Promise<unknown> {
    return (await this.db.saves.get(slot))?.save;
  }

  async save(slot: string, save: object): Promise<void> {
    await this.db.saves.put({ slot, save });
  }

  async delete(slot: string): Promise<void> {
    await this.db.saves.delete(slot);
  }
}
