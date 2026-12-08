import { describe, expect, it } from 'vitest';
import { GERMAN_CONCEPTS, GERMAN_GRAMMAR } from './concepts.js';
import { explainGermanForm } from './explain.js';
import { deNoun } from './test-fixtures.js';
import { GERMAN_TOPICS } from './topics.js';
import { itemId, type WordItem } from '@sprachzoo/core';

describe('grammar topics', () => {
  it('cover every grammar concept, once each', () => {
    const concepts = GERMAN_TOPICS.map((t) => t.concept);
    expect(new Set(concepts).size).toBe(concepts.length);
    for (const c of Object.values(GERMAN_GRAMMAR)) expect(concepts).toContain(c);
    expect(concepts).toContain(GERMAN_CONCEPTS.plural);
  });

  it('have a rule, and tables whose rows fit their columns', () => {
    for (const t of GERMAN_TOPICS) {
      expect(t.rule.en?.length ?? 0, t.concept).toBeGreaterThan(40);
      for (const table of t.tables ?? []) {
        for (const row of table.rows) {
          expect(row.cells, table.id).toHaveLength(table.columns.length);
          for (const cell of row.cells) expect(cell.trim(), table.id).not.toBe('');
        }
      }
    }
  });

  it('build the tables from the declension code', () => {
    const table = GERMAN_TOPICS.flatMap((t) => t.tables ?? []).find(
      (x) => x.id === 'adjective-indef',
    );
    expect(table?.rows[0]?.cells).toEqual([
      'ein großer',
      'eine große',
      'ein großes',
      'keine großen',
    ]);
    const present = GERMAN_TOPICS.flatMap((t) => t.tables ?? []).find((x) => x.id === 'present');
    expect(present?.rows[2]?.cells).toEqual(['spielt', 'wartet', 'fährt']);
    const mein = GERMAN_TOPICS.flatMap((t) => t.tables ?? []).find(
      (x) => x.id === 'possessive-mein',
    );
    expect(mein?.rows[2]?.cells).toEqual(['meinem', 'meiner', 'meinem', 'meinen']);
  });

  it('give every table an error code, so a table exercise can grade it', () => {
    for (const table of GERMAN_TOPICS.flatMap((t) => t.tables ?? []))
      expect(table.code, table.id).toBeDefined();
  });
});

describe('why a form is wrong', () => {
  const loewe: WordItem = {
    ...deNoun('loewe', 'Löwe', 'm', 'Löwen', ['the lion']),
    forms: { 'acc.sg': 'Löwen', 'dat.sg': 'Löwen', 'gen.sg': 'Löwen' },
  };

  it('names the case that was used and the one needed', () => {
    expect(explainGermanForm(loewe, 'acc.sg.def', 'dat.sg.def')?.en).toBe(
      'dem Löwen is the dative; here the accusative is needed: den Löwen.',
    );
    expect(explainGermanForm(loewe, 'dat.sg.def', 'dat.pl.def')?.en).toMatch(/plural/u);
  });

  it('names persons for verbs and the ending rule for adjectives', () => {
    const spielen: WordItem = {
      kind: 'word',
      id: itemId('spielen'),
      tags: { topics: [], cefr: 'A1', pos: 'verb', concepts: [] },
      lemma: 'spielen',
      features: {},
      translations: { en: ['to play'] },
    };
    expect(explainGermanForm(spielen, 'pres.3sg', 'pres.2sg')?.en).toBe(
      'spielst goes with du; er/sie/es needs spielt.',
    );
    const jung: WordItem = {
      ...spielen,
      id: itemId('jung'),
      lemma: 'jung',
      tags: { ...spielen.tags, pos: 'adjective' },
    };
    expect(explainGermanForm(jung, 'nom.sg.indef.n', 'nom.sg.indef.m')?.en).toBe(
      'nominative singular after ein/kein/mein: -es (junges).',
    );
  });
});
