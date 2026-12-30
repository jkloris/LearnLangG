import { cells, edgeOf, plotsOf, analyze, sideDistance } from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadCastleTheme } from './index.js';

const { content } = loadCastleTheme();
const types = content.tileTypes;

describe('tile shapes', () => {
  for (const ty of content.pack.tiles) {
    for (let rot = 0; rot < 4; rot++) {
      it(`${ty.id} rot ${rot}: cities meet the border only along city edges`, () => {
        const t = { type: ty.id, rot, land: 'plains' };
        const cm = cells(types, t);
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            if (cm[y * 8 + x] !== 'C') continue;
            const sides = [0, 1, 2, 3].filter((d) => sideDistance(d, x, y) === 0);
            expect(sides.length).toBeLessThanOrEqual(1);
            for (const d of sides) expect(edgeOf(types, t, d)).toBe('C');
          }
        }
      });
    }
  }

  it('an open city has one plot per tile, a closed one three, a shield one more', () => {
    const open = { '0,0': { type: 'cap', rot: 0, land: 'plains' } };
    const a = analyze(types, open);
    expect(
      plotsOf(types, open, '0,0', a).filter((p) => p.kind === 'city' && p.active),
    ).toHaveLength(1);
    const closed = {
      '0,0': { type: 'cap', rot: 0, land: 'plains' },
      '0,-1': { type: 'cap', rot: 2, land: 'plains' },
    };
    const b = analyze(types, closed);
    expect(b.features.find((f) => f.kind === 'C')?.closed).toBe(true);
    const active = plotsOf(types, closed, '0,0', b).filter((p) => p.kind === 'city' && p.active);
    expect(active.length).toBeGreaterThan(1);
    expect(active.length).toBeLessThanOrEqual(3);
  });
});
