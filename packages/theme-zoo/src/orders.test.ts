import {
  applyAction,
  applyCommand,
  commandOptions,
  createInitialState,
  initializeUnlocks,
  type ActionResult,
  type GameAction,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadSmallZooTheme } from './test-theme.js';

const theme = loadSmallZooTheme();
const ctx: SimContext = {
  theme,
  vocabMastery: () => 1,
  wordMastery: () => 1,
  grammarSkill: () => 1,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};
const GOOD = { score: 1, severity: 'none' } as const;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

const act = (s: GameState, a: GameAction): GameState => ok(applyAction(s, a, ctx));

function zoo(stars: number): GameState {
  const s = initializeUnlocks(createInitialState(theme, 9), ctx);
  return { ...s, resources: { ...s.resources, geld: 60000, wissen: 100 }, stars, bestStars: stars };
}

/** A zoo with a path from the entrance and two zebras in a 4×4 enclosure. */
function withZebras(stars: number): GameState {
  let s = zoo(stars);
  for (let y = 19; y >= 12; y--) s = act(s, { type: 'build', structure: 'weg', x: 15, y });
  s = act(s, { type: 'build', structure: 'gehege', x: 11, y: 12, w: 4, h: 4 });
  const home = s.structures.at(-1)?.uid ?? '';
  s = act(s, { type: 'addAgent', agent: 'zebra', homeUid: home });
  return act(s, { type: 'addAgent', agent: 'zebra', homeUid: home });
}

const kinds = (s: GameState): string[] => [
  ...new Set(commandOptions(s, theme).map((o) => o.action.type)),
];

describe('new kinds of orders', () => {
  it('upgrades are ordered from two stars on', () => {
    let s = act(zoo(1), { type: 'build', structure: 'toilette', x: 2, y: 2 });
    expect(kinds(s)).not.toContain('upgrade');
    s = { ...s, bestStars: 2 };
    const order = commandOptions(s, theme).find((o) => o.action.type === 'upgrade');
    expect(order?.action).toEqual({ type: 'upgrade', uid: s.structures[0]?.uid });
    s = ok(applyCommand(s, order?.action ?? { type: 'planDay' }, GOOD, ctx));
    expect(s.structures[0]?.level).toBe(2);
  });

  it('a feeding show brings more visitors today, once per home', () => {
    const base = withZebras(3);
    const order = commandOptions(base, theme).find((o) => o.action.type === 'show');
    expect(order).toBeDefined();
    const s = ok(applyCommand(base, order?.action ?? { type: 'planDay' }, GOOD, ctx));
    expect(s.buffs.show).toBeCloseTo(0.1);
    expect(kinds(s)).not.toContain('show');
    expect(applyAction(s, order?.action ?? { type: 'planDay' }, ctx)).toEqual({
      ok: false,
      error: 'alreadyToday',
    });
    const day = (x: GameState) => act(x, { type: 'advance', ticks: 24 });
    const visitors = (x: GameState) => x.history.at(-1)?.visitors ?? 0;
    const after = day(s);
    expect(visitors(after)).toBeGreaterThan(visitors(day(base)));
    expect(after.buffs.show).toBeUndefined();
    // Shows wait for three stars.
    expect(kinds({ ...base, bestStars: 2 })).not.toContain('show');
  });

  it('animals are ordered into a bigger new home', () => {
    let s = withZebras(1);
    const old = s.structures.find((x) => x.defId === 'gehege')?.uid;
    expect(kinds(s)).not.toContain('relocate');
    s = act(s, { type: 'build', structure: 'gehege', x: 16, y: 12, w: 6, h: 6 });
    const order = commandOptions(s, theme).find((o) => o.action.type === 'relocate');
    const bigger = s.structures.at(-1)?.uid;
    expect(order?.action).toEqual({ type: 'relocate', agent: 'zebra', from: old, to: bigger });
    s = ok(applyCommand(s, order?.action ?? { type: 'planDay' }, GOOD, ctx));
    expect(s.agents.filter((a) => a.defId === 'zebra').map((a) => a.homeUid)).toEqual([
      bigger,
      bigger,
    ]);
  });

  it('a vet keeps the animals healthier', () => {
    const sick = (s: GameState): GameState => ({
      ...s,
      agents: s.agents.map((a) => ({ ...a, stats: { ...a.stats, health: 40 } })),
    });
    const base = sick(withZebras(3));
    const withVet = act(base, { type: 'addAgent', agent: 'tierarzt' });
    const health = (s: GameState) =>
      act(s, { type: 'advance', ticks: 24 }).agents.find((a) => a.defId === 'zebra')?.stats
        .health ?? 0;
    expect(health(withVet)).toBeGreaterThan(health(base));
  });

  it('feeding orders reach animals in a shared house', () => {
    let s = zoo(2);
    s = act(s, { type: 'research', id: 'bauernhof' });
    s = act(s, { type: 'build', structure: 'bauernhof', x: 2, y: 2, w: 5, h: 5 });
    const farm = s.structures.at(-1)?.uid ?? '';
    s = act(s, { type: 'addAgent', agent: 'kuh', homeUid: farm });
    s = act(s, { type: 'addAgent', agent: 'huhn', homeUid: farm });
    const fed = commandOptions(s, theme)
      .filter((o) => o.action.type === 'feed')
      .map((o) => o.bindings.target);
    expect(fed).toEqual(expect.arrayContaining(['kuh', 'huhn']));
  });
});
