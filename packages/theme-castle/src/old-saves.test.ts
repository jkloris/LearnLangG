import {
  applyCastleAction,
  CastleStateSchema,
  parseCastleSave,
  renderTarget,
  type CastleContext,
  type CastleState,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import late from './fixtures/save-v1-late.json' with { type: 'json' };
import march from './fixtures/save-v1-march.json' with { type: 'json' };
import { loadCastleTheme } from './index.js';

/**
 * Saves written before the second version of the castle (played by the balance
 * bot): `late` has all rival castles taken, `march` an army on its way there.
 * Every later version must load them and play on.
 */
const { theme, content } = loadCastleTheme();

const ctx = (mastery: number): CastleContext => ({
  wordMastery: () => mastery,
  grammarSkill: () => mastery,
  level: 'B1',
  render: (t, b) => renderTarget(theme, t, b),
});

const SAVES: Readonly<Record<string, unknown>> = { late, march };

function load(name: string): CastleState {
  const parsed = parseCastleSave(SAVES[name], theme, content);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.save.state;
}

describe('the open world', () => {
  it('turns taken rival castles into ruins in the fog', () => {
    const s = load('late');
    expect(s.rival).toBeUndefined();
    const ruins = s.world.places.filter((p) =>
      ['eichenau', 'flusstal', 'graufels'].includes(p.name),
    );
    expect(ruins.map((p) => p.kind)).toEqual(['ruin', 'ruin', 'ruin']);
    for (const p of ruins) expect(p.known).toBeUndefined();
    expect(s.quietUntil).toBeGreaterThanOrEqual(s.turn + 8);
    expect(s.enemies).toEqual([]);
  });

  it('brings a marching army home and keeps untaken castles standing', () => {
    const raw = march.state;
    const s = load('march');
    const sent = Object.values(raw.rival.expedition.units).reduce((n, x) => n + x, 0);
    const count = (gs: readonly { units: Readonly<Record<string, number>> }[]): number =>
      gs.reduce((n, g) => n + Object.values(g.units).reduce((m, x) => m + x, 0), 0);
    expect(count(s.groups)).toBe(
      count(raw.groups as unknown as { units: Record<string, number> }[]) + sent,
    );
    expect(s.world.places.some((p) => p.name === 'graufels' && p.kind === 'castle')).toBe(true);
  });
});

describe.each(['late', 'march'])('old save %s', (name) => {
  it('loads and plays on', () => {
    let s = load(name);
    const tiles = Object.keys(s.tiles).length;
    for (let i = 0; i < 12; i++) {
      const r = applyCastleAction(content, s, { type: 'endTurn' }, ctx(0.5));
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      for (let j = 0; j < 20 && s.battle; j++) {
        const step = applyCastleAction(
          content,
          s,
          { type: s.battle.result ? 'battleClose' : 'battleFinish' },
          ctx(0.5),
        );
        if (!step.ok) throw new Error(step.error);
        s = step.state;
      }
    }
    expect(Object.keys(s.tiles).length).toBeGreaterThanOrEqual(tiles);
    expect(CastleStateSchema.safeParse(s).error).toBeUndefined();
  });

  it('keeps every building it has unlocked, though the words have faded', () => {
    const r = applyCastleAction(content, load(name), { type: 'learned' }, ctx(0));
    if (!r.ok) throw new Error(r.error);
    const standing = new Set(
      Object.values(r.state.tiles).flatMap((t) => Object.values(t.buildings).map((b) => b.id)),
    );
    const byWords = content.pack.buildings.filter(
      (b) => b.unlock?.kind === 'words' && standing.has(b.id),
    );
    expect(byWords.length).toBeGreaterThan(0);
    for (const b of byWords) expect(r.state.unlocked).toContain(b.id);
  });
});
