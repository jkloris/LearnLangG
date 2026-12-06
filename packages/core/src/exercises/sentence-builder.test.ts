import { describe, expect, it } from 'vitest';
import { itemId } from '../language/ids.js';
import { toyEnv } from '../testing/toy-language.js';
import {
  createSentenceBuilder,
  SENTENCE_BUILDER,
  type SentenceBuilderExercise,
} from './sentence-builder.js';

const env = toyEnv();
const builder = createSentenceBuilder();
const kato = itemId('kato');
const hundo = itemId('hundo');

const exercise: SentenceBuilderExercise = {
  id: 'x1',
  typeId: SENTENCE_BUILDER,
  itemIds: [kato],
  prompt: { instruction: 'Feed the cats', tiles: [] },
  solution: {
    sentence: 'Mangxu la Katoj!',
    tokens: [{ text: 'Mangxu' }, { text: 'la', itemId: kato }, { text: 'Katoj', itemId: kato }],
    distractors: [
      { text: 'Kato', itemId: kato, kind: 'form' },
      { text: 'Mangxas', kind: 'conjugation' },
      { text: 'Hundoj', itemId: hundo, kind: 'other' },
    ],
  },
  hints: [],
  difficulty: 0.5,
};

const grade = (tiles: string[]) => builder.grade(exercise, tiles, env);

describe('sentence-builder', () => {
  it('accepts the exact sentence, ignoring case', () => {
    expect(grade(['mangxu', 'la', 'katoj'])).toMatchObject({ verdict: 'correct', score: 1 });
  });

  it('treats a permutation as a word-order slip', () => {
    const g = grade(['la', 'Katoj', 'Mangxu']);
    expect(g).toMatchObject({ verdict: 'partial', severity: 'minor', score: 0.75 });
    expect(g.errors[0]).toMatchObject({ code: 'WORD_ORDER', concepts: ['xx.word-order'] });
  });

  it('classifies distractors by kind and attributes them to the right item', () => {
    expect(grade(['Mangxu', 'la', 'Kato']).errors[0]).toMatchObject({
      code: 'WRONG_CASE_ENDING',
      severity: 'minor',
      itemIds: [kato],
      concepts: ['xx.inflection'],
    });
    expect(grade(['Mangxas', 'la', 'Katoj']).errors[0]).toMatchObject({
      code: 'WRONG_CONJUGATION',
      severity: 'minor',
      itemIds: [],
    });
    const other = grade(['Mangxu', 'la', 'Hundoj']);
    expect(other.severity).toBe('major');
    expect(other.errors[0]).toMatchObject({ code: 'UNKNOWN_WORD', confusedWith: hundo });
  });

  it('stacks slips: a wrong ending plus a misplaced word', () => {
    const g = grade(['la', 'Mangxu', 'Kato']);
    expect(g.errors.map((e) => e.code).sort()).toEqual(['WORD_ORDER', 'WRONG_CASE_ENDING']);
    expect(g.score).toBe(0.5);
  });

  it('calls missing words and unknown tiles major', () => {
    expect(grade(['Mangxu', 'Katoj']).severity).toBe('major');
    expect(grade(['Mangxu', 'la', 'Tor']).severity).toBe('major');
    expect(grade([]).severity).toBe('major');
  });

  it('cannot generate from a single item', () => {
    expect(builder.supports(env.items.require(kato), env)).toBe(false);
  });
});
