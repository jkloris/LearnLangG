import { describe, expect, it } from 'vitest';
import { ManualClock, MS_PER_DAY } from '../shared/clock.js';
import { createRng } from '../shared/rng.js';
import { conceptId, itemId, type ItemId } from '../language/ids.js';
import { ItemIndex } from '../language/item-index.js';
import type { LearningItem } from '../language/items.js';
import { error, record, T0 } from '../testing/records.js';
import { TOY_CONCEPTS as C, TOY_ITEMS } from '../testing/toy-language.js';
import { LearnerModel } from './learner-model.js';
import { createFsrsScheduler } from './scheduler.js';
import { allocate, cefrCapFor, WeaknessService } from './weakness-service.js';
import { observe, parseWeaknessKey, summarize } from './weakness-stats.js';

const DAY = MS_PER_DAY;
const day0 = Math.floor(T0 / DAY);

function setup(items: readonly LearningItem[] = TOY_ITEMS, seed = 1) {
  const index = new ItemIndex(items);
  const model = new LearnerModel({ items: index, scheduler: createFsrsScheduler() });
  const clock = new ManualClock(T0);
  const service = new WeaknessService({ model, items: index, clock, rng: createRng(seed) });
  return { model, clock, service };
}

describe('weakness keys and observations', () => {
  it('parses keys', () => {
    expect(parseWeaknessKey('topic:food')).toEqual({ kind: 'topic', topic: 'food' });
    expect(parseWeaknessKey('concept:grammar.gender')).toEqual({
      kind: 'concept',
      concept: 'grammar.gender',
    });
    expect(parseWeaknessKey('concept:grammar.gender|topic:food')).toEqual({
      kind: 'combo',
      concept: 'grammar.gender',
      topic: 'food',
    });
  });

  it("fails a grammar item's intrinsic concept on any error", () => {
    const dative = conceptId('case.dative');
    const grammar: LearningItem = {
      kind: 'grammar',
      id: itemId('dat'),
      tags: { topics: ['grammar'], cefr: 'A2', concepts: [dative] },
      ruleId: 'dative-plural-n',
      description: { en: 'Dative plural adds -n' },
    };
    const obs = observe(
      record({
        id: 'a',
        at: T0,
        items: ['dat'],
        errors: [error('WRONG_CASE_ENDING', 'minor', ['dat'])],
      }),
      grammar,
    );
    expect(obs).toContainEqual({ key: 'concept:case.dative', failed: true });
    expect(obs).toContainEqual({ key: 'topic:grammar', failed: true });
  });
});

describe('summarize', () => {
  it('smooths small samples towards the prior', () => {
    const s = summarize('concept:x', new Map([[day0, [1, 1] as const]]), day0);
    expect(s.errorRate).toBeCloseTo((1 + 0.2 * 2) / (1 + 2));
    expect(s).toMatchObject({ attempts: 1, errors: 1, trend: null, kind: 'concept' });
  });

  it('decays old evidence with the half-life', () => {
    const old = summarize('topic:x', new Map([[day0 - 14, [10, 10] as const]]), day0);
    const fresh = summarize('topic:x', new Map([[day0, [10, 10] as const]]), day0);
    expect(old.errorRate).toBeCloseTo((5 + 0.4) / (5 + 2));
    expect(fresh.errorRate).toBeGreaterThan(old.errorRate);
  });

  it('computes trend as recent minus baseline error rate', () => {
    const buckets = new Map<number, readonly [number, number]>([
      [day0 - 20, [4, 3]], // baseline: 75 %
      [day0 - 1, [4, 1]], // recent: 25 %
    ]);
    expect(summarize('topic:x', buckets, day0).trend).toBeCloseTo(-0.5);
  });
});

describe('allocate / cefrCapFor', () => {
  it('splits by largest remainder', () => {
    expect(allocate(10, { due: 0.5, weak: 0.3, new: 0.2 })).toEqual([5, 3, 2]);
    expect(allocate(10, { due: 1, weak: 1, new: 1 })).toEqual([4, 3, 3]);
    expect(allocate(5, { due: 0, weak: 0, new: 0 })).toEqual([2, 2, 1]);
    expect(allocate(0, { due: 1, weak: 1, new: 1 })).toEqual([0, 0, 0]);
  });

  it('maps difficulty to CEFR cap', () => {
    expect([0, 0.3, 0.6, 0.9].map(cefrCapFor)).toEqual(['A1', 'A2', 'B1', 'B2']);
  });
});

describe('WeaknessService', () => {
  it('ranks the weakest concepts, respecting minAttempts and kinds', () => {
    const { model, service } = setup();
    let t = T0;
    for (const id of ['kato', 'hundo', 'kastelo', 'tor']) {
      model.apply(
        record({
          id: `g-${id}`,
          at: (t += 1000),
          items: [id],
          assessed: [C.gender, C.spelling],
          errors: [error('WRONG_ARTICLE', 'minor', [id], [C.gender])],
        }),
      );
    }
    model.apply(
      record({
        id: 'm1',
        at: t + 1000,
        items: ['mela'],
        assessed: [C.diacritics],
        errors: [error('SPELLING_MINOR', 'minor', ['mela'], [C.diacritics])],
      }),
    );

    const weakest = service.getWeakestConcepts(3, { kinds: ['concept'] });
    expect(weakest[0]?.concept).toBe(C.gender);
    expect(weakest.map((w) => w.concept)).not.toContain(C.diacritics); // only 1 attempt
    expect(weakest.find((w) => w.concept === C.spelling)?.errors).toBe(0);

    const combos = service.getWeakestConcepts(5, { kinds: ['combo'], minAttempts: 2 });
    // animals and building tie on rate and attempts, so key order decides
    expect(combos[0]).toMatchObject({ concept: C.gender, topic: 'animals' });
  });

  it('returns due items, least retrievable first, within candidates', () => {
    const { model, clock, service } = setup();
    model.apply(
      record({
        id: 'a',
        at: T0,
        items: ['kato'],
        errors: [error('UNKNOWN_WORD', 'major', ['kato'])],
      }),
    );
    model.apply(record({ id: 'b', at: T0 + 1, items: ['hundo'] }));
    expect(service.getDueItems(10)).toEqual([]);
    clock.set(T0 + 30 * DAY);
    const due = service.getDueItems(10);
    expect(new Set(due)).toEqual(new Set([itemId('kato'), itemId('hundo')]));
    expect(due[0]).toBe('kato'); // failed card is least retrievable
    expect(service.getDueItems(10, new Set([itemId('hundo')]))).toEqual(['hundo']);
  });

  it('lists only troubled items as weak', () => {
    const { model, service } = setup();
    model.apply(record({ id: 'a', at: T0, items: ['kato'] }));
    model.apply(
      record({
        id: 'b',
        at: T0 + 1,
        items: ['hundo'],
        errors: [error('WRONG_ARTICLE', 'minor', ['hundo'])],
      }),
    );
    model.apply(
      record({
        id: 'c',
        at: T0 + 2,
        items: ['tor'],
        errors: [error('UNKNOWN_WORD', 'major', ['tor'])],
      }),
    );
    model.apply(
      record({
        id: 'd',
        at: T0 + 3,
        items: ['tor'],
        errors: [error('UNKNOWN_WORD', 'major', ['tor'])],
      }),
    );
    expect(service.getWeakItems(10)).toEqual(['tor', 'hundo']);
  });

  it('offers new items up to the CEFR cap', () => {
    const { service } = setup();
    expect(service.getNewItems(0)).not.toContain('katino'); // A2
    expect(service.getNewItems(0.4)).toContain('katino');
    const ordered = service.getNewItems(0.4);
    expect(ordered[ordered.length - 1]).toBe('katino'); // A1 first
  });

  it('mixes due, weak and new items without duplicates', () => {
    const { model, clock, service } = setup();
    model.apply(record({ id: 'a', at: T0, items: ['kato'] }));
    model.apply(
      record({
        id: 'b',
        at: T0 + 1,
        items: ['hundo'],
        errors: [error('WRONG_ARTICLE', 'minor', ['hundo'])],
      }),
    );
    clock.set(T0 + 30 * DAY);
    const picked = service.pickItemsForContext('academy', 0.1, { limit: 4 });
    expect(picked).toHaveLength(4);
    expect(new Set(picked).size).toBe(4);
    expect(picked).toEqual(expect.arrayContaining([itemId('kato'), itemId('hundo')]));
  });

  it('fills from other buckets when one runs short, and respects candidates', () => {
    const { service } = setup();
    const candidates: ItemId[] = [itemId('kato'), itemId('hundo'), itemId('tor')];
    const picked = service.pickItemsForContext('minigame', 0, { limit: 10, candidates });
    expect(new Set(picked)).toEqual(new Set(candidates));
  });

  it('is deterministic for a given seed', () => {
    const a = setup(TOY_ITEMS, 5).service.pickItemsForContext('event', 1, { limit: 5 });
    const b = setup(TOY_ITEMS, 5).service.pickItemsForContext('event', 1, { limit: 5 });
    expect(a).toEqual(b);
  });
});
