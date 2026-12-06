import { describe, expect, it } from 'vitest';
import { dayIndex, ManualClock, MS_PER_DAY } from './clock.js';
import { sequentialIds } from './ids.js';
import { createRng } from './rng.js';
import { cleanInput, editDistance, stripDiacritics, tokenize } from './text.js';

describe('createRng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 5 }, () => a.next());
    const seqB = Array.from({ length: 5 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(createRng(43).next()).not.toBe(seqA[0]);
  });

  it('can be resumed from its state', () => {
    const a = createRng(7);
    a.next();
    const resumed = createRng(a.state());
    expect(resumed.next()).toBe(a.next());
  });

  it('produces values in range', () => {
    const rng = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const f = rng.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = rng.int(3, 6);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThan(6);
    }
  });

  it('shuffles into a permutation without mutating the input', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = createRng(9).shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...out].sort((x, y) => x - y)).toEqual(input);
  });

  it('rejects empty picks and ranges', () => {
    const rng = createRng(1);
    expect(() => rng.pick([])).toThrow(RangeError);
    expect(() => rng.int(2, 2)).toThrow(RangeError);
  });
});

describe('text utilities', () => {
  it('cleans whitespace and edge punctuation', () => {
    expect(cleanInput('  the   lion!! ')).toBe('the lion');
    expect(cleanInput('"Hallo, Welt."')).toBe('Hallo, Welt');
    expect(cleanInput('...')).toBe('');
  });

  it('normalises to NFC', () => {
    const decomposed = 'é';
    expect(cleanInput(decomposed)).toBe('é');
  });

  it('tokenizes and strips punctuation per token', () => {
    expect(tokenize(' ka,  Kastelo! ')).toEqual(['ka', 'Kastelo']);
    expect(tokenize('   ')).toEqual([]);
  });

  it('strips diacritics', () => {
    expect(stripDiacritics('Méla')).toBe('Mela');
    expect(stripDiacritics('naïve')).toBe('naive');
  });

  it('computes optimal string alignment distance', () => {
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('abc', 'abc')).toBe(0);
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('abcd', 'abdc')).toBe(1); // transposition
    expect(editDistance('é', 'e')).toBe(1); // code points, not UTF-16 units
  });
});

describe('clock and ids', () => {
  it('manual clock advances', () => {
    const clock = new ManualClock(1000);
    clock.advance(500);
    expect(clock.now()).toBe(1500);
    clock.set(0);
    expect(clock.now()).toBe(0);
  });

  it('computes UTC day indices', () => {
    expect(dayIndex(0)).toBe(0);
    expect(dayIndex(MS_PER_DAY - 1)).toBe(0);
    expect(dayIndex(MS_PER_DAY)).toBe(1);
  });

  it('generates sequential ids', () => {
    const next = sequentialIds('rec');
    expect([next(), next()]).toEqual(['rec-1', 'rec-2']);
  });
});
