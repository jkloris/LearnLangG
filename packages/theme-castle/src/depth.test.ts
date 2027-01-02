import {
  applyCastleAction,
  candidates,
  CastleStateSchema,
  createCastleState,
  drawTile,
  createRng,
  edgeOf,
  fullGarrison,
  KEEP_KEY,
  neighbour,
  offerOf,
  opposite,
  renderTarget,
  scrollOf,
  spawnRaids,
  squares,
  storageOf,
  analysisOf,
  tileFits,
  villageCity,
  wallState,
  type CastleAction,
  type CastleContext,
  type CastleDraft,
  type CastleEvent,
  type CastleState,
  type Place,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadCastleTheme } from './index.js';

const { theme, content } = loadCastleTheme();

const ctxAt = (level: CastleContext['level']): CastleContext => ({
  wordMastery: () => 1,
  grammarSkill: () => 1,
  level,
  render: (t, b) => renderTarget(theme, t, b),
});
const copy = (s: CastleState): CastleState => JSON.parse(JSON.stringify(s)) as CastleState;
const base = createCastleState(content, ctxAt('A2'), 3);

function must<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('missing');
  return x;
}

function attempt(s: CastleState, action: CastleAction, level: CastleContext['level'] = 'B2') {
  const r = applyCastleAction(content, s, action, ctxAt(level));
  if (r.ok) expect(CastleStateSchema.safeParse(r.state).success).toBe(true);
  return r;
}
function run(
  s: CastleState,
  action: CastleAction,
  level?: CastleContext['level'],
): { state: CastleState; events: CastleEvent[] } {
  const r = attempt(s, action, level);
  if (!r.ok) throw new Error(`${action.type}: ${r.error}`);
  return r;
}
const errorOf = (
  s: CastleState,
  action: CastleAction,
  level?: CastleContext['level'],
): string | undefined => {
  const r = attempt(s, action, level);
  return r.ok ? undefined : r.error;
};

/** A castle with no raid and only the places given. */
function quiet(places: (Partial<Place> & Pick<Place, 'kind' | 'at'>)[] = []): CastleState {
  const s = copy(base);
  const model = must(s.world.places.find((p) => p.kind === 'castle'));
  s.enemies = [];
  s.quietUntil = 999;
  s.world.places = places.map((p, i) => ({ ...model, id: `p${501 + i}`, garrison: 8, ...p }));
  return s;
}

describe('eras', () => {
  const rich = (levels: number): CastleState => {
    const s = quiet();
    s.treasury = { gold: 500, wissen: 99 };
    const keep = must(s.tiles[KEEP_KEY]);
    // Levels are counted wherever they stand.
    for (let i = 0; i < levels; i++) keep.buildings[`x${i}`] = { id: 'lager', level: 2 };
    return s;
  };

  it('need the level, building levels and the price', () => {
    const step: CastleAction = { type: 'advanceEra' };
    expect(errorOf(rich(6), step, 'A2')).toBe('locked');
    expect(errorOf(rich(5), step, 'B1')).toBe('fewUpgrades');
    expect(errorOf({ ...rich(6), treasury: { gold: 5, wissen: 99 } }, step, 'B1')).toBe(
      'cannotAfford',
    );
    const { state } = run(rich(6), step, 'B1');
    expect(state.era).toBe(1);
    expect(state.treasury).toEqual({ gold: 440, wissen: 89 });
    // The measured level may sink again: the era stays.
    expect(run(state, { type: 'endTurn' }, 'A2').state.era).toBe(1);
  });

  it('raise storage, and bring castles that follow eight turns later', () => {
    let s = rich(6);
    const city = must(Object.keys(s.cities)[0]);
    const room = (x: CastleState): number => storageOf(content, x, city, analysisOf(content, x));
    const before = room(s);
    s = run(s, { type: 'advanceEra' }, 'B1').state;
    expect(room(s)).toBe(before + 10);
    const far = { kind: 'castle', at: '12,0', level: 'B1' } as const;
    const turns: number[] = [];
    const before8 = fullGarrison(content, { ...s, turn: 50, eraTurns: [] }, far);
    expect(fullGarrison(content, { ...s, turn: 50 }, far)).toBeGreaterThan(before8);
    for (let i = 1; i <= 9; i++) {
      const r = run(s, { type: 'endTurn' });
      s = r.state;
      if (r.events.some((e) => e.type === 'foesFollow')) turns.push(i);
    }
    expect(turns).toEqual([8]);
  });

  it('bring stone tiles, more of them on bigger maps', () => {
    const share = (era: number, size: number): number => {
      const s = quiet();
      s.era = era;
      const face = { type: 'plain', rot: 0, land: 'plains', wall: 0, buildings: {} };
      for (let i = 0; i < size; i++) s.tiles[`${i},30`] = face;
      const d: CastleDraft = { s, c: content, ctx: ctxAt('B2'), rng: createRng(7), events: [] };
      let stone = 0;
      for (let i = 0; i < 300; i++) if (content.tileType(drawTile(d).type)?.stone) stone++;
      return stone / 300;
    };
    expect(share(0, 60)).toBe(0);
    expect(share(1, 10)).toBeGreaterThan(0);
    expect(share(1, 60)).toBeGreaterThan(share(1, 10) + 0.05);
  });

  it('give walls that stand one blow longer', () => {
    const s = quiet();
    const tile = (type: string) => ({ type, rot: 0, land: 'plains', wall: 1, buildings: {} });
    s.tiles['20,0'] = tile('stone-gate');
    s.tiles['24,0'] = tile('cap-road');
    const a = analysisOf(content, s);
    expect(wallState(content, s, '20,0', a)).toBe(0);
    expect(wallState(content, s, '24,0', a)).toBe(1);
  });
});

/** A village whose road meets one of ours, which leads to the keep's city. */
function neighbours(): CastleState {
  const s = quiet();
  for (const k of candidates(s.tiles)) {
    for (let rot = 0; rot < 4; rot++) {
      const face = { type: 'road', rot, land: 'plains' };
      if (!tileFits(content, s, face, k)) continue;
      for (let d = 0; d < 4; d++) {
        const our = s.tiles[neighbour(k, d)];
        if (!our || edgeOf(content.tileTypes, face, d) !== 'R') continue;
        const model = must(base.world.places[0]);
        s.world.places = [
          { ...model, id: 'p501', kind: 'village', at: k, level: 'A2', garrison: 0, face },
        ];
        if (
          edgeOf(content.tileTypes, our, opposite(d)) === 'R' &&
          villageCity(content, s, must(s.world.places[0])) !== undefined
        )
          return s;
      }
    }
  }
  throw new Error('no road leads anywhere');
}

describe('villages', () => {
  it('talk only once a road joins them', () => {
    const lonely = quiet([
      { kind: 'village', at: '9,9', garrison: 0, face: { type: 'road', rot: 0, land: 'plains' } },
    ]);
    expect(errorOf(lonely, { type: 'talk', place: 'p501', score: 1 })).toBe('noRoad');
    expect(errorOf(neighbours(), { type: 'talk', place: 'p501', score: 1 })).toBeUndefined();
  });

  it('open their trade after a good talk; after a bad one they try again next turn', () => {
    const bad = run(neighbours(), { type: 'talk', place: 'p501', score: 1 / 3 }).state;
    expect(bad.world.places[0]?.offer).toBeUndefined();
    expect(errorOf(bad, { type: 'talk', place: 'p501', score: 1 })).toBe('busy');
    const next = run(bad, { type: 'endTurn' }).state;
    const good = run(next, { type: 'talk', place: 'p501', score: 2 / 3 }).state;
    expect(good.used).toBe(0);
    expect(offerOf(content, must(good.world.places[0]))).toBeDefined();
  });

  it('swap goods once a turn', () => {
    let s = run(neighbours(), { type: 'talk', place: 'p501', score: 1 }).state;
    const p = must(s.world.places[0]);
    p.offer = 'brot-eisen';
    const city = must(villageCity(content, s, p));
    must(s.cities[city]).goods = { brot: 7, eisen: 1 };
    s = run(s, { type: 'barter', place: 'p501' }).state;
    expect(s.cities[city]?.goods).toEqual({ brot: 1, eisen: 5 });
    expect(errorOf(s, { type: 'barter', place: 'p501' })).toBe('busy');
    s = run(s, { type: 'endTurn' }).state;
    must(s.cities[city]).goods = { brot: 2 };
    expect(errorOf(s, { type: 'barter', place: 'p501' })).toBe('notEnough');
  });
});

describe('texts in ruins', () => {
  /** A ruin held by our soldiers, with the text wanted. */
  const ruinWith = (want: 'clue' | 'goods'): CastleState => {
    for (let n = 501; n < 520; n++) {
      const s = quiet([
        { kind: 'ruin', at: '9,0', level: 'A2', garrison: 0, id: `p${n}` },
        { kind: 'village', at: '14,0', garrison: 0, id: 'p601' },
        { kind: 'castle', at: '20,0', id: 'p602' },
      ]);
      for (const p of s.world.places.slice(1)) delete p.known;
      s.groups = [{ id: 99, at: '9,0', units: { swordsmen: 9 }, moved: false }];
      if (must(scrollOf(content, must(s.world.places[0]))).clue === (want === 'clue')) return s;
    }
    throw new Error('no such text');
  };
  const search = (s: CastleState, ok: boolean): CastleAction => ({
    type: 'search',
    place: must(s.world.places[0]).id,
    ok,
  });

  it('give what they tell of, once, to soldiers standing there', () => {
    const s = ruinWith('goods');
    expect(errorOf({ ...s, groups: [] }, search(s, true))).toBe('notHeld');
    const r = run(s, search(s, true));
    const found = r.events.find((e) => e.type === 'searched');
    expect(Object.keys(must(found).gives)).not.toHaveLength(0);
    expect(r.state.treasury).not.toEqual(s.treasury);
    expect(errorOf(r.state, search(s, true))).toBe('busy');
  });

  it('misread, can be read again next turn', () => {
    const s = ruinWith('goods');
    const once = run(s, search(s, false)).state;
    expect(once.treasury).toEqual(s.treasury);
    expect(errorOf(once, search(s, true))).toBe('busy');
    expect(errorOf(run(once, { type: 'endTurn' }).state, search(s, true))).toBeUndefined();
  });

  it('may lead to a castle nobody has seen', () => {
    const s = ruinWith('clue');
    const r = run(s, search(s, true));
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'searched', clue: 'p602' }));
    expect(r.state.world.places.find((p) => p.id === 'p602')?.known?.kind).toBe('castle');
    expect(r.state.world.places.find((p) => p.id === 'p601')?.known).toBeUndefined();
  });
});

describe('bandit camps', () => {
  it('send smaller raids than castles, from where they are', () => {
    const raid = (places: CastleState['world']['places']): number => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = { ...quiet(), rngState: seed, turn: 12 };
        s.world.places = places;
        const d: CastleDraft = {
          s,
          c: content,
          ctx: ctxAt('A2'),
          rng: createRng(seed),
          events: [],
        };
        spawnRaids(d);
        n += s.enemies.reduce((m, e) => m + e.strength, 0) / 20;
      }
      return n;
    };
    const camp = quiet([{ kind: 'camp', at: '10,0' }]).world.places;
    const castle = quiet([{ kind: 'castle', at: '10,0' }]).world.places;
    expect(raid(camp)).toBeLessThan(raid(castle) * 0.75);
    const s = quiet([{ kind: 'camp', at: '10,0' }]);
    spawnRaids({ s, c: content, ctx: ctxAt('A2'), rng: createRng(4), events: [] });
    expect(squares(must(s.enemies[0]).at, '10,0')).toBeLessThan(10);
  });
});
