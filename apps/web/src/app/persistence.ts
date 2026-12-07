import {
  applyAnswerQuery,
  type AnswerLog,
  type AnswerQuery,
  type AnswerRecord,
  type SaveGame,
  type SaveRepository,
} from '@sprachzoo/core';
import { Dexie, type EntityTable } from 'dexie';

interface SaveRow {
  readonly slot: string;
  readonly save: SaveGame;
}

/** IndexedDB: the answer log (the learner's history) and save slots. */
export class SprachzooDb extends Dexie {
  answers!: EntityTable<AnswerRecord, 'id'>;
  saves!: EntityTable<SaveRow, 'slot'>;

  constructor(name = 'sprachzoo') {
    super(name);
    this.version(1).stores({
      answers: 'id, timestamp',
      saves: 'slot',
    });
  }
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

  async save(slot: string, save: SaveGame): Promise<void> {
    await this.db.saves.put({ slot, save });
  }

  async delete(slot: string): Promise<void> {
    await this.db.saves.delete(slot);
  }
}
