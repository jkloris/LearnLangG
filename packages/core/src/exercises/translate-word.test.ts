import { describe, expect, it } from 'vitest';
import { createRng } from '../shared/rng.js';
import { sequentialIds } from '../shared/ids.js';
import { itemId } from '../language/ids.js';
import type { GradeResult } from '../language/grading.js';
import type { LanguageEnv } from '../language/exercise.js';
import { noun, TOY_CONCEPTS as C, TOY_ITEMS, toyEnv } from '../testing/toy-language.js';
import { createTranslateWord, TRANSLATE_WORD } from './translate-word.js';

const tw = createTranslateWord();

function exercise(id: string, env: LanguageEnv = toyEnv(), difficulty = 0.5) {
  return tw.generate(env.items.require(itemId(id)), {
    env,
    rng: createRng(1),
    difficulty,
    newId: sequentialIds('ex'),
  });
}

function grade(id: string, answer: string, env: LanguageEnv = toyEnv()): GradeResult {
  return tw.grade(exercise(id, env), answer, env);
}

const codes = (r: GradeResult): string[] => r.errors.map((e) => e.code);

describe('translate-word: generation', () => {
  it('builds prompt and solution from the canonical translation', () => {
    const ex = exercise('kastelo');
    expect(ex.typeId).toBe(TRANSLATE_WORD);
    expect(ex.itemIds).toEqual(['kastelo']);
    expect(ex.prompt).toEqual({ text: 'the castle', from: 'en', to: 'xx' });
    expect(ex.solution).toEqual({ itemId: 'kastelo', answer: 'ka Kastelo' });
  });

  it('scales hints with difficulty', () => {
    expect(exercise('kastelo', toyEnv(), 0).hints).toEqual(['ka …', 'ka K______']);
    expect(exercise('kastelo', toyEnv(), 0.5).hints).toEqual(['ka …']);
    expect(exercise('kastelo', toyEnv(), 0.9).hints).toEqual([]);
    expect(exercise('rapida', toyEnv(), 0).hints).toEqual(['r_____']);
  });

  it('supports words with a base translation only', () => {
    const env = toyEnv();
    expect(tw.supports(env.items.require(itemId('kato')), env)).toBe(true);
    const grammar = {
      kind: 'grammar' as const,
      id: itemId('g1'),
      tags: { topics: [], cefr: 'A1' as const, concepts: [] },
      ruleId: 'r',
      description: { en: 'rule' },
    };
    expect(tw.supports(grammar, env)).toBe(false);
    expect(() =>
      tw.generate(grammar, { env, rng: createRng(1), difficulty: 0, newId: sequentialIds('x') }),
    ).toThrow(/needs a word/);
  });
});

describe('translate-word: grading', () => {
  it('accepts the exact answer', () => {
    const r = grade('kastelo', 'ka Kastelo');
    expect(r).toMatchObject({ verdict: 'correct', score: 1, severity: 'none', errors: [] });
    expect(r.expected).toBe('ka Kastelo');
  });

  it('ignores whitespace, edge punctuation and article casing', () => {
    expect(grade('kastelo', '  KA   Kastelo!! ').verdict).toBe('correct');
  });

  it('flags a wrong article as minor', () => {
    const r = grade('kastelo', 'ko Kastelo');
    expect(codes(r)).toEqual(['WRONG_ARTICLE']);
    expect(r).toMatchObject({ verdict: 'partial', severity: 'minor', score: 0.75 });
    expect(r.errors[0]).toMatchObject({
      expected: 'ka',
      actual: 'ko',
      concepts: [C.gender],
      itemIds: ['kastelo'],
    });
  });

  it('flags a missing article', () => {
    expect(codes(grade('kastelo', 'Kastelo'))).toEqual(['MISSING_ARTICLE']);
  });

  it('treats an unknown leading word as a wrong article', () => {
    expect(codes(grade('kastelo', 'the Kastelo'))).toEqual(['WRONG_ARTICLE']);
  });

  it('flags lowercase nouns', () => {
    const r = grade('kastelo', 'ka kastelo');
    expect(codes(r)).toEqual(['CAPITALISATION']);
    expect(r.severity).toBe('minor');
  });

  it('does not require capitals where case is not significant', () => {
    expect(grade('rapida', 'Rapida').verdict).toBe('correct');
  });

  it('classifies a dropped diacritic as a minor diacritics error', () => {
    const r = grade('mela', 'ko Mela');
    expect(codes(r)).toEqual(['SPELLING_MINOR']);
    expect(r.errors[0]?.concepts).toEqual([C.diacritics]);
  });

  it('tolerates one typo in a short word and two in a long one', () => {
    expect(codes(grade('kastelo', 'ka Kastello'))).toEqual(['SPELLING_MINOR']);
    expect(codes(grade('kastelo', 'ka Kasetlo'))).toEqual(['SPELLING_MINOR']); // transposition
    expect(codes(grade('kastelo', 'ka Kastxxlo'))).toEqual(['SPELLING_MINOR']);
    expect(grade('kastelo', 'ka Kastelo').errors).toEqual([]);
    expect(grade('kastelo', 'ka Kxstxxlo').errors[0]?.concepts).toEqual([C.vocabulary]);
    expect(grade('kato', 'ka Katu').errors[0]?.concepts).toEqual([C.spelling]);
  });

  it('gives words under 4 letters no typo tolerance', () => {
    const r = grade('tor', 'ka Tro');
    expect(codes(r)).toEqual(['UNKNOWN_WORD']);
    expect(r).toMatchObject({ verdict: 'incorrect', severity: 'major', score: 0 });
  });

  it('classifies the plural form as WRONG_PLURAL (and not a typo)', () => {
    expect(codes(grade('kato', 'ka Katoj'))).toEqual(['WRONG_PLURAL']);
    expect(codes(grade('kato', 'ki Katoj'))).toEqual(['WRONG_PLURAL']);
  });

  it('does not invent plural errors when singular and plural are identical', () => {
    expect(codes(grade('sxafo', 'ki Sxafo'))).toEqual(['WRONG_ARTICLE']);
  });

  it('records a confusion with another known word', () => {
    const r = grade('katino', 'ka Kato');
    expect(codes(r)).toEqual(['UNKNOWN_WORD']);
    expect(r.errors[0]?.confusedWith).toBe('kato');
    expect(r.severity).toBe('major');
  });

  it('prefers confusion over typo when another word is within typo distance', () => {
    const env = toyEnv([
      noun({ id: 'kato', lemma: 'Kato', g: 'a', pl: null, en: ['the cat'] }),
      noun({ id: 'kapo', lemma: 'Kapo', g: 'a', pl: null, en: ['the head'] }),
    ]);
    const r = grade('kato', 'ka Kapo', env);
    expect(r.errors[0]).toMatchObject({ code: 'UNKNOWN_WORD', confusedWith: 'kapo' });
  });

  it('accepts a synonym sharing the prompt translation, checking its own article', () => {
    expect(grade('kastelo', 'ko Burgo').verdict).toBe('correct');
    expect(codes(grade('kastelo', 'ka Burgo'))).toEqual(['WRONG_ARTICLE']);
  });

  it('stacks independent minor errors', () => {
    const r = grade('kastelo', 'ko kastello');
    expect(codes(r).sort()).toEqual(['CAPITALISATION', 'SPELLING_MINOR', 'WRONG_ARTICLE']);
    expect(r).toMatchObject({ verdict: 'partial', severity: 'minor', score: 0.25 });
  });

  it('treats empty and garbage answers as unknown', () => {
    expect(codes(grade('kastelo', ''))).toEqual(['UNKNOWN_WORD']);
    expect(codes(grade('kastelo', '?!'))).toEqual(['UNKNOWN_WORD']);
    expect(codes(grade('kastelo', 'ka Zzzzzzz'))).toEqual(['UNKNOWN_WORD']);
  });

  it('does not split an article off non-gendered words', () => {
    const r = grade('rapida', 'tre rapida');
    expect(codes(r)).toEqual(['UNKNOWN_WORD']);
    expect(r.assessedConcepts).not.toContain(C.gender);
  });

  it('reports which concepts were assessed', () => {
    expect(grade('kastelo', 'ka Kastelo').assessedConcepts).toEqual(
      expect.arrayContaining([C.vocabulary, C.spelling, C.plural, C.casing, C.gender]),
    );
    expect(grade('kastelo', 'ka Kastelo').assessedConcepts).not.toContain(C.diacritics);
    expect(grade('mela', 'ko Méla').assessedConcepts).toContain(C.diacritics);
  });

  it('honours severity overrides', () => {
    const strict = createTranslateWord({ severity: { WRONG_ARTICLE: 'major' } });
    const env = toyEnv();
    const ex = exercise('kastelo', env);
    expect(strict.grade(ex, 'ko Kastelo', env).verdict).toBe('incorrect');
  });

  it('works for every fixture item with its own citation form', () => {
    const env = toyEnv();
    for (const item of TOY_ITEMS) {
      if (item.kind !== 'word') continue;
      const ex = exercise(item.id, env);
      expect(tw.grade(ex, ex.solution.answer, env).verdict).toBe('correct');
    }
  });
});
