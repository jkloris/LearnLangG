import { Injectable, inject, signal } from '@angular/core';
import {
  CASTLE_GAME,
  CASTLE_SLOT,
  createBackup,
  effectiveScope,
  parseBackup,
  parseCastleSave,
  parseSave,
  restorableGames,
  restoredAnswers,
  UNTAGGED_GAME,
  type CastleState,
  type GameState,
  type ReadBackup,
  type RestoreScope,
} from '@sprachzoo/core';
import { CastleService } from './castle/castle.service';
import { AUTOSAVE, GameService } from './game.service';
import { GameSwitch } from './game-switch';
import { DexieAnswerLog, DexieSaveRepository, sharedDb } from './persistence';

const ZOO = UNTAGGED_GAME;

/** A backup file read and waiting for the player to choose what to restore. */
export interface PendingRestore {
  readonly name: string;
  readonly backup: ReadBackup;
  /** Games it can restore one by one. */
  readonly games: readonly string[];
}

/**
 * Backup and restore for both games in one file: every save and the whole
 * answer history. Restoring replaces everything, or (a little hidden) one
 * game only: its save and its answers, keeping the other game's.
 */
@Injectable({ providedIn: 'root' })
export class SaveFiles {
  private readonly zoo = inject(GameService);
  private readonly castle = inject(CastleService);
  private readonly switcher = inject(GameSwitch);
  readonly pending = signal<PendingRestore | undefined>(undefined);

  private note(text: string, tone: 'good' | 'bad' | 'info'): void {
    if (this.switcher.current() === 'castle') this.castle.note(text, tone);
    else this.zoo.note(text, tone);
  }

  private async storage(): Promise<{ log: DexieAnswerLog; saves: DexieSaveRepository }> {
    const db = sharedDb();
    await db.open();
    return { log: new DexieAnswerLog(db), saves: new DexieSaveRepository(db) };
  }

  /** Downloads both games and the answer history as one file. */
  async download(): Promise<void> {
    try {
      await Promise.all([this.zoo.save(), this.castle.save()]);
      const { log, saves } = await this.storage();
      const all: Record<string, unknown> = {};
      const zoo = this.zoo.currentSave() ?? (await saves.load(AUTOSAVE));
      if (zoo !== undefined) all[ZOO] = zoo;
      const castle = this.castle.currentSave() ?? (await saves.load(CASTLE_SLOT));
      if (castle !== undefined) all[CASTLE_GAME] = castle;
      const data = createBackup(all, await log.all(), Date.now());
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sprachzoo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      this.note(`Backup downloaded (${data.answers.length} answers)`, 'good');
    } catch (e) {
      this.note(`Backup failed: ${String(e)}`, 'bad');
    }
  }

  /** Reads a chosen file; the restore dialog then asks what to restore. */
  async pick(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      this.note(`Could not restore: ${file.name} is not a backup file`, 'bad');
      return;
    }
    const parsed = parseBackup(raw);
    if (!parsed.ok) {
      this.note(`Could not restore the backup: ${parsed.error}`, 'bad');
      return;
    }
    this.pending.set({
      name: file.name,
      backup: parsed.backup,
      games: restorableGames(parsed.backup),
    });
  }

  /**
   * Restores the pending backup. Checks every save it replaces first: a bad
   * file changes nothing. Games it holds no save for start anew (when all is
   * restored).
   */
  async restore(scope: RestoreScope): Promise<boolean> {
    const p = this.pending();
    this.pending.set(undefined);
    if (!p) return false;
    const backup = p.backup;
    const eff = effectiveScope(backup, scope);
    const games = eff.kind === 'all' ? [ZOO, CASTLE_GAME] : [eff.game];
    let zooState: GameState | undefined;
    let castleState: CastleState | undefined;
    for (const g of games) {
      const raw = backup.saves[g];
      if (raw === undefined) continue;
      if (g === ZOO) {
        const r = parseSave(raw, this.zoo.theme);
        if (!r.ok) return this.fail(r.error);
        zooState = r.save.state;
      } else if (g === CASTLE_GAME) {
        const r = parseCastleSave(raw, this.castle.theme, this.castle.content);
        if (!r.ok) return this.fail(r.error);
        castleState = r.save.state;
      }
    }
    try {
      const { log, saves } = await this.storage();
      const answers = restoredAnswers(await log.all(), backup, eff);
      await log.replaceAll(answers);
      for (const g of games) {
        const slot = g === ZOO ? AUTOSAVE : CASTLE_SLOT;
        const raw = backup.saves[g];
        if (raw !== undefined && typeof raw === 'object' && raw !== null)
          await saves.save(slot, raw);
        else await saves.delete(slot);
      }
      await this.zoo.afterRestore(games.includes(ZOO), zooState);
      await this.castle.afterRestore(games.includes(CASTLE_GAME), castleState);
      const when = new Date(backup.createdAt).toLocaleString();
      const what = eff.kind === 'all' ? 'everything' : eff.game === ZOO ? 'the zoo' : 'the castle';
      this.note(
        `Backup from ${when} restored (${what}, ${answers.length} answers in your history)`,
        'good',
      );
      return true;
    } catch (e) {
      return this.fail(String(e));
    }
  }

  private fail(error: string): false {
    this.note(`Could not restore the backup: ${error}`, 'bad');
    return false;
  }
}
