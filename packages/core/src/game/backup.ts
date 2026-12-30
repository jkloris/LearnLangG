import { z } from 'zod';
import { AnswerRecordSchema, type AnswerRecord } from '../learner/answer-record.js';
import { gameOf, UNTAGGED_GAME } from '../learner/evidence.js';

/**
 * A backup file: every game's save and the learner's whole answer history,
 * which together are everything the player has.
 *
 * Format 2 holds a save per game (`saves.zoo`, `saves.castle`) and the tagged
 * log. Format 1 (before the castle) held one zoo save; it is still read, as a
 * file with only a zoo save, and its untagged answers are the zoo's.
 */
const BackupV1Schema = z.strictObject({
  backup: z.literal(1),
  createdAt: z.number(),
  save: z.unknown(),
  answers: z.array(AnswerRecordSchema),
});

const BackupV2Schema = z.strictObject({
  backup: z.literal(2),
  createdAt: z.number(),
  saves: z.record(z.string().min(1), z.unknown()),
  answers: z.array(AnswerRecordSchema),
});

export interface Backup {
  readonly backup: 2;
  readonly createdAt: number;
  /** Each game's save by game id; the games check their own (`parseSave`, …). */
  readonly saves: Readonly<Record<string, unknown>>;
  readonly answers: readonly AnswerRecord[];
}

/** A read backup and the format it was written in (1 = zoo only). */
export interface ReadBackup extends Backup {
  readonly format: 1 | 2;
}

export function createBackup(
  saves: Readonly<Record<string, unknown>>,
  answers: readonly AnswerRecord[],
  now: number,
): Backup {
  return { backup: 2, createdAt: now, saves, answers };
}

export type ParseBackupResult =
  | { readonly ok: true; readonly backup: ReadBackup }
  | { readonly ok: false; readonly error: string };

/**
 * Validates an untrusted backup (already parsed from JSON): its shape and
 * every answer. The saves inside are checked by their games.
 */
export function parseBackup(raw: unknown): ParseBackupResult {
  const v2 = BackupV2Schema.safeParse(raw);
  const v1 = v2.success ? undefined : BackupV1Schema.safeParse(raw);
  let backup: ReadBackup;
  if (v2.success) {
    backup = { ...v2.data, format: 2 };
  } else if (v1?.success) {
    backup = {
      backup: 2,
      format: 1,
      createdAt: v1.data.createdAt,
      saves: { [UNTAGGED_GAME]: v1.data.save },
      answers: v1.data.answers,
    };
  } else {
    return { ok: false, error: 'not a backup file, or a damaged one' };
  }
  const ids = new Set(backup.answers.map((a) => a.id));
  if (ids.size !== backup.answers.length) {
    return { ok: false, error: 'the backup has duplicate answers' };
  }
  return { ok: true, backup };
}

/** What a restore replaces: everything, or one game's save and answers. */
export type RestoreScope =
  { readonly kind: 'all' } | { readonly kind: 'game'; readonly game: string };

/**
 * The games a backup can restore one by one: those with a save in it. A
 * format-1 file only ever restores the zoo, and keeps every other game.
 */
export function restorableGames(backup: ReadBackup): string[] {
  return Object.keys(backup.saves);
}

/**
 * The answer log after a restore. `all`: the backup's log. One game: the
 * current answers of the other games, plus the backup's answers of that
 * game, oldest first. Mastery is then replayed from this log.
 */
export function restoredAnswers(
  current: readonly AnswerRecord[],
  backup: ReadBackup,
  scope: RestoreScope,
): AnswerRecord[] {
  if (scope.kind === 'all') return [...backup.answers];
  const kept = current.filter((r) => gameOf(r) !== scope.game);
  const taken = backup.answers.filter((r) => gameOf(r) === scope.game);
  const ids = new Set(kept.map((r) => r.id));
  return [...kept, ...taken.filter((r) => !ids.has(r.id))].sort(
    (a, b) => a.timestamp - b.timestamp,
  );
}

/**
 * The scope a restore must use: a format-1 file is the zoo alone (restoring
 * it "all" would wipe the castle, which it knows nothing of).
 */
export function effectiveScope(backup: ReadBackup, scope: RestoreScope): RestoreScope {
  return backup.format === 1 ? { kind: 'game', game: UNTAGGED_GAME } : scope;
}
