import {
  applyCastleAction,
  createCastleState,
  KEEP_KEY,
  renderTarget,
  SIEGE_PLANS,
  soldiers,
  tacticsFor,
  type CastleAction,
  type CastleContext,
  type CastleEvent,
  type CastleState,
  type DefenceTactic,
  type SaidAs,
  type Siege,
  type SiegePlan,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadCastleTheme } from './index.js';

const { theme, content } = loadCastleTheme();

const ctx: CastleContext = {
  wordMastery: () => 0,
  grammarSkill: () => 0,
  level: 'A2',
  render: (t, b) => renderTarget(theme, t, b),
};

const copy = (s: CastleState): CastleState => JSON.parse(JSON.stringify(s)) as CastleState;

function run(s: CastleState, action: CastleAction): { state: CastleState; events: CastleEvent[] } {
  const r = applyCastleAction(content, s, action, ctx);
  if (!r.ok) throw new Error(`${action.type}: ${r.error}`);
  return r;
}
const act = (s: CastleState, action: CastleAction): CastleState => run(s, action).state;

function must<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('missing');
  return x;
}

const siegeIn = (s: CastleState): Siege => must(s.sieges[0]);

/** A castle whose keep's wall is about to be attacked. */
function besieged(
  units: Record<string, number>,
  raiders: number,
  plan: SiegePlan,
  gap = false,
): CastleState {
  const s = copy(createCastleState(content, ctx, 3));
  const e = must(s.enemies[0]);
  s.groups = [{ id: 99, at: KEEP_KEY, units, moved: false }];
  const keepCity = must(s.cityOf[`${KEEP_KEY}|0`]);
  must(s.cities[keepCity]).goods = { stein: 20, brot: 20 };
  e.strength = e.initial = raiders;
  e.target = KEEP_KEY;
  // A gap siege stands on the empty spot before the city; a wall siege on the wall tile.
  e.at = gap ? '0,-2' : KEEP_KEY;
  s.sieges = [
    {
      enemy: e.id,
      at: e.at,
      ...(gap ? { into: '0,-1' } : {}),
      phase: 'approach',
      plan,
      turns: 0,
      start: raiders,
      log: [],
    },
  ];
  return s;
}

/** Fights a siege to its end with one way of answering; true if the city held. */
function fight(
  s0: CastleState,
  seed: number,
  choose: (x: Siege, open: DefenceTactic[]) => DefenceTactic | undefined,
  said: SaidAs,
): { won: boolean; left: number; turns: number } {
  let s: CastleState = { ...copy(s0), rngState: seed };
  for (let turn = 1; turn <= 30; turn++) {
    const x = siegeIn(s);
    const tactic = choose(x, tacticsFor(content, s, x));
    if (tactic) s = act(s, { type: 'tactic', enemy: x.enemy, tactic, said });
    const r = run(s, { type: 'endTurn' });
    s = r.state;
    const over = r.events.find((e) => e.type === 'battleOver');
    if (over?.type === 'battleOver')
      return {
        won: over.won,
        left: s.groups.reduce((n, g) => n + soldiers(g.units), 0),
        turns: turn,
      };
  }
  throw new Error('the siege never ended');
}

const FITS: Readonly<Record<SiegePlan, DefenceTactic>> = {
  axes: 'mend',
  ladders: 'push',
  ram: 'sally',
  camp: 'sally',
};
const fitting = (x: Siege, open: DefenceTactic[]): DefenceTactic | undefined => {
  const best = x.phase === 'approach' ? 'shoot' : x.phase === 'breach' ? 'hold' : FITS[x.plan];
  return open.includes(best) ? best : open[0];
};
/** Something that is allowed but does not answer the plan. */
const unfitting = (x: Siege, open: DefenceTactic[]): DefenceTactic | undefined => {
  if (x.phase !== 'wall') return undefined;
  const bad = { axes: 'push', ladders: 'sally', ram: 'push', camp: 'push' } as const;
  return open.find((t) => t === bad[x.plan]);
};

describe('a siege', () => {
  it('begins when a raid reaches a defended city, and is fought turn by turn', () => {
    let s = createCastleState(content, ctx, 3);
    s = {
      ...s,
      groups: [{ id: 99, at: KEEP_KEY, units: { swordsmen: 20, archers: 10 }, moved: false }],
    };
    for (let i = 0; i < 30 && s.sieges.length === 0; i++) s = act(s, { type: 'endTurn' });
    const x = siegeIn(s);
    expect(x.phase).toBe('approach');
    expect(s.battle).toBeUndefined();
    const before = must(s.enemies[0]).strength;
    s = act(s, { type: 'tactic', enemy: x.enemy, tactic: 'shoot', said: 'ok' });
    expect(s.used).toBe(0);
    const again = applyCastleAction(
      content,
      s,
      { type: 'tactic', enemy: x.enemy, tactic: 'shoot', said: 'ok' },
      ctx,
    );
    expect(again).toEqual({ ok: false, error: 'busy' });
    const r = run(s, { type: 'endTurn' });
    expect(r.events.some((e) => e.type === 'siegeTurn')).toBe(true);
    expect(r.state.enemies[0]?.strength ?? 0).toBeLessThan(before);
  });

  it('a win pays a reward, a loss lets them loot', () => {
    const s = besieged({ swordsmen: 40, archers: 20 }, 8, 'axes');
    let t = s;
    while (t.sieges.length > 0) t = act(t, { type: 'endTurn' });
    expect(t.rewards).toBe(1);
    expect(t.enemies.some((e) => e.id === siegeIn(s).enemy)).toBe(false);
    let weak = besieged({ swordsmen: 1 }, 30, 'ladders');
    while (weak.sieges.length > 0) weak = act(weak, { type: 'endTurn' });
    expect(weak.rewards).toBe(0);
    expect(weak.quietUntil).toBeGreaterThan(0);
  });

  it('a gap goes straight to the breach, and archers alone cannot hold it', () => {
    const s = act(besieged({ archers: 6 }, 20, 'axes', true), { type: 'endTurn' });
    expect(siegeIn(s).phase).toBe('breach');
    const r = run(s, { type: 'endTurn' });
    expect(r.events).toContainEqual({ type: 'battleOver', kind: 'city', won: false });
  });

  it('a wrong sentence only holds the position', () => {
    const s = besieged({ swordsmen: 10, archers: 10 }, 20, 'axes');
    const wrong = act(s, {
      type: 'tactic',
      enemy: siegeIn(s).enemy,
      tactic: 'shoot',
      said: 'major',
    });
    expect(siegeIn(wrong).order).toEqual({ tactic: 'stand', said: 'major' });
    const a = act(wrong, { type: 'endTurn' });
    const b = act(s, { type: 'endTurn' });
    expect(a.enemies[0]?.strength).toBe(b.enemies[0]?.strength);
  });

  it('ends quietly when the defenders leave: the raiders go on as before', () => {
    const s = besieged({ swordsmen: 5 }, 20, 'axes');
    const empty = { ...s, groups: [] };
    expect(act(empty, { type: 'endTurn' }).sieges).toHaveLength(0);
  });

  it('a camp eats the city’s food, then starves the defenders', () => {
    const s = besieged({ swordsmen: 20 }, 15, 'camp');
    siegeIn(s).phase = 'wall';
    const food = (x: CastleState): number =>
      Object.values(x.cities).reduce(
        (n, c) => n + (c.goods.brot ?? 0) + (c.goods.getreide ?? 0),
        0,
      );
    expect(food(act(s, { type: 'endTurn' }))).toBeLessThan(food(s));
  });
});

describe('the first raid', () => {
  it('can be beaten by the starting army when the orders fit, even with slips', () => {
    for (const plan of ['axes', 'ladders'] as const) {
      const s = besieged(content.pack.startArmy, 8, plan);
      const wins = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(
        (seed) => fight(s, seed * 91, fitting, 'minor').won,
      );
      expect(wins.length, plan).toBeGreaterThanOrEqual(7);
    }
  });
});

describe('tactics decide sieges', () => {
  const SEEDS = Array.from({ length: 30 }, (_, i) => 1000 + i * 77);
  const held = (
    s: CastleState,
    choose: Parameters<typeof fight>[2],
    said: SaidAs,
  ): { won: number; left: number } => {
    const all = SEEDS.map((seed) => fight(s, seed, choose, said));
    return {
      won: all.filter((r) => r.won).length / all.length,
      left: all.reduce((n, r) => n + r.left, 0) / all.length,
    };
  };
  const pc = (r: { won: number; left: number }): string =>
    `${Math.round(r.won * 100)}%/${r.left.toFixed(1)}`;

  for (const plan of SIEGE_PLANS) {
    // Somewhat more raiders than defenders.
    const s = besieged({ swordsmen: 9, archers: 6 }, 19, plan);
    // A camp bites once the food is gone.
    if (plan === 'camp') for (const city of Object.values(s.cities)) city.goods = {};
    const good = held(s, fitting, 'ok');
    const slip = held(s, fitting, 'minor');
    const wrong = held(s, unfitting, 'ok');
    const none = held(s, () => undefined, 'ok');
    it(`${plan}: fitting ${pc(good)}, with slips ${pc(slip)}, unfitting ${pc(wrong)}, none ${pc(none)}`, () => {
      const score = (r: { won: number; left: number }): number => r.won * 15 + r.left;
      expect(score(good)).toBeGreaterThanOrEqual(score(slip));
      // The right tactic said badly beats the wrong one said perfectly.
      expect(score(slip)).toBeGreaterThan(score(wrong));
      expect(score(slip)).toBeGreaterThan(score(none));
    });
  }
});
