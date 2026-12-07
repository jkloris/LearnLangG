import { z } from 'zod';
import { AnswerRecordSchema, type AnswerRecord } from '../learner/answer-record.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import { parseSave, type SaveGame } from './save.js';

/**
 * A backup file: the saved game and the learner's whole answer history, which
 * together are everything the player has. Restoring one replaces both.
 */
export const BackupSchema = z.strictObject({
  backup: z.literal(1),
  createdAt: z.number(),
  save: z.unknown(),
  answers: z.array(AnswerRecordSchema),
});

export interface Backup {
  readonly backup: 1;
  readonly createdAt: number;
  readonly save: SaveGame;
  readonly answers: readonly AnswerRecord[];
}

export function createBackup(
  save: SaveGame,
  answers: readonly AnswerRecord[],
  now: number,
): Backup {
  return { backup: 1, createdAt: now, save, answers };
}

export type ParseBackupResult =
  { readonly ok: true; readonly backup: Backup } | { readonly ok: false; readonly error: string };

/** Validates an untrusted backup (already parsed from JSON): its save and every answer. */
export function parseBackup(raw: unknown, theme: LoadedTheme): ParseBackupResult {
  const parsed = BackupSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'not a backup file, or a damaged one' };
  const save = parseSave(parsed.data.save, theme);
  if (!save.ok) return save;
  const ids = new Set(parsed.data.answers.map((a) => a.id));
  if (ids.size !== parsed.data.answers.length) {
    return { ok: false, error: 'the backup has duplicate answers' };
  }
  return {
    ok: true,
    backup: {
      backup: 1,
      createdAt: parsed.data.createdAt,
      save: save.save,
      answers: parsed.data.answers,
    },
  };
}
