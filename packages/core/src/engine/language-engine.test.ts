import { describe, expect, it } from 'vitest';
import { createArticlePicker, ARTICLE_PICKER } from '../exercises/article-picker.js';
import { createTranslateWord, TRANSLATE_WORD } from '../exercises/translate-word.js';
import { ExerciseRegistry } from '../language/exercise.js';
import { itemId } from '../language/ids.js';
import { InMemoryAnswerLog } from '../learner/answer-log.js';
import { LearnerModel } from '../learner/learner-model.js';
import { createFsrsScheduler } from '../learner/scheduler.js';
import { ManualClock } from '../shared/clock.js';
import { sequentialIds } from '../shared/ids.js';
import { createRng } from '../shared/rng.js';
import { record, T0 } from '../testing/records.js';
import { toyEnv } from '../testing/toy-language.js';
import { LanguageEngine } from './language-engine.js';

function setup() {
  const env = toyEnv();
  const log = new InMemoryAnswerLog();
  const model = new LearnerModel({ items: env.items, scheduler: createFsrsScheduler() });
  const clock = new ManualClock(T0);
  const engine = new LanguageEngine({
    env,
    registry: new ExerciseRegistry()
      .register(createTranslateWord())
      .register(createArticlePicker()),
    log,
    model,
    clock,
    rng: createRng(1),
    exerciseIds: sequentialIds('ex'),
    recordIds: sequentialIds('rec'),
  });
  return { engine, log, model, clock };
}

describe('LanguageEngine', () => {
  it('creates, grades, logs and learns in one flow', async () => {
    const { engine, log, model, clock } = setup();
    const ex = engine.createExercise(TRANSLATE_WORD, itemId('kato'), 0.5);
    clock.advance(5000);
    const { grade, record: rec } = await engine.submit({
      exercise: ex,
      response: 'ko Kato',
      context: 'minigame',
      responseTimeMs: 5000,
      hintsUsed: 1,
    });

    expect(grade.verdict).toBe('partial');
    expect(rec).toMatchObject({
      id: 'rec-1',
      timestamp: T0 + 5000,
      exerciseTypeId: TRANSLATE_WORD,
      itemIds: ['kato'],
      context: 'minigame',
      hintsUsed: 1,
      result: { verdict: 'partial', severity: 'minor' },
    });
    expect(await log.query()).toEqual([rec]);
    expect(model.progress(itemId('kato'))).toMatchObject({
      reviews: 1,
      errorCount: 1,
      lastRating: 'hard',
    });
  });

  it('refuses unsupported item/type combinations', () => {
    const { engine } = setup();
    expect(() => engine.createExercise(ARTICLE_PICKER, itemId('rapida'), 0)).toThrow(
      /does not support/,
    );
  });
});

describe('InMemoryAnswerLog', () => {
  it('keeps records ordered and filters queries', async () => {
    const log = new InMemoryAnswerLog();
    await log.append(record({ id: 'b', at: T0 + 2, items: ['hundo'], context: 'event' }));
    await log.append(record({ id: 'a', at: T0 + 1, items: ['kato'] }));
    await log.append(record({ id: 'c', at: T0 + 3, items: ['kato', 'hundo'] }));

    const ids = async (q?: Parameters<InMemoryAnswerLog['query']>[0]) =>
      (await log.query(q)).map((r) => r.id);
    expect(await ids()).toEqual(['a', 'b', 'c']);
    expect(await ids({ itemId: itemId('kato') })).toEqual(['a', 'c']);
    expect(await ids({ context: 'event' })).toEqual(['b']);
    expect(await ids({ since: T0 + 2 })).toEqual(['b', 'c']);
    expect(await ids({ until: T0 + 2 })).toEqual(['a']);
    expect(await ids({ limit: 2 })).toEqual(['b', 'c']);
  });

  it('rejects duplicate ids', async () => {
    const log = new InMemoryAnswerLog();
    await log.append(record({ id: 'a', at: T0, items: ['kato'] }));
    await expect(log.append(record({ id: 'a', at: T0, items: ['kato'] }))).rejects.toThrow(
      /duplicate/,
    );
  });
});
