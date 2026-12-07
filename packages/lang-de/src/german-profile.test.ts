import {
  createArticlePicker,
  createRng,
  createTranslateWord,
  ItemIndex,
  itemId,
  sequentialIds,
  validateThemePack,
  type GradeResult,
  type LanguageEnv,
  type LearningItem,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { GERMAN_CONCEPTS as C, germanProfile, normalizeGerman } from './german-profile.js';
import { DE_ITEMS, deAdjective, deNoun } from './test-fixtures.js';

const env: LanguageEnv = { target: germanProfile, baseLang: 'en', items: new ItemIndex(DE_ITEMS) };
const tw = createTranslateWord();
const picker = createArticlePicker();
const ctx = { env, rng: createRng(1), difficulty: 0.5, newId: sequentialIds('ex') };

const translate = (id: string, answer: string): GradeResult =>
  tw.grade(tw.generate(env.items.require(itemId(id)), ctx), answer, env);
const codes = (r: GradeResult): string[] => r.errors.map((e) => e.code).sort();

describe('normalizeGerman', () => {
  it('treats umlaut digraphs and ss as equivalent in the strict key', () => {
    expect(normalizeGerman('Löwe').strict).toBe('loewe');
    expect(normalizeGerman('Loewe').strict).toBe('loewe');
    expect(normalizeGerman('Straße').strict).toBe('strasse');
    expect(normalizeGerman('STRAẞE').strict).toBe('strasse');
  });

  it('drops umlauts in the loose key', () => {
    expect(normalizeGerman('Löwe').loose).toBe('lowe');
    expect(normalizeGerman('Mäuse').loose).toBe('mause');
    expect(normalizeGerman('müde').loose).toBe('mude');
  });
});

describe('German translate-word grading', () => {
  describe('correct answers', () => {
    it.each([
      ['loewe', 'der Löwe'],
      ['loewe', 'Der Löwe.'],
      ['loewe', 'der Loewe'], // keyboard substitute
      ['loewe', 'DER LOEWE'], // all caps still starts with a capital
      ['loewe', 'der Löwe'], // decomposed umlaut
      ['strauss', 'der Strauss'], // ss for ß
      ['strauss', 'DER STRAUẞ'], // capital sharp s
      ['strasse', 'die Strasse'],
      ['kaefig', 'der Kaefig'],
      ['gehege', 'das Gehege'],
      ['futter', 'das Futter'],
      ['hungrig', 'hungrig'],
      ['hungrig', 'Hungrig'], // adjectives: case not significant
      ['muede', 'muede'],
    ])('%s ← "%s"', (id, answer) => {
      const r = translate(id, answer);
      expect(r.errors).toEqual([]);
      expect(r.verdict).toBe('correct');
    });
  });

  it('dropped umlaut: minor, tagged as umlaut error', () => {
    const r = translate('loewe', 'der Lowe');
    expect(codes(r)).toEqual(['SPELLING_MINOR']);
    expect(r.errors[0]?.concepts).toEqual([C.diacritics]);
    expect(codes(translate('kaefig', 'der Kafig'))).toEqual(['SPELLING_MINOR']);
    expect(codes(translate('muede', 'mude'))).toEqual(['SPELLING_MINOR']);
  });

  it('dropped umlaut on a 3-letter word is still recognised', () => {
    expect(codes(translate('baer', 'der Bar'))).toEqual(['SPELLING_MINOR']);
  });

  it('3-letter words get no typo tolerance', () => {
    expect(codes(translate('baer', 'der Bör'))).toEqual(['UNKNOWN_WORD']);
  });

  it('lowercase noun: minor capitalisation error', () => {
    const r = translate('loewe', 'der löwe');
    expect(codes(r)).toEqual(['CAPITALISATION']);
    expect(r.errors[0]?.concepts).toEqual([C.casing]);
    expect(r.severity).toBe('minor');
  });

  it('lowercase and missing umlaut stack', () => {
    expect(codes(translate('loewe', 'der lowe'))).toEqual(['CAPITALISATION', 'SPELLING_MINOR']);
  });

  it('typos within tolerance', () => {
    expect(codes(translate('elefant', 'der Elefnat'))).toEqual(['SPELLING_MINOR']);
    expect(codes(translate('elefant', 'der Elephant'))).toEqual(['SPELLING_MINOR']);
    expect(codes(translate('strauss', 'der Straus'))).toEqual(['SPELLING_MINOR']);
    expect(translate('elefant', 'der Elephant').errors[0]?.concepts).toEqual([C.spelling]);
  });

  it('wrong, missing and misspelled articles', () => {
    expect(codes(translate('loewe', 'die Löwe'))).toEqual(['WRONG_ARTICLE']);
    expect(codes(translate('loewe', 'das Löwe'))).toEqual(['WRONG_ARTICLE']);
    expect(codes(translate('loewe', 'Löwe'))).toEqual(['MISSING_ARTICLE']);
    expect(codes(translate('loewe', 'dr Löwe'))).toEqual(['WRONG_ARTICLE']);
    expect(translate('loewe', 'die Löwe').errors[0]).toMatchObject({
      expected: 'der',
      actual: 'die',
    });
  });

  it('plural instead of singular', () => {
    expect(codes(translate('loewe', 'die Löwen'))).toEqual(['WRONG_PLURAL']);
    expect(codes(translate('maus', 'die Mäuse'))).toEqual(['WRONG_PLURAL']);
    expect(codes(translate('maus', 'die Mause'))).toEqual(['WRONG_PLURAL']); // not a typo of "Maus"
    expect(translate('maus', 'die Mäuse').errors[0]?.concepts).toEqual([C.plural]);
  });

  it('identical singular/plural: only the article can be wrong', () => {
    expect(codes(translate('gehege', 'die Gehege'))).toEqual(['WRONG_ARTICLE']);
    expect(codes(translate('tiger', 'die Tiger'))).toEqual(['WRONG_ARTICLE']);
  });

  it('confusing two known words is a major vocabulary error', () => {
    const r = translate('loewe', 'die Löwin');
    expect(codes(r)).toEqual(['UNKNOWN_WORD']);
    expect(r.errors[0]?.confusedWith).toBe('loewin');
    expect(r.severity).toBe('major');
  });

  it('unknown word', () => {
    const r = translate('elefant', 'der Hund');
    expect(codes(r)).toEqual(['UNKNOWN_WORD']);
    expect(r).toMatchObject({ verdict: 'incorrect', score: 0 });
  });

  it('expected answer is the citation form', () => {
    expect(translate('loewe', 'x').expected).toBe('der Löwe');
    expect(translate('hungrig', 'x').expected).toBe('hungrig');
  });
});

describe('German article picker', () => {
  const ex = (id: string) => picker.generate(env.items.require(itemId(id)), ctx);

  it('offers der / die / das', () => {
    expect(ex('gehege').prompt).toEqual({ word: 'Gehege', options: ['der', 'die', 'das'] });
  });

  it('grades the pick', () => {
    expect(picker.grade(ex('gehege'), 'das', env).verdict).toBe('correct');
    expect(picker.grade(ex('gehege'), 'die', env)).toMatchObject({
      verdict: 'incorrect',
      severity: 'major',
    });
  });
});

describe('germanProfile.validateItem', () => {
  const issues = (item: LearningItem) => germanProfile.validateItem(item);

  it('accepts the fixture vocabulary', () => {
    for (const item of DE_ITEMS) expect(issues(item)).toEqual([]);
    const pack = {
      id: 'de-test',
      version: '1.0.0',
      name: { en: 'Test' },
      languages: { target: 'de', base: 'en' },
      items: DE_ITEMS,
      vocabSets: [],
      resources: [],
      structures: [],
      agents: [],
      eventTemplates: [],
      unlockRules: [],
      assets: {},
      balancing: {},
    };
    expect(validateThemePack(pack, germanProfile)).toMatchObject({ ok: true });
  });

  it('requires a valid gender and a plural entry on nouns', () => {
    const bad = {
      ...deNoun('x', 'Hund', 'm', 'Hunde', ['the dog']),
      features: { plural: 'Hunde' },
    };
    expect(issues(bad).join()).toMatch(/features\.gender/);
    const badGender = {
      ...deNoun('x', 'Hund', 'm', 'Hunde', ['the dog']),
      features: { gender: 'x', plural: 'Hunde' },
    };
    expect(issues(badGender).join()).toMatch(/features\.gender/);
  });

  it('requires nouns to be capitalised', () => {
    expect(issues(deNoun('x', 'hund', 'm', 'Hunde', ['the dog']))).toEqual([
      'item "x": German nouns are capitalised ("hund")',
    ]);
  });

  it('rejects features on non-nouns and missing part of speech', () => {
    expect(issues({ ...deAdjective('x', 'rot', 'red'), features: { gender: 'm' } }).join()).toMatch(
      /unexpected feature "gender" for adjective/,
    );
    const noPos = deAdjective('x', 'rot', 'red');
    expect(issues({ ...noPos, tags: { ...noPos.tags, pos: undefined } })).toEqual([
      'item "x": word items need tags.pos',
    ]);
  });
});
