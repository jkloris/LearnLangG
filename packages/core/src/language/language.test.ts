import { describe, expect, it } from 'vitest';
import { createArticlePicker } from '../exercises/article-picker.js';
import { createTranslateWord, TRANSLATE_WORD_SEVERITY } from '../exercises/translate-word.js';
import { TOY_CONCEPTS as C, TOY_ITEMS, toyEnv, toyProfile } from '../testing/toy-language.js';
import { ExerciseRegistry } from './exercise.js';
import { classify, finalizeGrade, maxSeverity } from './grading.js';
import { itemId } from './ids.js';
import { ItemIndex } from './item-index.js';
import { LearningItemSchema } from './items.js';
import { hasDiacritics, sameLoose } from './profile.js';
import { matchText, typoTolerance } from './word-matcher.js';

describe('LearningItemSchema', () => {
  it('accepts the fixture items', () => {
    for (const item of TOY_ITEMS) expect(LearningItemSchema.parse(item)).toEqual(item);
  });

  it('rejects unknown keys, empty lemmas and empty translation lists', () => {
    const base = TOY_ITEMS[0];
    expect(LearningItemSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(LearningItemSchema.safeParse({ ...base, lemma: '' }).success).toBe(false);
    expect(LearningItemSchema.safeParse({ ...base, translations: { en: [] } }).success).toBe(false);
    expect(LearningItemSchema.safeParse({ ...base, kind: 'sound' }).success).toBe(false);
  });
});

describe('ItemIndex', () => {
  it('looks items up and lists words', () => {
    const index = new ItemIndex(TOY_ITEMS);
    expect(index.size).toBe(TOY_ITEMS.length);
    expect(index.get(itemId('kato'))?.kind).toBe('word');
    expect(index.words()).toHaveLength(TOY_ITEMS.length);
    expect(() => index.require(itemId('nope'))).toThrow(/unknown/);
  });

  it('rejects duplicate ids', () => {
    expect(() => new ItemIndex([...TOY_ITEMS, ...TOY_ITEMS])).toThrow(/duplicate/);
  });
});

describe('grading helpers', () => {
  it('maxSeverity picks the worst', () => {
    expect(maxSeverity([])).toBe('none');
    expect(maxSeverity(['minor', 'none'])).toBe('minor');
    expect(maxSeverity(['minor', 'major', 'none'])).toBe('major');
  });

  it('finalizeGrade derives verdict and score, and includes error concepts in assessed', () => {
    const errors = classify(
      [{ code: 'WRONG_PLURAL', concepts: [C.plural] }],
      [itemId('kato')],
      TRANSLATE_WORD_SEVERITY,
    );
    const r = finalizeGrade({
      errors,
      expected: 'x',
      normalizedResponse: 'y',
      assessedConcepts: [],
    });
    expect(r).toMatchObject({ verdict: 'partial', score: 0.75, severity: 'minor' });
    expect(r.assessedConcepts).toEqual([C.plural]);
  });

  it('never scores below zero', () => {
    const errors = classify(
      Array.from({ length: 6 }, () => ({ code: 'SPELLING_MINOR' as const, concepts: [] })),
      [],
      TRANSLATE_WORD_SEVERITY,
    );
    expect(
      finalizeGrade({ errors, expected: '', normalizedResponse: '', assessedConcepts: [] }).score,
    ).toBe(0);
  });
});

describe('word matcher', () => {
  it('has length-based typo tolerance', () => {
    expect([3, 4, 6, 7, 12].map(typoTolerance)).toEqual([0, 1, 1, 2, 2]);
  });

  it('ranks match quality', () => {
    expect(matchText(toyProfile, 'MÉLA', 'Méla')).toBe('exact');
    expect(matchText(toyProfile, 'Mela', 'Méla')).toBe('diacritics');
    expect(matchText(toyProfile, 'Mila', 'Méla')).toBe('typo');
    expect(matchText(toyProfile, 'Milo', 'Méla')).toBeUndefined();
  });

  it('profile helpers', () => {
    expect(sameLoose(toyProfile, 'mela', 'Méla')).toBe(true);
    expect(hasDiacritics(toyProfile, 'Méla')).toBe(true);
    expect(hasDiacritics(toyProfile, 'Kato')).toBe(false);
  });
});

describe('ExerciseRegistry', () => {
  it('registers, looks up and filters by support', () => {
    const registry = new ExerciseRegistry()
      .register(createTranslateWord())
      .register(createArticlePicker());
    const env = toyEnv();
    expect(registry.list()).toHaveLength(2);
    expect(registry.supporting(env.items.require(itemId('kato')), env)).toHaveLength(2);
    expect(registry.supporting(env.items.require(itemId('rapida')), env)).toHaveLength(1);
    expect(() => registry.register(createTranslateWord())).toThrow(/already registered/);
  });
});
