import { itemId, type WordItem } from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { declineAdjective } from './adjectives.js';
import { conjugateVerb } from './conjugation.js';
import { germanFormError, germanProfile } from './german-profile.js';
import { deAdjective } from './test-fixtures.js';

function verb(lemma: string, prefix?: string, forms?: Record<string, string>): WordItem {
  return {
    kind: 'word',
    id: itemId(lemma),
    tags: { topics: ['care'], cefr: 'A2', pos: 'verb', concepts: [] },
    lemma,
    features: prefix === undefined ? {} : { prefix },
    ...(forms ? { forms } : {}),
    translations: { en: ['to do'] },
  };
}

describe('conjugateVerb', () => {
  it('conjugates regular verbs', () => {
    const f = conjugateVerb(verb('kaufen'));
    expect([f['pres.1sg'], f['pres.2sg'], f['pres.3sg'], f['pres.1pl'], f['pres.2pl']]).toEqual([
      'kaufe',
      'kaufst',
      'kauft',
      'kaufen',
      'kauft',
    ]);
    expect(f['imp.sg']).toBe('kauf');
    expect(f.part).toBe('gekauft');
  });

  it('handles -ern verbs', () => {
    const f = conjugateVerb(verb('füttern'));
    expect([f['pres.1sg'], f['pres.3sg'], f['pres.1pl'], f['imp.sg']]).toEqual([
      'füttere',
      'füttert',
      'füttern',
      'füttere',
    ]);
    expect(f.part).toBe('gefüttert');
  });

  it('inserts a linking e after t/d and consonant + n', () => {
    expect(conjugateVerb(verb('arbeiten'))['pres.3sg']).toBe('arbeitet');
    expect(conjugateVerb(verb('öffnen'))['pres.2sg']).toBe('öffnest');
    expect(conjugateVerb(verb('öffnen')).part).toBe('geöffnet');
  });

  it('uses -t for du after a sibilant', () => {
    expect(conjugateVerb(verb('putzen'))['pres.2sg']).toBe('putzt');
  });

  it('splits separable prefixes and keeps them in subordinate clauses', () => {
    const f = conjugateVerb(verb('aufräumen', 'auf'));
    expect(f['pres.1pl']).toBe('räumen');
    expect(f['sub.1pl']).toBe('aufräumen');
    expect(f.prefix).toBe('auf');
    expect(f['imp.sg']).toBe('räum');
    expect(f.part).toBe('aufgeräumt');
  });

  it('drops ge- for inseparable prefixes and -ieren', () => {
    expect(conjugateVerb(verb('bestellen')).part).toBe('bestellt');
    expect(conjugateVerb(verb('reparieren')).part).toBe('repariert');
  });

  it('prefers stored irregular forms', () => {
    const f = conjugateVerb(
      verb('geben', undefined, {
        'pres.2sg': 'gibst',
        'pres.3sg': 'gibt',
        'imp.sg': 'gib',
        part: 'gegeben',
      }),
    );
    expect([f['pres.1sg'], f['pres.3sg'], f['imp.sg'], f.part]).toEqual([
      'gebe',
      'gibt',
      'gib',
      'gegeben',
    ]);
  });
});

describe('declineAdjective', () => {
  const f = declineAdjective(deAdjective('hungrig', 'hungrig', 'hungry'));

  it('uses weak endings after the definite article', () => {
    expect(f['nom.sg.def.m']).toBe('hungrige');
    expect(f['acc.sg.def.m']).toBe('hungrigen');
    expect(f['dat.pl.def.n']).toBe('hungrigen');
  });

  it('uses mixed endings after ein', () => {
    expect(f['nom.sg.indef.m']).toBe('hungriger');
    expect(f['nom.sg.indef.n']).toBe('hungriges');
  });

  it('uses strong endings without an article', () => {
    expect(f['dat.sg.none.m']).toBe('hungrigem');
    expect(f['acc.pl.none.f']).toBe('hungrige');
  });

  it('drops the e of -el and of a final -e', () => {
    expect(declineAdjective(deAdjective('dunkel', 'dunkel', 'dark'))['nom.sg.def.f']).toBe(
      'dunkle',
    );
    expect(declineAdjective(deAdjective('muede', 'müde', 'tired'))['acc.sg.def.m']).toBe('müden');
  });
});

describe('agreement and form errors', () => {
  it('agrees with the gender of a noun', () => {
    const lion: WordItem = {
      kind: 'word',
      id: itemId('loewe'),
      tags: { topics: [], cefr: 'A1', pos: 'noun', concepts: [] },
      lemma: 'Löwe',
      features: { gender: 'm', plural: 'Löwen' },
      translations: { en: ['the lion'] },
    };
    expect(germanProfile.agreement?.(lion)).toBe('m');
  });

  it('classifies a wrong form', () => {
    expect(germanFormError('acc.sg.def', 'dat.sg.def').code).toBe('WRONG_CASE_ENDING');
    expect(germanFormError('acc.sg.def', 'acc.pl.def').code).toBe('WRONG_PLURAL');
    expect(germanFormError('acc.sg.def', 'acc.sg.indef').code).toBe('WRONG_ARTICLE');
    expect(germanFormError('acc.sg.def.m', 'nom.sg.def.m').concept).toBe(
      'grammar.adjective-endings',
    );
    expect(germanFormError('pres.3sg', 'pres.1pl').code).toBe('WRONG_CONJUGATION');
    expect(germanFormError('sub.1pl', 'pres.1pl').concept).toBe('grammar.separable-verbs');
  });

  it('validates verbs', () => {
    expect(germanProfile.validateItem(verb('aufräumen', 'auf'))).toEqual([]);
    expect(germanProfile.validateItem(verb('aufräumen', 'ab'))).toHaveLength(1);
    expect(germanProfile.validateItem(verb('kaufen', undefined, { 'pres.9sg': 'x' }))).toHaveLength(
      1,
    );
  });
});
