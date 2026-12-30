import {
  Game,
  GameEvidence,
  InMemoryAnswerLog,
  ManualClock,
  MS_PER_DAY,
  TRANSLATE_WORD,
  GAP_FILL,
  itemId,
  type AnswerRecord,
  type ConceptId,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();
const START = Date.UTC(2026, 0, 1);
const CASE = 'grammar.case' as ConceptId;

let n = 0;
const word = (id: string, day: number, game?: string): AnswerRecord => ({
  id: `w${++n}`,
  timestamp: START + day * MS_PER_DAY,
  exerciseTypeId: TRANSLATE_WORD,
  itemIds: [itemId(id)],
  context: 'academy',
  responseTimeMs: 1000,
  hintsUsed: 0,
  result: { verdict: 'correct', score: 1, severity: 'none' },
  errors: [],
  assessedConcepts: [],
  ...(game !== undefined ? { game } : {}),
});
const grammar = (day: number, game?: string, items: string[] = []): AnswerRecord => ({
  ...word('loewe', day, game),
  exerciseTypeId: GAP_FILL,
  itemIds: items.map(itemId),
  assessedConcepts: [CASE],
});

async function gameWith(records: AnswerRecord[]): Promise<Game> {
  const log = new InMemoryAnswerLog();
  for (const r of records) await log.append(r);
  return Game.create({ theme, clock: new ManualClock(START + 30 * MS_PER_DAY), log });
}

describe('knowledge is shared, unlocks count only the zoo', () => {
  const studied = (game?: string) =>
    Array.from({ length: 8 }, (_, d) => word('loewe', d * 3, game));

  it('a word learnt in the castle is known in the zoo, but needs proof for zoo unlocks', async () => {
    const zoo = await gameWith(studied('castle'));
    const loewe = itemId('loewe');
    expect(zoo.itemMastery(loewe)).toBeGreaterThan(0.3);
    expect(zoo.tutor.provenWordMastery([loewe])).toBe(0);
    expect(zoo.unproven([loewe])).toEqual([loewe]);
  });

  it('untagged answers (from before the castle) are the zoo’s own: nothing changes', async () => {
    const zoo = await gameWith(studied());
    const loewe = itemId('loewe');
    expect(zoo.tutor.provenWordMastery([loewe])).toBeCloseTo(zoo.itemMastery(loewe));
    expect(zoo.unproven([loewe])).toEqual([]);
  });

  it('one answer in the zoo proves a word known from the castle', async () => {
    const zoo = await gameWith([...studied('castle'), word('loewe', 29, 'zoo')]);
    const loewe = itemId('loewe');
    expect(zoo.tutor.provenWordMastery([loewe])).toBeCloseTo(zoo.itemMastery(loewe));
  });

  it('grammar from the castle counts as skill; zoo unlocks need three zoo answers', async () => {
    const castleOnly = Array.from({ length: 8 }, (_, d) => grammar(d, 'castle'));
    const zoo = await gameWith(castleOnly);
    expect(zoo.grammarSkill(CASE)).toBeGreaterThan(0.9);
    expect(zoo.tutor.provenGrammarSkill(CASE)).toBe(0);
    const proven = await gameWith([...castleOnly, grammar(9), grammar(10), grammar(11)]);
    expect(proven.tutor.provenGrammarSkill(CASE)).toBeGreaterThan(0.9);
  });

  it('answers about castle-only words still count for shared grammar', async () => {
    const zoo = await gameWith(
      Array.from({ length: 6 }, (_, d) => grammar(d, 'castle', ['zugbruecke-unknown'])),
    );
    // Before, answers about words the pack lacks were dropped entirely.
    expect(zoo.grammarSkill(CASE)).toBeGreaterThan(0.5);
  });

  it('tags new answers with the game they were given in', async () => {
    const log = new InMemoryAnswerLog();
    const zoo = await Game.create({ theme, clock: new ManualClock(START), log });
    const plan = zoo.planMinigame(itemId('loewe'));
    if (!plan) throw new Error('no plan');
    await zoo.answer(plan.exercise, 'der Löwe', 'academy', 1000);
    const [record] = await log.query();
    expect(record?.game).toBe('zoo');
  });

  it('evidence: concepts never answered anywhere else need no proof', () => {
    const e = GameEvidence.replay('zoo', [grammar(1)]);
    expect(e.shownConcept(CASE)).toBe(true);
    expect(GameEvidence.replay('castle', [grammar(1)]).shownConcept(CASE)).toBe(false);
  });
});
