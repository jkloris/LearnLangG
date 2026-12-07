import {
  createRng,
  createTranslateWord,
  ItemIndex,
  itemId,
  sequentialIds,
  type GradeResult,
  type WordItem,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { dativePlural } from './declension.js';
import { GERMAN_GRAMMAR, germanProfile } from './german-profile.js';
import { deNoun } from './test-fixtures.js';

const weak = (item: WordItem, oblique: string): WordItem => ({
  ...item,
  forms: { 'acc.sg': oblique, 'dat.sg': oblique, 'gen.sg': oblique },
});

const loewe = weak(deNoun('loewe', 'Löwe', 'm', 'Löwen', ['the lion']), 'Löwen');
const giraffe = deNoun('giraffe', 'Giraffe', 'f', 'Giraffen', ['the giraffe']);
const zebra = {
  ...deNoun('zebra', 'Zebra', 'n', 'Zebras', ['the zebra']),
  forms: { 'gen.sg': 'Zebras' },
};
const tiger = deNoun('tiger', 'Tiger', 'm', 'Tiger', ['the tiger']);
const futter = deNoun('futter', 'Futter', 'n', null, ['the feed']);

const inflect = (item: WordItem) => germanProfile.inflect?.(item) ?? {};

describe('dativePlural', () => {
  it('adds -n unless the plural ends in -n or -s', () => {
    expect(['Tiger', 'Äpfel', 'Bäume', 'Löwen', 'Zebras', 'Gehege'].map(dativePlural)).toEqual([
      'Tigern',
      'Äpfeln',
      'Bäumen',
      'Löwen',
      'Zebras',
      'Gehegen',
    ]);
  });
});

describe('German noun declension', () => {
  it('declines an n-declension masculine noun', () => {
    expect(inflect(loewe)).toMatchObject({
      lemma: 'Löwe',
      cite: 'der Löwe',
      'nom.sg.def': 'der Löwe',
      'acc.sg.def': 'den Löwen',
      'dat.sg.def': 'dem Löwen',
      'gen.sg.def': 'des Löwen',
      'nom.sg.indef': 'ein Löwe',
      'acc.sg.indef': 'einen Löwen',
      'nom.pl.def': 'die Löwen',
      'dat.pl.def': 'den Löwen',
      'gen.pl.def': 'der Löwen',
    });
  });

  it('declines a feminine noun (genitive derived)', () => {
    expect(inflect(giraffe)).toMatchObject({
      'acc.sg.def': 'die Giraffe',
      'dat.sg.def': 'der Giraffe',
      'gen.sg.def': 'der Giraffe',
      'dat.sg.indef': 'einer Giraffe',
      'dat.pl.def': 'den Giraffen',
    });
  });

  it('declines a neuter noun with stored genitive and -s plural', () => {
    expect(inflect(zebra)).toMatchObject({
      'acc.sg.def': 'das Zebra',
      'dat.sg.def': 'dem Zebra',
      'gen.sg.def': 'des Zebras',
      'nom.sg.indef': 'ein Zebra',
      'dat.pl.def': 'den Zebras',
    });
  });

  it('only offers masculine/neuter genitive when stored', () => {
    expect(inflect(tiger)['gen.sg']).toBeUndefined();
    expect(inflect(tiger)['dat.pl.def']).toBe('den Tigern');
  });

  it('has no plural forms for nouns without plural', () => {
    expect(inflect(futter)['nom.pl']).toBeUndefined();
    expect(inflect(futter)['acc.sg.def']).toBe('das Futter');
  });

  it('gives adverbs and other uninflected words only the lemma', () => {
    const adv: WordItem = {
      ...deNoun('x', 'X', 'm', null, ['x']),
      lemma: 'heute',
      tags: { topics: [], cefr: 'A1', pos: 'adverb', concepts: [] },
      features: {},
    };
    expect(inflect(adv)).toEqual({ lemma: 'heute' });
  });
});

describe('case-aware wrong forms', () => {
  const env = {
    target: germanProfile,
    baseLang: 'en',
    items: new ItemIndex([loewe, giraffe, zebra, tiger, futter]),
  };
  const tw = createTranslateWord();
  const grade = (id: string, answer: string): GradeResult => {
    const ex = tw.generate(env.items.require(itemId(id)), {
      env,
      rng: createRng(1),
      difficulty: 0.5,
      newId: sequentialIds('ex'),
    });
    return tw.grade(ex, answer, env);
  };

  it('tells "den Löwen" (case) from "die Löwen" (plural)', () => {
    expect(grade('loewe', 'den Löwen').errors[0]).toMatchObject({
      code: 'WRONG_CASE_ENDING',
      concepts: [GERMAN_GRAMMAR.case],
    });
    expect(grade('loewe', 'dem Löwen').errors[0]?.code).toBe('WRONG_CASE_ENDING');
    expect(grade('loewe', 'einen Löwen').errors[0]?.code).toBe('WRONG_CASE_ENDING');
    expect(grade('loewe', 'die Löwen').errors[0]?.code).toBe('WRONG_PLURAL');
    expect(grade('loewe', 'Löwen').errors[0]?.code).toBe('WRONG_PLURAL');
  });

  it('treats a strong article on the base form as a wrong article', () => {
    expect(grade('loewe', 'den Löwe').errors.map((e) => e.code)).toEqual(['WRONG_ARTICLE']);
  });

  it('counts case as assessed for n-declension nouns only', () => {
    expect(grade('loewe', 'der Löwe').assessedConcepts).toContain(GERMAN_GRAMMAR.case);
    expect(grade('giraffe', 'die Giraffe').assessedConcepts).not.toContain(GERMAN_GRAMMAR.case);
  });
});

describe('noun form validation', () => {
  it('rejects unknown stored forms and dat.pl without plural', () => {
    expect(germanProfile.validateItem({ ...tiger, forms: { 'nom.pl': 'Tiger' } })).toEqual([
      'item "tiger": unknown noun form "nom.pl" (allowed: acc.sg, dat.sg, gen.sg, dat.pl, some)',
    ]);
    expect(germanProfile.validateItem({ ...futter, forms: { 'dat.pl': 'Futtern' } })).toEqual([
      'item "futter": dat.pl given for a noun without plural',
    ]);
  });

  it('rejects unknown forms on non-nouns', () => {
    const adj: WordItem = {
      ...tiger,
      lemma: 'rot',
      tags: { topics: [], cefr: 'A1', pos: 'adjective', concepts: [] },
      features: {},
      forms: { x: 'y' },
    };
    expect(germanProfile.validateItem(adj)).toEqual(['item "tiger": unknown adjective form "x"']);
    expect(germanProfile.validateItem({ ...adj, forms: { stem: 'rot' } })).toEqual([]);
  });
});
