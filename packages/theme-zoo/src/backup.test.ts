import {
  createBackup,
  createInitialState,
  createSave,
  effectiveScope,
  itemId,
  parseBackup,
  parseSave,
  restoredAnswers,
  TRANSLATE_WORD,
  type AnswerRecord,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();

const answer = (id: string, game?: string, timestamp = 1000): AnswerRecord => ({
  id,
  timestamp,
  exerciseTypeId: TRANSLATE_WORD,
  itemIds: [itemId('loewe')],
  context: 'academy',
  responseTimeMs: 1200,
  hintsUsed: 0,
  result: { verdict: 'correct', score: 1, severity: 'none' },
  errors: [],
  assessedConcepts: [],
  ...(game !== undefined ? { game } : {}),
});

describe('backups', () => {
  const save = createSave(createInitialState(theme, 7), theme, 500);
  const castleSave = { format: 1, themeId: 'castle', state: { turn: 3 } };

  it('round-trips both saves and the answers through JSON', () => {
    const file = JSON.stringify(
      createBackup({ zoo: save, castle: castleSave }, [answer('a1'), answer('a2', 'castle')], 900),
    );
    const parsed = parseBackup(JSON.parse(file));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.format).toBe(2);
    expect(parsed.backup.createdAt).toBe(900);
    const zoo = parseSave(parsed.backup.saves.zoo, theme);
    expect(zoo.ok && zoo.save.state.rngState).toBe(save.state.rngState);
    expect(parsed.backup.saves.castle).toEqual(castleSave);
    expect(parsed.backup.answers.map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('still reads a format-1 file (zoo only), and restores it as the zoo alone', () => {
    const old = { backup: 1, createdAt: 5, save, answers: [answer('old')] };
    const parsed = parseBackup(JSON.parse(JSON.stringify(old)));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.backup.format).toBe(1);
    expect(Object.keys(parsed.backup.saves)).toEqual(['zoo']);
    expect(effectiveScope(parsed.backup, { kind: 'all' })).toEqual({ kind: 'game', game: 'zoo' });
  });

  it('restores one game: its answers from the file, the other game kept', () => {
    const current = [answer('z-now', 'zoo', 10), answer('c-now', 'castle', 20)];
    const file = parseBackup(
      createBackup({ zoo: save }, [answer('z-old', undefined, 5), answer('c-old', 'castle', 6)], 1),
    );
    if (!file.ok) throw new Error(file.error);
    const zooOnly = restoredAnswers(current, file.backup, { kind: 'game', game: 'zoo' });
    expect(zooOnly.map((a) => a.id)).toEqual(['z-old', 'c-now']);
    const castleOnly = restoredAnswers(current, file.backup, { kind: 'game', game: 'castle' });
    expect(castleOnly.map((a) => a.id)).toEqual(['c-old', 'z-now']);
    expect(restoredAnswers(current, file.backup, { kind: 'all' }).map((a) => a.id)).toEqual([
      'z-old',
      'c-old',
    ]);
  });

  it('rejects files that are not backups, broken answers and duplicates', () => {
    expect(parseBackup({ hello: 1 }).ok).toBe(false);
    expect(parseBackup(save).ok).toBe(false);
    const broken = { ...createBackup({ zoo: save }, [], 1), answers: [{ id: 'x' }] };
    expect(parseBackup(broken).ok).toBe(false);
    const twice = createBackup({ zoo: save }, [answer('a1'), answer('a1')], 1);
    expect(parseBackup(twice).ok).toBe(false);
  });
});
