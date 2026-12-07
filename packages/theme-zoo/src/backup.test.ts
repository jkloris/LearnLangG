import {
  createBackup,
  createInitialState,
  createSave,
  itemId,
  parseBackup,
  TRANSLATE_WORD,
  type AnswerRecord,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();

const answer = (id: string): AnswerRecord => ({
  id,
  timestamp: 1000,
  exerciseTypeId: TRANSLATE_WORD,
  itemIds: [itemId('loewe')],
  context: 'academy',
  responseTimeMs: 1200,
  hintsUsed: 0,
  result: { verdict: 'correct', score: 1, severity: 'none' },
  errors: [],
  assessedConcepts: [],
});

describe('backups', () => {
  const save = createSave(createInitialState(theme, 7), theme, 500);

  it('round-trips the save and the answers through JSON', () => {
    const file = JSON.stringify(createBackup(save, [answer('a1'), answer('a2')], 900));
    const parsed = parseBackup(JSON.parse(file), theme);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.createdAt).toBe(900);
    expect(parsed.backup.save.state.rngState).toBe(save.state.rngState);
    expect(parsed.backup.answers.map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('rejects files that are not backups, broken answers and foreign saves', () => {
    expect(parseBackup({ hello: 1 }, theme).ok).toBe(false);
    expect(parseBackup(save, theme).ok).toBe(false);
    const broken = { ...createBackup(save, [], 1), answers: [{ id: 'x' }] };
    expect(parseBackup(broken, theme).ok).toBe(false);
    const twice = createBackup(save, [answer('a1'), answer('a1')], 1);
    expect(parseBackup(twice, theme).ok).toBe(false);
    const foreign = createBackup({ ...save, themeId: 'other' }, [], 1);
    expect(parseBackup(foreign, theme)).toMatchObject({ ok: false });
  });
});
