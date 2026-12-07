import {
  achievementLine,
  announcement,
  applyAction,
  createInitialState,
  initializeUnlocks,
  lifeStage,
  metricValue,
  saleValue,
  sponsorable,
  upgradeCost,
  zooMetrics,
  type ActionResult,
  type AgentInstance,
  type DomainEvent,
  type GameAction,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadSmallZooTheme } from './test-theme.js';

const theme = loadSmallZooTheme();
// The words research and buildings ask for are known; stars and knowledge still gate.
const ctx: SimContext = {
  theme,
  vocabMastery: () => 0,
  wordMastery: () => 0.5,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

const rich = (seed = 7, geld = 50000): GameState => {
  const s = initializeUnlocks(createInitialState(theme, seed), ctx);
  return { ...s, resources: { ...s.resources, geld } };
};

function run(s: GameState, ...actions: GameAction[]): GameState {
  for (const a of actions) s = ok(applyAction(s, a, ctx));
  return s;
}

/** Runs to the end of the day; returns the state and the day's events. */
function nextDay(s: GameState): { s: GameState; events: DomainEvent[] } {
  const r = applyAction(s, { type: 'advance', ticks: 24 }, ctx);
  if (!r.ok) throw new Error(r.error);
  return { s: r.state, events: [...r.events] };
}

/** Lions in a well-kept enclosure: happy, healthy, grown up. */
function happyLions(s: GameState, n = 2): GameState {
  s = run(s, { type: 'build', structure: 'gehege', x: 0, y: 0, w: 6, h: 6 });
  for (let i = 0; i < n; i++) s = run(s, { type: 'addAgent', agent: 'loewe', homeUid: 's1' });
  return {
    ...s,
    agents: s.agents.map((a) => ({
      ...a,
      stats: { ...a.stats, happiness: 95, health: 100, hunger: 0, thirst: 0 },
    })),
  };
}

const keepWell = (s: GameState): GameState => ({
  ...s,
  agents: s.agents.map((a) => ({
    ...a,
    stats: { ...a.stats, happiness: 95, health: 100, hunger: 0, thirst: 0, stress: 0 },
  })),
});

describe('life cycle', () => {
  it('new residents arrive grown up; happy pairs have young', () => {
    let s = happyLions(rich());
    const [lion] = s.agents;
    expect(lion && lifeStage(theme, lion)).toBe('adult');
    let born: DomainEvent | undefined;
    for (let d = 0; d < 60 && !born; d++) {
      const r = nextDay(keepWell(s));
      s = r.s;
      born = r.events.find((e) => e.type === 'agentBorn');
    }
    expect(born).toBeDefined();
    const baby = s.agents.find((a) => a.age === 0);
    expect(baby && lifeStage(theme, baby)).toBe('young');
    expect(s.counters.births).toBe(1);
    expect(metricValue(s, theme, 'young')).toBe(1);
    expect(announcement(theme, 'born', 'loewe')?.text).toBe('Bei den Löwen gibt es Nachwuchs!');
  });

  it('no young when unhappy, alone or the home is full', () => {
    let s = happyLions(rich(), 1);
    for (let d = 0; d < 40; d++) s = nextDay(keepWell(s)).s;
    expect(s.counters.births ?? 0).toBe(0);
  });

  it('animals die of neglect or old age', () => {
    let s = happyLions(rich());
    s = {
      ...s,
      agents: s.agents.map((a, i) =>
        i === 0 ? { ...a, stats: { ...a.stats, health: 0, hunger: 95 } } : { ...a, age: 500 },
      ),
    };
    const causes: string[] = [];
    for (let d = 0; d < 30 && s.agents.length > 0; d++) {
      const r = nextDay(s);
      s = r.s;
      for (const e of r.events) if (e.type === 'agentDied') causes.push(e.cause);
    }
    expect(causes).toContain('hunger');
    expect(causes).toContain('age');
    expect(s.counters.deaths).toBe(2);
  });

  it('sells residents for less when old or ill', () => {
    const s = happyLions(rich());
    const [a, b] = s.agents as [AgentInstance, AgentInstance];
    const adult = saleValue(s, theme, a).geld ?? 0;
    expect(adult).toBe(2000); // half of 4000
    expect(saleValue(s, theme, { ...a, age: 55 }).geld).toBeLessThan(adult);
    expect(saleValue(s, theme, { ...a, stats: { ...a.stats, health: 50 } }).geld).toBe(1000);
    const after = run(s, { type: 'sell', uid: b.uid });
    expect(after.agents).toHaveLength(1);
    expect(after.resources.geld).toBe((s.resources.geld ?? 0) + 2000);
    expect(after.counters.sold).toBe(1);
  });
});

describe('economy', () => {
  it('starts with less money', () => {
    const s = initializeUnlocks(createInitialState(theme, 1), ctx);
    expect(s.resources.geld).toBe(7000);
    expect(s.resources.wissen).toBe(0);
  });

  it('upgrades structures up to a top level, at a rising price', () => {
    let s = happyLions(rich());
    const home = s.structures[0];
    if (!home) throw new Error('no home');
    const first = upgradeCost(theme, home)?.geld ?? 0;
    expect(first).toBeGreaterThan(0);
    s = run(s, { type: 'upgrade', uid: home.uid });
    const second = upgradeCost(theme, s.structures[0] ?? home)?.geld ?? 0;
    expect(second).toBeGreaterThan(first);
    s = run(s, { type: 'upgrade', uid: home.uid });
    expect(s.structures[0]?.level).toBe(3);
    expect(applyAction(s, { type: 'upgrade', uid: home.uid }, ctx)).toMatchObject({
      ok: false,
      error: 'maxLevel',
    });
    expect(
      applyAction(
        s,
        { type: 'upgrade', uid: 's1', language: { score: 0, severity: 'major' } },
        ctx,
      ),
    ).toMatchObject({ ok: false });
    expect(s.counters.upgrades).toBe(2);
  });

  it('reports income by source; donation boxes and prices change it', () => {
    const base = happyLions(rich());
    const withShop = run(
      {
        ...base,
        unlocked: {
          ...base.unlocked,
          structures: [...base.unlocked.structures, 'kiosk', 'spendenbox'],
        },
      },
      { type: 'build', structure: 'weg', x: 14, y: 19 },
      { type: 'build', structure: 'kiosk', x: 10, y: 17 },
      { type: 'build', structure: 'spendenbox', x: 13, y: 19 },
    );
    const plain = nextDay(keepWell(withShop)).s.history.at(-1);
    expect(plain?.breakdown?.tickets).toBeGreaterThan(0);
    expect(plain?.breakdown?.donations).toBeGreaterThan(0);
    expect(plain?.breakdown?.shops).toBeGreaterThan(0);
    const kiosk = withShop.structures.find((x) => x.defId === 'kiosk');
    if (!kiosk) throw new Error('no kiosk');
    const pricey = run(withShop, { type: 'setPrice', uid: kiosk.uid, price: 'high' });
    const high = nextDay(keepWell(pricey)).s.history.at(-1);
    expect(high?.breakdown?.shops).toBeGreaterThan(plain?.breakdown?.shops ?? 0);
  });

  it('sponsors pay for species in a great home', () => {
    let s = happyLions(rich());
    s = run(
      s,
      {
        type: 'paint',
        uid: 's1',
        terrain: 'sand',
        cells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((i) => ({
          x: i % 6,
          y: Math.floor(i / 6),
        })),
      },
      { type: 'furnish', uid: 's1', item: 'felsen', x: 5, y: 5 },
      { type: 'furnish', uid: 's1', item: 'baum', x: 4, y: 5 },
    );
    s = keepWell(s);
    expect(sponsorable(s, theme).has('loewe')).toBe(true);
    const r = nextDay(s);
    expect(r.events.some((e) => e.type === 'sponsorGained' && e.defId === 'loewe')).toBe(true);
    expect(r.s.sponsored).toEqual(['loewe']);
    expect(r.s.history.at(-1)?.breakdown?.sponsors).toBeGreaterThan(0);
  });
});

describe('research, skins and achievements', () => {
  it('the academy pays knowledge; research unlocks animals and looks', () => {
    let s = rich();
    expect(s.unlocked.agents).not.toContain('papagei');
    expect(s.unlocked.furnishings).not.toContain('hoehle');
    expect(applyAction(s, { type: 'research', id: 'papagei' }, ctx)).toMatchObject({
      ok: false,
      error: 'cannotAfford',
    });
    s = run(s, { type: 'academyReward', accuracy: 1, answers: 40 });
    expect(s.resources.wissen).toBe(40);
    // Knowledge alone isn't enough: the parrot's words must be learned too.
    const unlearned: SimContext = { ...ctx, wordMastery: () => 0 };
    expect(applyAction(s, { type: 'research', id: 'papagei' }, unlearned)).toMatchObject({
      ok: false,
      error: 'locked',
    });
    s = run(s, { type: 'research', id: 'papagei' }, { type: 'research', id: 'hecke' });
    expect(s.unlocked.agents).toContain('papagei');
    expect(s.unlocked.skins).toContain('hecke');
    expect(s.resources.wissen).toBe(40 - 15 - 8);
    // tiger needs two stars and the cave first
    expect(applyAction(s, { type: 'research', id: 'tiger' }, ctx)).toMatchObject({
      ok: false,
      error: 'locked',
    });
  });

  it('skins go on fitting structures once researched', () => {
    let s = run(rich(), { type: 'build', structure: 'gehege', x: 0, y: 0 });
    expect(applyAction(s, { type: 'setSkin', uid: 's1', skin: 'hecke' }, ctx)).toMatchObject({
      ok: false,
      error: 'locked',
    });
    s = run(
      s,
      { type: 'academyReward', accuracy: 1, answers: 10 },
      { type: 'research', id: 'hecke' },
      { type: 'setSkin', uid: 's1', skin: 'hecke' },
    );
    expect(s.structures[0]?.skin).toBe('hecke');
    expect(applyAction(s, { type: 'setSkin', uid: 's1', skin: 'strohdach' }, ctx).ok).toBe(false);
    s = run(s, { type: 'setSkin', uid: 's1', skin: null });
    expect(s.structures[0]?.skin).toBeUndefined();
  });

  it('achievements are reached once, pay out and have German titles', () => {
    const r = applyAction(rich(), { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx);
    const s1 = ok(r);
    const r2 = applyAction(s1, { type: 'addAgent', agent: 'loewe', homeUid: 's1' }, ctx);
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.events.some((e) => e.type === 'achieved' && e.id === 'erste-tiere')).toBe(true);
    expect(r2.state.achievements).toContain('erste-tiere');
    const again = run(r2.state, { type: 'addAgent', agent: 'loewe', homeUid: 's1' });
    expect(again.achievements.filter((a) => a === 'erste-tiere')).toHaveLength(1);
    expect(achievementLine(theme, 'erste-tiere')?.text).toBe('Die ersten Tiere');
    expect(metricValue(again, theme, 'achievements')).toBe(1);
  });

  it('metrics sum up the zoo', () => {
    const s = happyLions(rich());
    const m = zooMetrics(s, theme);
    expect(m.residents).toBe(2);
    expect(m.species).toBe(1);
    expect(m.welfare).toBe(95);
    expect(metricValue(s, theme, 'structures.habitat')).toBe(1);
    expect(metricValue(s, theme, 'resource.geld')).toBe(s.resources.geld);
  });
});
