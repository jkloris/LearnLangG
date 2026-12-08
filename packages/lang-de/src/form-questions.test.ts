import { itemId, type WordItem } from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { conjugateVerb } from './conjugation.js';
import { germanFormQuestions, pluralPattern, umlaut } from './form-questions.js';
import { deNoun } from './test-fixtures.js';

function deVerb(
  lemma: string,
  features: Record<string, string> = {},
  forms: Record<string, string> = {},
): WordItem {
  return {
    kind: 'word',
    id: itemId(lemma),
    tags: { topics: ['care'], cefr: 'A1', pos: 'verb', concepts: [] },
    lemma,
    features,
    forms,
    translations: { en: [`to ${lemma}`] },
  };
}

const byKey = (item: WordItem): Map<string, ReturnType<typeof germanFormQuestions>[number]> =>
  new Map(germanFormQuestions(item).map((q) => [q.key, q]));

describe('umlaut and plural patterns', () => {
  it('puts the umlaut on the last stem vowel', () => {
    expect(umlaut('Apfel')).toBe('Äpfel');
    expect(umlaut('Zaun')).toBe('Zäun');
    expect(umlaut('Nashorn')).toBe('Nashörn');
  });

  it('describes how a plural is made', () => {
    expect(pluralPattern('Nashorn', 'Nashörner')).toBe('umlaut + -er');
    expect(pluralPattern('Löwe', 'Löwen')).toBe('-n');
    expect(pluralPattern('Tiger', 'Tiger')).toMatch(/no ending/u);
  });
});

describe('noun form questions', () => {
  const loewe: WordItem = {
    ...deNoun('loewe', 'Löwe', 'm', 'Löwen', ['the lion']),
    forms: { 'acc.sg': 'Löwen', 'dat.sg': 'Löwen', 'gen.sg': 'Löwen' },
  };

  it('asks plural, dative, accusative and dative plural', () => {
    const q = byKey(loewe);
    expect(q.get('plural')?.answer).toBe('Löwen');
    expect(q.get('dat.sg')?.answer).toBe('dem Löwen');
    expect(q.get('acc.sg')?.answer).toBe('den Löwen');
    expect(q.get('dat.pl')?.answer).toBe('den Löwen');
  });

  it('explains the n-noun mistake', () => {
    const wrong = byKey(loewe)
      .get('dat.sg')
      ?.distractors.find((d) => d.text === 'dem Löwe');
    expect(wrong?.why?.en).toMatch(/n-noun/u);
  });

  it('never offers the right answer as a wrong one', () => {
    for (const item of [
      loewe,
      deNoun('giraffe', 'Giraffe', 'f', 'Giraffen', ['the giraffe']),
      deNoun('tiger', 'Tiger', 'm', 'Tiger', ['the tiger']),
    ]) {
      for (const q of germanFormQuestions(item)) {
        expect(q.distractors.length).toBeGreaterThan(0);
        expect(q.distractors.map((d) => d.text)).not.toContain(q.answer);
      }
    }
  });

  it('asks no accusative for feminine nouns (it equals the nominative)', () => {
    expect(
      byKey(deNoun('giraffe', 'Giraffe', 'f', 'Giraffen', ['the giraffe'])).has('acc.sg'),
    ).toBe(false);
  });

  it('adds -n in the dative plural', () => {
    const q = byKey(deNoun('tiger', 'Tiger', 'm', 'Tiger', ['the tiger'])).get('dat.pl');
    expect(q?.answer).toBe('den Tigern');
    expect(q?.distractors[0]?.text).toBe('den Tiger');
  });
});

describe('verb form questions', () => {
  it('asks the du and er forms with the vowel change', () => {
    const q = byKey(deVerb('schlafen', {}, { 'pres.2sg': 'schläfst', 'pres.3sg': 'schläft' }));
    expect(q.get('pres.2sg')?.answer).toBe('schläfst');
    expect(q.get('pres.3sg')?.distractors.map((d) => d.text)).toContain('schlaft');
  });

  it('asks haben or sein', () => {
    const laufen = byKey(deVerb('laufen', { aux: 'sein' }, { part: 'gelaufen' }));
    expect(laufen.get('aux')?.answer).toBe('ist');
    expect(laufen.get('part')?.before).toBe('er ist ');
    expect(byKey(deVerb('spielen')).get('aux')?.answer).toBe('hat');
  });

  it('puts ge- after a separable prefix', () => {
    const q = byKey(deVerb('aufräumen', { prefix: 'auf' })).get('part');
    expect(q?.answer).toBe('aufgeräumt');
    expect(q?.distractors.map((d) => d.text)).toContain('geaufräumt');
  });

  it('asks which case the verb takes', () => {
    expect(byKey(deVerb('helfen', { governs: 'dat' })).get('governs')?.answer).toBe('ihm');
    const warten = byKey(deVerb('warten', { governs: 'auf+acc' })).get('governs');
    expect(warten?.before).toBe('ich warte auf ');
    expect(warten?.answer).toBe('ihn');
    expect(byKey(deVerb('kaufen', { governs: 'acc' })).has('governs')).toBe(false);
  });

  it('conjugates simple verbs on -ieren and ge- regularly', () => {
    expect(conjugateVerb(deVerb('frieren')).part).toBe('gefriert');
    expect(conjugateVerb(deVerb('reparieren')).part).toBe('repariert');
    expect(conjugateVerb(deVerb('geben')).part).toBe('gegebt');
  });
});
