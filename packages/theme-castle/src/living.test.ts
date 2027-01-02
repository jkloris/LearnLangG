import {
  applyCastleAction,
  cartTurns,
  CastleStateSchema,
  createCastleState,
  keepCityId,
  KEEP_KEY,
  renderTarget,
  sighted,
  soldiers,
  squares,
  type CastleAction,
  type CastleContext,
  type CastleEvent,
  type CastleState,
  type Place,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadCastleTheme } from './index.js';

const { theme, content } = loadCastleTheme();

const ctx: CastleContext = {
  wordMastery: () => 1,
  grammarSkill: () => 1,
  level: 'A2',
  render: (t, b) => renderTarget(theme, t, b),
};

const copy = (s: CastleState): CastleState => JSON.parse(JSON.stringify(s)) as CastleState;

function run(s: CastleState, action: CastleAction): { state: CastleState; events: CastleEvent[] } {
  const r = applyCastleAction(content, s, action, ctx);
  if (!r.ok) throw new Error(`${action.type}: ${r.error}`);
  expect(CastleStateSchema.safeParse(r.state).success).toBe(true);
  return r;
}
const act = (s: CastleState, action: CastleAction): CastleState => run(s, action).state;
const errorOf = (s: CastleState, action: CastleAction): string | undefined => {
  const r = applyCastleAction(content, s, action, ctx);
  return r.ok ? undefined : r.error;
};

function must<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('missing');
  return x;
}

/** End turns with every battle fought out. */
function endTurn(s0: CastleState): { state: CastleState; events: CastleEvent[] } {
  let r = run(s0, { type: 'endTurn' });
  const events = [...r.events];
  while (r.state.battle) {
    if (!r.state.battle.result) r = run(r.state, { type: 'battleFinish' });
    events.push(...r.events);
    r = run(r.state, { type: 'battleClose' });
  }
  return { state: r.state, events };
}

/** A new castle with no raid, and only the places given. */
function quiet(places: (Partial<Place> & Pick<Place, 'kind' | 'at'>)[] = []): CastleState {
  const s = copy(createCastleState(content, ctx, 3));
  const model = must(s.world.places.find((p) => p.kind === 'castle'));
  s.enemies = [];
  s.quietUntil = 999;
  s.world.places = places.map((p, i) => ({
    ...model,
    id: `p${500 + i}`,
    garrison: p.kind === 'castle' || p.kind === 'camp' ? 8 : 0,
    ...p,
  }));
  return s;
}

const WILD = '9,0';
function army(s: CastleState, at = WILD, n = 16): CastleState {
  s.groups = [{ id: 99, at, units: { swordsmen: n }, moved: false }];
  return s;
}

describe('raids from the land around', () => {
  const SEEDS = Array.from({ length: 12 }, (_, i) => 9 + i * 41);

  it('come from the side of a castle or camp, as a rumour first', () => {
    for (const seed of SEEDS) {
      const s = { ...quiet([{ kind: 'castle', at: '12,0' }]), rngState: seed };
      s.quietUntil = 0;
      s.nextRaid = 0;
      const r = endTurn(s);
      const e = must(r.state.enemies[0]);
      expect(Number(e.at.split(',')[0])).toBeGreaterThan(0);
      if (e.vague) {
        expect(e.vague).toContain(1);
        expect(e.text.de).toMatch(/Osten/u);
        expect(e.text.de).not.toMatch(/\d/u);
        expect(sighted(r.state)).not.toContain(e);
      }
    }
  });

  it('are seen exactly once they are close', () => {
    let s: CastleState = quiet([{ kind: 'castle', at: '12,0' }]);
    s.quietUntil = 0;
    s.nextRaid = 0;
    s.groups = [];
    let seen: CastleEvent | undefined;
    for (let i = 0; i < 12 && !seen; i++) {
      const r = endTurn(s);
      s = r.state;
      seen = r.events.find((e) => e.type === 'raidSighted');
      const e = s.enemies[0];
      if (e && !e.vague) expect(e.text.de).toMatch(new RegExp(`${e.initial} Räuber`, 'u'));
    }
    expect(seen).toBeDefined();
  });

  it('grow with the turn, and come in up to three groups', () => {
    const wave = (turn: number): number[] =>
      SEEDS.map((seed) => {
        const s = { ...quiet([{ kind: 'castle', at: '12,0' }]), rngState: seed, turn };
        s.world.places.push({ ...must(s.world.places[0]), id: 'p601', at: '-12,0' });
        s.world.places.push({ ...must(s.world.places[0]), id: 'p602', at: '0,-12' });
        s.quietUntil = 0;
        s.nextRaid = 0;
        const { state } = endTurn(s);
        expect(state.enemies.length).toBeLessThanOrEqual(3);
        return state.enemies.length * 1000 + state.enemies.reduce((n, e) => n + e.strength, 0);
      });
    const size = (xs: number[]): number => xs.reduce((n, x) => n + (x % 1000), 0) / xs.length;
    expect(size(wave(60))).toBeGreaterThan(size(wave(5)) + 3);
    expect(wave(5).every((x) => x < 2000)).toBe(true);
    expect(wave(60).some((x) => x >= 2000)).toBe(true);
  });

  it('may split or turn aside on the way', () => {
    const kinds = new Set<string>();
    // A second city to turn to: a ruin about to be finished.
    const base = army(
      quiet([
        { kind: 'castle', at: '14,0' },
        { kind: 'ruin', at: '0,6', work: 1 },
      ]),
      '0,6',
    );
    const two = endTurn(base).state;
    expect(Object.keys(two.cities).length).toBeGreaterThan(1);
    for (const seed of SEEDS) {
      let s: CastleState = {
        ...copy(two),
        rngState: seed,
        turn: 90,
        quietUntil: 0,
        nextRaid: 0,
        groups: [],
      };
      for (let i = 0; i < 12; i++) {
        const r = endTurn(s);
        for (const e of r.events) kinds.add(e.type);
        s = r.state;
      }
    }
    expect([...kinds]).toEqual(expect.arrayContaining(['raidSplit', 'raidTurned']));
  });
});

describe('castles and ruins change unseen', () => {
  it('castles mend their walls and recruit; the player knows only what was seen', () => {
    let s = quiet([{ kind: 'castle', at: '12,0', garrison: 4, wall: 2 }]);
    must(s.world.places[0]).known = { turn: 1, kind: 'castle', garrison: 4, wall: 2 };
    for (let i = 0; i < 12; i++) s = endTurn(s).state;
    const p = must(s.world.places.find((x) => x.id === 'p500'));
    expect(p.garrison).toBe(7);
    expect(p.wall).toBe(0);
    expect(p.known).toMatchObject({ garrison: 4, wall: 2 });
  });

  it('an empty ruin is taken some day, unless our land is near', () => {
    let s = quiet([
      { kind: 'ruin', at: '12,0' },
      { kind: 'ruin', at: '3,0' },
    ]);
    for (const p of s.world.places) p.known = { turn: 1, kind: 'ruin', garrison: 0, wall: 0 };
    for (let i = 0; i < 90; i++) s = endTurn(s).state;
    const [far, near] = ['p500', 'p501'].map((id) => s.world.places.find((p) => p.id === id));
    expect(far?.kind).not.toBe('ruin');
    expect(far?.known?.kind).toBe('ruin');
    expect(near?.kind).toBe('ruin');
  });
});

describe('an army away from home', () => {
  it('carries food for five turns, then fights worse, then shrinks', () => {
    let s = army(quiet());
    for (let i = 0; i < 5; i++) s = endTurn(s).state;
    expect(s.groups[0]).toMatchObject({ food: 0, units: { swordsmen: 16 } });
    expect(s.groups[0]?.hungry).toBeUndefined();
    s = endTurn(s).state;
    expect(s.groups[0]).toMatchObject({ hungry: 1, units: { swordsmen: 16 } });
    s = endTurn(s).state;
    expect(soldiers(s.groups[0]?.units ?? {})).toBeLessThan(16);
  });

  it('fills up again at home', () => {
    const s = army(quiet(), KEEP_KEY);
    must(s.groups[0]).food = 1;
    expect(endTurn(s).state.groups[0]?.food).toBeUndefined();
  });

  const loaded = (s: CastleState): { s: CastleState; from: string } => {
    const from = must(keepCityId(content, s));
    must(s.cities[from]).goods = { brot: 20, holz: 20, stein: 20 };
    return { s, from };
  };

  it('gets food by cart, later than along a road', () => {
    const { s, from } = loaded(army(quiet()));
    must(s.groups[0]).food = 1;
    const goal = { group: 99 };
    const turns = must(cartTurns(content, s, from, goal));
    expect(turns).toBeGreaterThan(1);
    let now = act(s, { type: 'cart', from, good: 'brot', amount: 10, goal, said: 'ok' });
    expect(now.cities[from]?.goods.brot).toBe(10);
    expect(now.used).toBe(1);
    const events: CastleEvent[] = [];
    for (let i = 0; i < turns; i++) {
      const r = endTurn(now);
      now = r.state;
      events.push(...r.events);
    }
    expect(events.some((e) => e.type === 'cartArrived')).toBe(true);
    expect(now.groups[0]?.hungry).toBeUndefined();
    expect(now.carts).toEqual([]);
  });

  it('loses a cart that passes a castle or raiders', () => {
    const { s, from } = loaded(army(quiet([{ kind: 'camp', at: '5,1' }])));
    let now = act(s, {
      type: 'cart',
      from,
      good: 'brot',
      amount: 10,
      goal: { group: 99 },
      said: 'ok',
    });
    const seen: string[] = [];
    for (let i = 0; i < 8 && now.carts.length > 0; i++) {
      const r = endTurn(now);
      now = r.state;
      seen.push(...r.events.map((e) => e.type));
    }
    expect(seen).toContain('cartRobbed');
  });
});

describe('a ruin held by the army', () => {
  const RUIN = '7,0';
  const held = (): CastleState => {
    const s = army(quiet([{ kind: 'ruin', at: RUIN }]), RUIN);
    must(s.world.places[0]).store = { holz: 12, stein: 15, brot: 30 };
    return s;
  };

  it('is rebuilt in three turns and is then a city of ours', () => {
    let s = held();
    const cities = Object.keys(s.cities).length;
    s = act(s, { type: 'rebuild', place: 'p500', said: 'ok' });
    expect(s.world.places[0]?.store).toMatchObject({ holz: 0, stein: 3 });
    for (let i = 0; i < 2; i++) s = endTurn(s).state;
    expect(s.tiles[RUIN]).toBeUndefined();
    const r = endTurn(s);
    expect(r.events.some((e) => e.type === 'rebuilt')).toBe(true);
    s = r.state;
    expect(s.tiles[RUIN]).toBeDefined();
    expect(s.world.places.some((p) => p.at === RUIN)).toBe(false);
    expect(Object.keys(s.cities)).toHaveLength(cities + 1);
    expect(s.chronicle[0]?.de).toMatch(/wieder auf/u);
    // It lies apart from the rest of the land, and goods reach it only by cart.
    const [from, to] = [must(keepCityId(content, s)), must(Object.keys(s.cities).at(-1))];
    must(s.cities[from]).goods = { brot: 10 };
    const sent = act(s, { type: 'sendGoods', from, to, good: 'brot', amount: 5, said: 'ok' });
    expect(sent.carts).toHaveLength(1);
  });

  it('needs the soldiers and the goods', () => {
    const s = held();
    must(s.world.places[0]).store = { holz: 12 };
    expect(errorOf(s, { type: 'rebuild', place: 'p500', said: 'ok' })).toBe('cannotAfford');
    const empty = held();
    must(empty.groups[0]).at = KEEP_KEY;
    expect(errorOf(empty, { type: 'rebuild', place: 'p500', said: 'ok' })).toBe('notHeld');
  });

  it('the work is lost when the soldiers leave', () => {
    let s = act(held(), { type: 'rebuild', place: 'p500', said: 'ok' });
    s = copy(s);
    must(s.groups[0]).at = KEEP_KEY;
    const r = endTurn(s);
    expect(r.events.some((e) => e.type === 'rebuildLost')).toBe(true);
    expect(r.state.world.places[0]?.work).toBeUndefined();
  });

  it('is defended by them, and lost to raiders once they are gone', () => {
    const raid = (s: CastleState): CastleState => {
      s.enemies = [
        { id: 77, at: '9,0', strength: 8, initial: 8, target: RUIN, text: {}, letter: {} },
      ];
      return s;
    };
    let s = raid(held());
    let fought = false;
    for (let i = 0; i < 4; i++) {
      const r = endTurn(s);
      s = r.state;
      fought ||= r.events.some((e) => e.type === 'battleOver' && e.kind === 'field');
    }
    expect(fought).toBe(true);
    let gone = raid(held());
    gone.groups = [];
    for (let i = 0; i < 4; i++) gone = endTurn(gone).state;
    expect(gone.world.places[0]).toMatchObject({ kind: 'camp', garrison: 8 });
    expect(gone.enemies).toEqual([]);
    expect(squares(RUIN, KEEP_KEY)).toBe(7);
  });
});
