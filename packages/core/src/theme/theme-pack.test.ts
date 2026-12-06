import { describe, expect, it } from 'vitest';
import { TOY_ITEMS, toyProfile } from '../testing/toy-language.js';
import { validateThemePack } from './theme-pack.js';

const pack = {
  id: 'toy',
  version: '1.0.0',
  languages: { target: 'xx', base: 'en' },
  items: TOY_ITEMS,
  vocabSets: [{ id: 'animals', name: { en: 'Animals' }, itemIds: ['kato', 'hundo'] }],
};

const issuesOf = (input: unknown): readonly string[] => {
  const r = validateThemePack(input, toyProfile);
  return r.ok ? [] : r.issues;
};

describe('validateThemePack', () => {
  it('accepts a valid pack', () => {
    const r = validateThemePack(pack, toyProfile);
    expect(r.ok).toBe(true);
  });

  it('reports schema errors with paths', () => {
    expect(issuesOf({ ...pack, version: 'one' })[0]).toMatch(/^version:/);
    expect(issuesOf({ ...pack, items: [{ kind: 'word' }] }).length).toBeGreaterThan(0);
  });

  it('reports cross-reference and language problems', () => {
    expect(issuesOf({ ...pack, languages: { target: 'de', base: 'en' } })).toEqual([
      expect.stringMatching(/targets "de"/),
    ]);
    expect(
      issuesOf({ ...pack, vocabSets: [{ id: 's', name: { en: 'S' }, itemIds: ['ghost'] }] }),
    ).toEqual(['vocab set "s" references unknown item "ghost"']);
    expect(issuesOf({ ...pack, items: [...TOY_ITEMS, TOY_ITEMS[0]] })).toContain(
      'duplicate item id "tor"',
    );
    expect(issuesOf({ ...pack, languages: { target: 'xx', base: 'fr' } })[0]).toMatch(
      /no "fr" translation/,
    );
  });

  it('runs the language profile item checks', () => {
    const noPos = { ...TOY_ITEMS[0], tags: { topics: [], cefr: 'A1', concepts: [] } };
    expect(issuesOf({ ...pack, items: [noPos] })).toContain('item "tor": missing pos');
  });
});
