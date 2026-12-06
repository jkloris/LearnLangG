import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../shared/ids.js';
import { createRng } from '../shared/rng.js';
import { itemId } from '../language/ids.js';
import { TOY_CONCEPTS as C, toyEnv } from '../testing/toy-language.js';
import { ARTICLE_PICKER, createArticlePicker } from './article-picker.js';

const picker = createArticlePicker();
const env = toyEnv();
const exercise = (id: string) =>
  picker.generate(env.items.require(itemId(id)), {
    env,
    rng: createRng(1),
    difficulty: 0.5,
    newId: sequentialIds('ex'),
  });

describe('article-picker', () => {
  it('offers the articles in fixed order', () => {
    const ex = exercise('kastelo');
    expect(ex.typeId).toBe(ARTICLE_PICKER);
    expect(ex.prompt).toEqual({ word: 'Kastelo', options: ['ka', 'ko'] });
    expect(ex.solution.article).toBe('ka');
  });

  it('only supports gendered nouns', () => {
    expect(picker.supports(env.items.require(itemId('kato')), env)).toBe(true);
    expect(picker.supports(env.items.require(itemId('rapida')), env)).toBe(false);
    expect(() => exercise('rapida')).toThrow(/gendered noun/);
  });

  it('grades the right article as correct, case-insensitively', () => {
    expect(picker.grade(exercise('kastelo'), 'ka', env).verdict).toBe('correct');
    expect(picker.grade(exercise('kastelo'), ' KA ', env).verdict).toBe('correct');
  });

  it('treats a wrong pick as a major WRONG_ARTICLE', () => {
    const r = picker.grade(exercise('kastelo'), 'ko', env);
    expect(r).toMatchObject({ verdict: 'incorrect', severity: 'major', score: 0 });
    expect(r.errors[0]).toMatchObject({ code: 'WRONG_ARTICLE', expected: 'ka', actual: 'ko' });
    expect(r.assessedConcepts).toEqual([C.gender]);
    expect(r.expected).toBe('ka Kastelo');
  });
});
