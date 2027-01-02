import { describe, expect, it } from 'vitest';
import { MS_PER_DAY } from '../shared/clock.js';
import { itemId } from '../language/ids.js';
import { ItemIndex } from '../language/item-index.js';
import { error, record, T0 } from '../testing/records.js';
import { TOY_CONCEPTS as C, TOY_ITEMS } from '../testing/toy-language.js';
import { AnswerRecordSchema } from './answer-record.js';
import { LearnerModel, LearnerSnapshotSchema, type LearnerModelDeps } from './learner-model.js';
import { rateItem } from './rating.js';
import { CardStateSchema, createFsrsScheduler } from './scheduler.js';

const deps = (): LearnerModelDeps => ({
  items: new ItemIndex(TOY_ITEMS),
  scheduler: createFsrsScheduler(),
});
const DAY = MS_PER_DAY;
const kato = itemId('kato');

describe('rateItem', () => {
  it('maps errors, hints and speed to ratings', () => {
    const base = { id: 'r', at: T0, items: ['kato', 'hundo'] };
    expect(
      rateItem(record({ ...base, errors: [error('UNKNOWN_WORD', 'major', ['kato'])] }), kato),
    ).toBe('again');
    expect(
      rateItem(record({ ...base, errors: [error('WRONG_ARTICLE', 'minor', ['kato'])] }), kato),
    ).toBe('hard');
    expect(rateItem(record({ ...base, hintsUsed: 1 }), kato)).toBe('hard');
    expect(rateItem(record({ ...base, responseTimeMs: 2000 }), kato)).toBe('easy');
    expect(rateItem(record({ ...base, responseTimeMs: 9000 }), kato)).toBe('good');
  });

  it('never rates exercise types without an easy threshold as easy', () => {
    expect(
      rateItem(
        record({ id: 'r', at: T0, items: ['kato'], type: 'article-picker', responseTimeMs: 500 }),
        kato,
      ),
    ).toBe('good');
  });

  it('only counts errors attributed to the item', () => {
    const r = record({
      id: 'r',
      at: T0,
      items: ['kato', 'hundo'],
      errors: [error('UNKNOWN_WORD', 'major', ['hundo'])],
    });
    expect(rateItem(r, kato)).toBe('good');
    expect(rateItem(r, itemId('hundo'))).toBe('again');
  });

  it('applies item-less errors to every item', () => {
    const r = record({
      id: 'r',
      at: T0,
      items: ['kato', 'hundo'],
      errors: [error('WORD_ORDER', 'major', [])],
    });
    expect(rateItem(r, kato)).toBe('again');
  });
});

describe('FSRS scheduler adapter', () => {
  const scheduler = createFsrsScheduler();

  it('creates new cards with zero retrievability', () => {
    const card = scheduler.newCard(T0);
    expect(card.state).toBe('new');
    expect(scheduler.retrievability(card, T0)).toBe(0);
  });

  it('schedules a reviewed card into the future and serialises cleanly', () => {
    const card = scheduler.review(scheduler.newCard(T0), 'good', T0);
    expect(card.state).not.toBe('new');
    expect(card.due).toBeGreaterThan(T0);
    expect(card.lastReview).toBe(T0);
    expect(CardStateSchema.parse(JSON.parse(JSON.stringify(card)))).toEqual(card);
  });

  it('lapses on again after graduating', () => {
    let card = scheduler.newCard(T0);
    let t = T0;
    for (let i = 0; i < 4; i++) {
      card = scheduler.review(card, 'good', t);
      t = card.due;
    }
    expect(card.state).toBe('review');
    const lapsed = scheduler.review(card, 'again', t);
    expect(lapsed.lapses).toBe(card.lapses + 1);
  });

  it('is deterministic (fuzz off by default)', () => {
    const a = scheduler.review(scheduler.newCard(T0), 'easy', T0);
    const b = createFsrsScheduler().review(createFsrsScheduler().newCard(T0), 'easy', T0);
    expect(a).toEqual(b);
  });
});

describe('declared known ("mark as mastered")', () => {
  it('makes a weak word mastered, survives replay, and fades only slowly', () => {
    const wrong = record({
      id: 'r1',
      at: T0,
      items: ['kato'],
      errors: [error('UNKNOWN_WORD', 'major', ['kato'])],
    });
    const declared = { ...record({ id: 'r2', at: T0 + 1000, items: ['kato'] }), declared: true };
    expect(AnswerRecordSchema.safeParse(declared).success).toBe(true);
    const model = LearnerModel.replay([wrong, declared], deps());
    expect(model.mastery(kato, T0 + 2000)).toBeGreaterThan(0.95);
    expect(model.mastery(kato, T0 + 14 * DAY)).toBeGreaterThan(0.8);
    expect(model.progress(kato)?.errorCount).toBe(0);
    // a later wrong answer brings it down a little, and it fades from there
    model.apply(
      record({
        id: 'r3',
        at: T0 + DAY,
        items: ['kato'],
        errors: [error('UNKNOWN_WORD', 'major', ['kato'])],
      }),
    );
    expect(model.mastery(kato, T0 + DAY + 1000)).toBeCloseTo(0.85, 1);
    expect(model.mastery(kato, T0 + 30 * DAY)).toBeLessThan(0.2);
  });
});

describe('LearnerModel', () => {
  it('tracks per-item progress and error codes', () => {
    const model = new LearnerModel(deps());
    model.apply(
      record({
        id: 'a',
        at: T0,
        items: ['kato'],
        errors: [error('WRONG_ARTICLE', 'minor', ['kato'], [C.gender])],
      }),
    );
    model.apply(record({ id: 'b', at: T0 + 60_000, items: ['kato'] }));
    const p = model.progress(kato);
    expect(p).toMatchObject({
      reviews: 2,
      errorCount: 1,
      errorsByCode: { WRONG_ARTICLE: 1 },
      lastRating: 'good',
    });
    expect(model.isSeen(kato)).toBe(true);
    expect(model.isSeen(itemId('hundo'))).toBe(false);
    expect(model.appliedRecords).toBe(2);
  });

  it('mastery is 0 for unseen items and grows with spaced successful reviews', () => {
    const model = new LearnerModel(deps());
    expect(model.mastery(kato, T0)).toBe(0);

    model.apply(record({ id: 'r0', at: T0, items: ['kato'] }));
    const afterOne = model.mastery(kato, T0 + 1000);
    expect(afterOne).toBeGreaterThan(0);
    expect(afterOne).toBeLessThan(0.2);

    let t = T0;
    for (let i = 1; i <= 6; i++) {
      t = model.progress(kato)?.card.due ?? t;
      model.apply(record({ id: `r${i}`, at: t, items: ['kato'] }));
    }
    expect(model.mastery(kato, t + DAY)).toBeGreaterThan(0.6);
    expect(model.masteryOf([kato, itemId('hundo')], t + DAY)).toBeCloseTo(
      model.mastery(kato, t + DAY) / 2,
    );
    expect(model.masteryOf([], t)).toBe(0);
  });

  it('mastery rises with right answers on the same day, up to a cap, and the credit fades', () => {
    const model = new LearnerModel(deps());
    const seen: number[] = [];
    for (let i = 0; i < 8; i++) {
      const at = T0 + i * 60_000;
      model.apply(record({ id: `s${i}`, at, items: ['kato'] }));
      seen.push(model.mastery(kato, at + 1000));
    }
    expect(seen[2]).toBeGreaterThan(seen[1] ?? 1);
    expect(seen[1]).toBeGreaterThan(seen[0] ?? 1);
    expect(seen[2]).toBeGreaterThan(0.3);
    // Capped: more answers the same day stop adding.
    expect(seen[7]).toBeCloseTo(seen[6] ?? 0, 2);
    expect(seen[7]).toBeLessThan(0.5);
    // A day later half the credit is gone; a wrong answer clears it.
    const end = T0 + 8 * 60_000;
    expect(model.mastery(kato, end + DAY)).toBeLessThan(seen[7] ?? 0);
    model.apply(
      record({
        id: 'wrong',
        at: end,
        items: ['kato'],
        errors: [error('WRONG_ARTICLE', 'major', ['kato'], [C.gender])],
      }),
    );
    expect(model.mastery(kato, end + 1000)).toBeCloseTo((seen[7] ?? 0) - 0.15, 2);
  });

  const wrongAt = (id: string, at: number) =>
    record({ id, at, items: ['kato'], errors: [error('UNKNOWN_WORD', 'major', ['kato'])] });

  it('a mistake costs 15 points once a day; right answers keep the rest, neglect loses it', () => {
    const model = new LearnerModel(deps());
    let t = T0;
    for (let i = 0; i < 6; i++) {
      model.apply(record({ id: `g${i}`, at: t, items: ['kato'] }));
      t = model.progress(kato)?.card.due ?? t;
    }
    const before = model.mastery(kato, t);
    model.apply(wrongAt('w1', t));
    const after = model.mastery(kato, t);
    expect(after).toBeCloseTo(before - 0.15, 5);
    // More mistakes the same day cost nothing further.
    model.apply(wrongAt('w2', t + 1000));
    expect(model.mastery(kato, t + 1000)).toBeCloseTo(after, 3);
    // The card itself lapsed: the word comes back soon.
    expect(model.progress(kato)?.card.due).toBeLessThan(t + DAY);
    // Left alone it sinks; practised, it never falls below where it was.
    expect(model.mastery(kato, t + 21 * DAY)).toBeLessThan(after / 2);
    for (let d = 1; d <= 10; d++) {
      model.apply(record({ id: `p${d}`, at: t + d * DAY, items: ['kato'] }));
      expect(model.mastery(kato, t + d * DAY)).toBeGreaterThanOrEqual(after);
    }
  });

  it('says whether practice helps now, and estimates the days to a mark', () => {
    const model = new LearnerModel(deps());
    expect(model.outlook(kato, T0).kind).toBe('grows');
    const estimate = model.daysToReach([kato], 0.6, T0);
    expect(estimate).toBeGreaterThan(0);
    model.apply(record({ id: 'a', at: T0, items: ['kato'] }));
    const today = model.outlook(kato, T0 + 1000);
    expect(today.kind).toBe('little');
    expect(today.growsAt).toBe((Math.floor(T0 / DAY) + 1) * DAY);
    for (let i = 0; i < 5; i++)
      model.apply(record({ id: `b${i}`, at: T0 + 2000 + i, items: ['kato'] }));
    expect(model.outlook(kato, T0 + 3000).kind).toBe('later');
    expect(model.outlook(kato, today.growsAt).kind).toBe('grows');
    // The estimate holds: answered once a day, the word gets there on that day.
    const daily = new LearnerModel(deps());
    for (let d = 0; d < (estimate ?? 0); d++) {
      daily.apply(record({ id: `d${d}`, at: T0 + d * DAY, items: ['kato'] }));
      expect(daily.mastery(kato, T0 + d * DAY)).toBeLessThan(0.6);
    }
    const last = T0 + (estimate ?? 0) * DAY;
    daily.apply(record({ id: 'last', at: last, items: ['kato'] }));
    expect(daily.mastery(kato, last)).toBeGreaterThanOrEqual(0.6);
    expect(daily.daysToReach([kato], 0.6, last)).toBe(0);
  });

  it('rejects out-of-order records', () => {
    const model = new LearnerModel(deps());
    model.apply(record({ id: 'a', at: T0 + DAY, items: ['kato'] }));
    expect(() => {
      model.apply(record({ id: 'b', at: T0, items: ['kato'] }));
    }).toThrow(/replay in order/);
  });

  it('skips items that no longer exist in the content', () => {
    const model = new LearnerModel(deps());
    model.apply(record({ id: 'a', at: T0, items: ['kato', 'removed-item'] }));
    expect(model.seenItemIds()).toEqual(['kato']);
  });

  it('collects weakness observations per topic, concept and combination', () => {
    const model = new LearnerModel(deps());
    model.apply(
      record({
        id: 'a',
        at: T0,
        items: ['kastelo'],
        assessed: [C.gender, C.spelling],
        errors: [error('WRONG_ARTICLE', 'minor', ['kastelo'], [C.gender])],
      }),
    );
    const day = Math.floor(T0 / DAY);
    const buckets = model.weaknessBuckets();
    expect(buckets.get('topic:building')?.get(day)).toEqual([1, 1]);
    expect(buckets.get('concept:xx.gender')?.get(day)).toEqual([1, 1]);
    expect(buckets.get('concept:xx.spelling')?.get(day)).toEqual([1, 0]);
    expect(buckets.get('concept:xx.gender|topic:building')?.get(day)).toEqual([1, 1]);
  });

  const history = [
    record({ id: 'h1', at: T0, items: ['kato'], assessed: [C.gender] }),
    record({
      id: 'h2',
      at: T0 + 1000,
      items: ['hundo'],
      errors: [error('MISSING_ARTICLE', 'minor', ['hundo'], [C.gender])],
    }),
    record({ id: 'h3', at: T0 + DAY, items: ['kato', 'hundo'], hintsUsed: 1 }),
    record({
      id: 'h4',
      at: T0 + 3 * DAY,
      items: ['mela'],
      errors: [error('UNKNOWN_WORD', 'major', ['mela'], [C.vocabulary])],
    }),
  ];

  it('replay produces the same state as incremental application, in any input order', () => {
    const incremental = new LearnerModel(deps());
    for (const r of history) incremental.apply(r);
    const replayed = LearnerModel.replay([...history].reverse(), deps());
    expect(replayed.snapshot()).toEqual(incremental.snapshot());
  });

  it('snapshots round-trip through JSON and the schema', () => {
    const model = LearnerModel.replay(history, deps());
    const json = JSON.parse(JSON.stringify(model.snapshot())) as unknown;
    const restored = new LearnerModel(deps(), LearnerSnapshotSchema.parse(json));
    expect(restored.snapshot()).toEqual(model.snapshot());
    // and keeps working after restore
    restored.apply(record({ id: 'h5', at: T0 + 4 * DAY, items: ['kato'] }));
    expect(restored.progress(kato)?.reviews).toBe(3);
  });

  it('snapshots are detached from the live model', () => {
    const model = LearnerModel.replay(history, deps());
    const snap = model.snapshot();
    model.apply(record({ id: 'h5', at: T0 + 4 * DAY, items: ['kato'] }));
    expect(snap.items.kato?.reviews).toBe(2);
  });

  it('answer records validate against the schema', () => {
    for (const r of history) expect(AnswerRecordSchema.parse(r)).toEqual(r);
    // Grammar-only exercises (tables) have no items.
    expect(AnswerRecordSchema.safeParse({ ...history[0], itemIds: [] }).success).toBe(true);
    expect(AnswerRecordSchema.safeParse({ ...history[0], id: '' }).success).toBe(false);
  });
});
