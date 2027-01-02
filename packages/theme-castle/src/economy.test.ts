import {
  applyCastleAction,
  analysisOf,
  CastleGame,
  cityFood,
  createCastleState,
  income,
  InMemoryAnswerLog,
  joined,
  KEEP_KEY,
  lotPrice,
  ManualClock,
  plotsAt,
  renderTarget,
  wearStep,
  type CastleAction,
  type CastleContext,
  type CastleState,
  type City,
  type PlacedBuilding,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadCastleTheme } from './index.js';

const { theme, content } = loadCastleTheme();

const ctx: CastleContext = {
  wordMastery: () => 1,
  grammarSkill: () => 1,
  level: 'B1',
  render: (t, b) => renderTarget(theme, t, b),
};

function act(s: CastleState, action: CastleAction): CastleState {
  const r = applyCastleAction(content, s, action, ctx);
  if (!r.ok) throw new Error(`${action.type}: ${r.error}`);
  return r.state;
}
const errorOf = (s: CastleState, action: CastleAction): string | undefined => {
  const r = applyCastleAction(content, s, action, ctx);
  return r.ok ? undefined : r.error;
};

/**
 * The keep's closed city of two tiles (its plots full of `city` buildings)
 * with a road east to a forest, a field, a hill and a second, open city.
 */
function town(city: readonly string[] = [], producers: Record<string, string> = {}): CastleState {
  const base = createCastleState(content, ctx, 3);
  const tile = (type: string, rot: number, land: string) => ({
    type,
    rot,
    land,
    wall: 0,
    buildings: {} as Record<string, PlacedBuilding>,
  });
  const s: CastleState = {
    ...base,
    enemies: [],
    groups: [],
    quietUntil: 999,
    tiles: {
      [KEEP_KEY]: tile('start', 0, 'hills'),
      '0,-1': tile('cap', 2, 'hills'),
      '1,0': tile('road', 1, 'forest'),
      '2,0': tile('road', 1, 'plains'),
      '3,0': tile('road', 1, 'hills'),
      '4,0': tile('cap-road', 0, 'plains'),
      '-1,0': tile('mon-road', 3, 'hills'),
    },
    cityOf: {},
    cities: {},
  };
  // Any action syncs nothing by itself, so give every city its id here.
  const a = analysisOf(content, s);
  let n = 1;
  for (const f of a.features) {
    if (f.kind !== 'C') continue;
    const id = `c${f.tiles.has(KEEP_KEY) ? 0 : n++}`;
    s.cities[id] = { id, founded: id === 'c0' ? 0 : n, goods: {} };
    for (const node of f.nodes) s.cityOf[node] = id;
  }
  const free = [KEEP_KEY, '0,-1'].flatMap((k) =>
    plotsAt(content, s, k, a)
      .filter((p) => p.kind === 'city')
      .map((p) => ({ k, id: p.id })),
  );
  city.forEach((id, i) => {
    const spot = free[i];
    const t = spot && s.tiles[spot.k];
    if (!t) throw new Error('no free plot');
    t.buildings[spot.id] = { id };
  });
  for (const [k, id] of Object.entries(producers)) {
    const t = s.tiles[k];
    if (t) t.buildings[landPlot(s, k)] = { id };
  }
  return s;
}

function must<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('missing');
  return x;
}
const copy = (s: CastleState): CastleState => JSON.parse(JSON.stringify(s)) as CastleState;
/** The first city with these goods in store. */
const stocked = (s: CastleState, goods: Record<string, number>): City => ({
  ...must(s.cities.c0),
  goods,
});

const landPlot = (s: CastleState, k: string): string => {
  const p = plotsAt(content, s, k, analysisOf(content, s)).find((x) => x.kind === 'land');
  if (!p) throw new Error(`no land plot at ${k}`);
  return p.id;
};
const goods = (s: CastleState, id = 'c0'): Record<string, number> => s.cities[id]?.goods ?? {};

describe('food', () => {
  it('the first three buildings eat nothing, so a small city never stops', () => {
    const s = town(['bognerei', 'kaserne'], { '1,0': 'holzfaeller' });
    const food = cityFood(content, s).find((f) => f.city === 'c0');
    expect(food?.eaters).toHaveLength(3);
    expect(food?.need).toBe(0);
    income(content, s);
    expect(s.cities.c0?.hungry).toBeUndefined();
    expect(goods(s).holz).toBe(1); // 2 cut, 1 made into a bow
  });

  it('a bigger city eats; without food all but one building stop, and pausing helps', () => {
    const s = town(['bognerei', 'kaserne', 'waffenschmiede'], {
      '1,0': 'holzfaeller',
      '2,0': 'bauernhof',
    });
    const fed = copy(s);
    fed.cities.c0 = stocked(fed, { brot: 5 });
    income(content, fed);
    expect(goods(fed).brot).toBe(4);
    expect(goods(fed).bogen).toBe(1);

    const hungry = copy(s);
    const flows = income(content, hungry);
    expect(flows).toContainEqual(expect.objectContaining({ kind: 'starved', count: 4 }));
    // The farm is the one that works on, so the city has food next turn.
    expect(goods(hungry)).toEqual({ getreide: 2 });
    expect(hungry.cities.c0?.hungry).toBe(`2,0|${landPlot(s, '2,0')}`);
    income(content, hungry);
    expect(hungry.cities.c0?.hungry).toBeUndefined();
    expect(goods(hungry).holz).toBe(1);

    let paused = s;
    const smiths = Object.entries(s.tiles).flatMap(([at, t]) =>
      Object.entries(t.buildings)
        .filter(([, b]) => b.id === 'waffenschmiede' || b.id === 'kaserne')
        .map(([plot]) => ({ at, plot })),
    );
    for (const x of smiths) paused = act(paused, { type: 'pause', ...x, off: true });
    income(content, paused);
    expect(paused.cities.c0?.hungry).toBeUndefined();
    expect(goods(paused).bogen).toBe(1);
  });

  it('works on with the building the player marked', () => {
    const s = town(['bognerei', 'kaserne', 'waffenschmiede'], {
      '1,0': 'holzfaeller',
      '2,0': 'bauernhof',
    });
    const marked = act(s, { type: 'vital', at: '1,0', plot: landPlot(s, '1,0') });
    income(content, marked);
    expect(goods(marked)).toEqual({ holz: 2 });
  });

  it('soldiers can’t be recruited in a city without food', () => {
    const s = town(['kaserne', 'bognerei', 'bognerei', 'waffenschmiede', 'waffenschmiede']);
    s.treasury.gold = 50;
    s.cities.c0 = stocked(s, { schwert: 20 });
    const recruit: CastleAction = { type: 'recruit', at: KEEP_KEY, unit: 'swordsmen', said: 'ok' };
    expect(errorOf(s, recruit)).toBeUndefined();
    const bows = Object.entries(s.tiles).flatMap(([at, t]) =>
      Object.entries(t.buildings)
        .filter(([, b]) => b.id === 'bognerei')
        .map(([plot]) => ({ at, plot })),
    )[0];
    const hungry = act(s, { type: 'vital', ...must(bows) });
    income(content, hungry);
    expect(errorOf(hungry, recruit)).toBe('noBarracks');
  });
});

describe('land', () => {
  it('a field works until it needs ploughing, said in German', () => {
    let s = town([], { '2,0': 'bauernhof' });
    for (let i = 0; i < 12; i++) income(content, s);
    expect(wearStep(content, must(s.tiles['2,0']))).toBe(3);
    expect(goods(s).getreide).toBe(2 * 8);
    expect(act(s, { type: 'plough', at: '2,0', said: 'major' }).tiles['2,0']?.wear).toBe(8);
    s = act(s, { type: 'plough', at: '2,0', said: 'ok' });
    expect(s.used).toBe(0);
    income(content, s);
    expect(goods(s).getreide).toBe(2 * 9);
  });

  it('a forest is used up, rests, and grows back by itself', () => {
    const s = town([], { '1,0': 'holzfaeller' });
    for (let i = 0; i < 15; i++) income(content, s);
    const plot = landPlot(s, '1,0');
    expect(s.tiles['1,0']?.buildings[plot]?.rest).toBe(true);
    s.cities.c0 = stocked(s, {});
    for (let i = 0; i < 5; i++) income(content, s);
    expect(goods(s).holz).toBeUndefined();
    expect(s.tiles['1,0']?.wear).toBe(25);
    for (let i = 0; i < 12; i++) income(content, s);
    expect(s.tiles['1,0']?.buildings[plot]?.rest).toBeUndefined();
    expect(goods(s).holz).toBeGreaterThan(0);
  });

  it('a hill ends for good: the quarry goes and a workshop can stand there', () => {
    let s = town([], { '3,0': 'steinbruch' });
    const plot = landPlot(s, '3,0');
    expect(errorOf(s, { type: 'clear', at: '3,0', plot })).toBe('notEmpty');
    for (let i = 0; i < 25; i++) income(content, s);
    expect(s.cities.c1?.goods.stein ?? goods(s).stein).toBe(30); // the store's limit
    s = act(s, { type: 'clear', at: '3,0', plot });
    for (const city of Object.values(s.cities)) city.goods = { holz: 20, stein: 20 };
    const build = (building: string): CastleAction => ({
      type: 'build',
      at: '3,0',
      plot,
      building,
      said: 'ok',
    });
    expect(errorOf(s, build('steinbruch'))).toBe('wrongLand');
    expect(errorOf(s, build('kaserne'))).toBe('wrongLand');
    s = act(s, build('bognerei'));
    income(content, s);
    expect(Object.values(s.cities).some((x) => x.goods.bogen === 1)).toBe(true);
  });
});

describe('levels', () => {
  it('cost goods and an action, and make a building do more', () => {
    let s = town([], { '1,0': 'holzfaeller' });
    const plot = landPlot(s, '1,0');
    const up: CastleAction = { type: 'upgrade', at: '1,0', plot, said: 'ok' };
    expect(errorOf(s, up)).toBe('cannotAfford');
    for (const city of Object.values(s.cities)) city.goods = { holz: 20, stein: 30, eisen: 10 };
    s = act(s, up);
    expect(s.used).toBe(1);
    expect(s.tiles['1,0']?.buildings[plot]?.level).toBe(2);
    const before = goods(s).holz ?? 0;
    income(content, s);
    expect(goods(s).holz).toBe(before + 4);
    s = act(s, { type: 'upgrade', at: '1,0', plot, said: 'minor' });
    expect(errorOf(s, up)).toBe('busy');
    s = act(s, { type: 'endTurn' });
    expect(s.tiles['1,0']?.buildings[plot]?.level).toBe(3);
    expect(errorOf(s, up)).toBe('topLevel');
  });
});

describe('the market', () => {
  const rich = (): CastleState => {
    const s = town(['marktplatz']);
    s.cities.c0 = stocked(s, { stein: 30 });
    s.treasury.gold = 100;
    return s;
  };
  const price = (s: CastleState, sell: boolean): number =>
    lotPrice(content, s, 'c0', 'stein', sell, analysisOf(content, s)) ?? 0;

  it('needs a market, makes no gold by itself, and pays less for each lot', () => {
    expect(errorOf(town(), { type: 'trade', city: 'c0', good: 'stein', sell: true })).toBe(
      'noMarket',
    );
    let s = rich();
    const idle = copy(s);
    expect(income(content, idle).some((f) => f.kind === 'market')).toBe(false);
    const prices: number[] = [];
    for (let i = 0; i < 4; i++) {
      prices.push(price(s, true));
      s = act(s, { type: 'trade', city: 'c0', good: 'stein', sell: true });
    }
    expect(prices).toEqual([5, 4, 3, 2]);
    expect(goods(s).stein).toBe(10);
    expect(s.treasury.gold).toBe(100 + 14);
    for (let i = 0; i < 8; i++) s = act({ ...s, quietUntil: 999 }, { type: 'endTurn' });
    expect(price(s, true)).toBe(5);
  });

  it('a trade town gets better prices, and buying back never earns', () => {
    const s = rich();
    const town2 = { ...s, cities: { ...s.cities, c0: { ...must(s.cities.c0), role: 'trade' } } };
    expect(price(town2, true)).toBeGreaterThan(price(s, true));
    for (const start of [s, town2]) {
      for (const moved of [-4, -1, 0, 2, 5]) {
        let x: CastleState = { ...start, market: { stein: moved } };
        const gold = x.treasury.gold ?? 0;
        x = act(x, { type: 'trade', city: 'c0', good: 'stein', sell: false });
        x = act(x, { type: 'trade', city: 'c0', good: 'stein', sell: true });
        expect(x.treasury.gold).toBeLessThan(gold);
      }
    }
  });
});

describe('sending goods', () => {
  it('goes along a road for one action; a slip arrives when the turn ends', () => {
    const s = town();
    const other = Object.keys(s.cities).find(
      (id) => id !== 'c0' && joined(content, s, 'c0', id, analysisOf(content, s)),
    );
    if (other === undefined) throw new Error('no joined city');
    s.cities.c0 = stocked(s, { brot: 10 });
    const send = (said: 'ok' | 'minor' | 'major', amount = 8): CastleAction => ({
      type: 'sendGoods',
      from: 'c0',
      to: other,
      good: 'brot',
      amount,
      said,
    });
    const now = act(s, send('ok'));
    expect(now.cities[other]?.goods.brot).toBe(8);
    expect(now.used).toBe(1);
    const later = act(s, send('minor'));
    expect(later.cities[other]?.goods.brot ?? 0).toBe(0);
    expect(goods(later).brot).toBe(2);
    expect(act(later, { type: 'endTurn' }).cities[other]?.goods.brot).toBe(8);
    expect(act(s, send('major')).used).toBe(0);
    expect(errorOf(s, send('ok', 11))).toBe('notEnough');
    const cut = copy(s);
    delete cut.tiles['2,0'];
    // No road: a cart crosses the land, and arrives some turns later.
    const sent = act(cut, send('ok'));
    expect(sent.carts).toHaveLength(1);
    expect(sent.cities[other]?.goods.brot ?? 0).toBe(0);
  });

  it('asks and answers with the amount in words', () => {
    const game = CastleGame.fromRecords(
      {
        theme,
        content,
        clock: new ManualClock(Date.UTC(2026, 0, 1)),
        log: new InMemoryAnswerLog(),
        seed: 1,
      },
      [],
    );
    const sentence = (kind: 'ask' | 'send', good: string, amount: number): string =>
      (game.orderPlan(kind, { goods: { good, amount } }).exercise.solution as { sentence: string })
        .sentence;
    expect(sentence('ask', 'brot', 10)).toBe('Wir brauchen zehn Brote.');
    expect(sentence('send', 'brot', 8)).toBe('Wir schicken euch acht Brote.');
    expect(sentence('ask', 'mehl', 21)).toBe('Wir brauchen einundzwanzig Säcke Mehl.');
  });
});
