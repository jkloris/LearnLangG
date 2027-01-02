import {
  applyCastleAction,
  attacksFor,
  candidates,
  tileFits,
  CastleStateSchema,
  CASTLE_STANCES,
  createCastleState,
  edgeOf,
  groupMovement,
  isStanding,
  KEEP_KEY,
  levelAt,
  neighbour,
  opposite,
  reach,
  renderTarget,
  soldiers,
  squares,
  type Assault,
  type AttackTactic,
  type CastleAction,
  type CastleContext,
  type CastleEvent,
  type CastleState,
  type Place,
  type SaidAs,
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

const SEEDS = Array.from({ length: 12 }, (_, i) => 5 + i * 131);

/** A new castle with one castle three squares east, and nothing else around. */
function facing(over: Partial<Place> = {}, units = { swordsmen: 12, archers: 8 }): CastleState {
  const s = copy(createCastleState(content, ctx, 3));
  const place = must(s.world.places.find((p) => p.kind === 'castle'));
  s.enemies = [];
  s.quietUntil = 999;
  s.world.places = [{ ...place, at: '8,0', garrison: 10, level: 'A2', report: 'a2-gate', ...over }];
  s.groups = [{ id: 99, at: '5,0', units, moved: false, kit: ['ladders', 'ram'] }];
  return s;
}
const castleIn = (s: CastleState): Place => must(s.world.places[0]);
const assaultIn = (s: CastleState): Assault => must(s.assaults[0]);

describe('the world', () => {
  it('puts a first castle within reach, and hides every place in the fog', () => {
    for (const seed of SEEDS) {
      const s = createCastleState(content, ctx, seed);
      expect(CastleStateSchema.safeParse(s).success).toBe(true);
      const first = must(s.world.places.find((p) => p.name === 'eichenau'));
      expect(squares(first.at, KEEP_KEY)).toBeLessThanOrEqual(10);
      expect(s.world.places.every((p) => p.known === undefined)).toBe(true);
      for (const p of s.world.places)
        for (const k of Object.keys(s.tiles)) expect(squares(p.at, k)).toBeGreaterThanOrEqual(5);
    }
  });

  it('grows as soldiers walk: new places only in unexplored squares, harder farther out', () => {
    let s = copy(createCastleState(content, ctx, 11));
    s.enemies = [];
    s.quietUntil = 999;
    s.groups = [{ id: 99, at: KEEP_KEY, units: { swordsmen: 50 }, moved: false }];
    for (let i = 0; i < 20; i++) {
      const g = must(s.groups.find((x) => x.id === 99));
      const before = new Set(s.world.explored);
      const ids = new Set(s.world.places.map((p) => p.id));
      const to = [...reach(content, s, g.at, groupMovement(content, g)).keys()].sort(
        (a, b) => Number(b.split(',')[0]) - Number(a.split(',')[0]),
      )[0];
      s = act(s, { type: 'move', group: 99, to: must(to) });
      for (const p of s.world.places) if (!ids.has(p.id)) expect(before.has(p.at)).toBe(false);
      s = act(s, { type: 'endTurn' });
      if (s.groups.length === 0) break;
    }
    expect(s.world.regions.length).toBeGreaterThan(30);
    expect(s.world.places.length).toBeGreaterThan(8);
    expect(s.world.places.some((p) => p.known !== undefined)).toBe(true);
    for (const p of s.world.places) if (p.name !== 'eichenau') expect(p.level).toBe(levelAt(p.at));
  });

  it('remembers a place as it was last seen', () => {
    let s = facing();
    s = act(s, { type: 'move', group: 99, to: '6,0' });
    expect(castleIn(s).known).toMatchObject({ garrison: 10, turn: s.turn });
    s = copy(s);
    must(s.groups[0]).at = KEEP_KEY;
    castleIn(s).garrison = 15;
    const seen = castleIn(s).known?.turn;
    s = act(s, { type: 'endTurn' });
    expect(castleIn(s).known).toMatchObject({ garrison: 10, turn: seen });
  });

  it('keeps tiles away from standing castles, and matches edges to ruins', () => {
    const s = facing({ at: '2,0' });
    for (const at of candidates(s.tiles)) {
      for (const ty of content.pack.tiles)
        for (let rot = 0; rot < 4; rot++) {
          const face = { type: ty.id, rot, land: 'plains' };
          if (tileFits(content, s, face, at))
            expect(squares(at, '2,0') === 1 && at === '2,0').toBe(false);
          const ruin = {
            ...s,
            world: { ...s.world, places: [{ ...castleIn(s), kind: 'ruin' as const }] },
          };
          if (!tileFits(content, ruin, face, at)) continue;
          for (let d = 0; d < 4; d++)
            if (neighbour(at, d) === '2,0')
              expect(edgeOf(content.tileTypes, face, d)).toBe(
                edgeOf(content.tileTypes, castleIn(s).face, opposite(d)),
              );
        }
    }
    const beside = [0, 1, 2, 3].map((d) => neighbour('2,0', d)).filter((k) => !s.tiles[k]);
    for (const k of beside)
      for (const ty of content.pack.tiles)
        for (let rot = 0; rot < 4; rot++)
          expect(tileFits(content, s, { type: ty.id, rot, land: 'plains' }, k)).toBe(false);
  });
});

describe('an army in the field', () => {
  it('cannot walk through a castle, and a ram slows it', () => {
    const s = facing({ at: '6,0' });
    expect(reach(content, s, '5,0', 9).has('6,0')).toBe(false);
    expect(groupMovement(content, {})).toBeGreaterThan(groupMovement(content, { kit: ['ram'] }));
  });

  it('scouts from two squares away, once per turn until the report is understood', () => {
    const far = applyCastleAction(
      content,
      facing(),
      { type: 'scout', place: castleIn(facing()).id, ok: true },
      ctx,
    );
    expect(far).toEqual({ ok: false, error: 'notScoutable' });
    const s = facing({ at: '7,0' });
    const id = castleIn(s).id;
    const wrong = act(s, { type: 'scout', place: id, ok: false });
    expect(applyCastleAction(content, wrong, { type: 'scout', place: id, ok: true }, ctx)).toEqual({
      ok: false,
      error: 'busy',
    });
    const next = act(act(wrong, { type: 'endTurn' }), { type: 'scout', place: id, ok: true });
    expect(castleIn(next).scouted).toBe(true);
  });

  it('is shot at beside a castle, unless it besieges it', () => {
    const s = facing({ at: '6,0', garrison: 20 });
    const r = run(s, { type: 'endTurn' });
    expect(r.events.some((e) => e.type === 'shotAt')).toBe(true);
    const b = act(s, { type: 'besiege', group: 99, place: castleIn(s).id });
    expect(run(b, { type: 'endTurn' }).events.some((e) => e.type === 'shotAt')).toBe(false);
  });

  it('gets ladders in one of our cities, paid with wood', () => {
    const s = facing();
    must(s.groups[0]).at = KEEP_KEY;
    delete must(s.groups[0]).kit;
    const wood = (x: CastleState): number =>
      Object.values(x.cities).reduce((n, c) => n + (c.goods.holz ?? 0), 0);
    const r = act(s, { type: 'equip', group: 99, kit: 'ladders', said: 'ok' });
    expect(r.groups[0]?.kit).toEqual(['ladders']);
    expect(wood(s) - wood(r)).toBe(6);
  });
});

/** Besieges the castle to the end; returns whether it fell and who is left. */
function besiege(
  s0: CastleState,
  seed: number,
  choose: (x: Assault, open: AttackTactic[]) => AttackTactic | undefined,
  said: SaidAs,
): { won: boolean; left: number; turns: number } {
  const s1 = copy(s0);
  let s: CastleState = { ...s1, rngState: seed };
  const id = castleIn(s).id;
  s = act(s, { type: 'besiege', group: 99, place: id });
  for (let turn = 0; turn < 25 && s.assaults.length > 0; turn++) {
    const x = assaultIn(s);
    const tactic = choose(x, attacksFor(content, s, x));
    if (tactic) s = act(s, { type: 'assault', place: id, tactic, said });
    s = act(s, { type: 'endTurn' });
  }
  const left = s.groups.reduce((n, g) => n + soldiers(g.units), 0);
  return { won: !isStanding(castleIn(s)), left, turns: s.turn - s0.turn };
}

const FITS: Readonly<Record<(typeof CASTLE_STANCES)[number], AttackTactic>> = {
  arrows: 'cover',
  mending: 'climb',
  tired: 'climb',
  hungry: 'starve',
};
const fitting = (x: Assault, open: AttackTactic[]): AttackTactic | undefined => {
  const best = x.phase === 'approach' ? 'advance' : x.phase === 'breach' ? 'storm' : FITS[x.stance];
  return open.includes(best) ? best : open[0];
};

describe('taking a castle', () => {
  it('leaves a ruin, spoils and a reward', () => {
    let s = facing({ at: '6,0', garrison: 4 }, { swordsmen: 40, archers: 20 });
    const gold = s.treasury.gold ?? 0;
    s = act(s, { type: 'besiege', group: 99, place: castleIn(s).id });
    for (let i = 0; i < 20 && s.assaults.length > 0; i++) {
      const x = assaultIn(s);
      const tactic = must(fitting(x, attacksFor(content, s, x)));
      s = act(s, { type: 'assault', place: x.place, tactic, said: 'ok' });
      s = act(s, { type: 'endTurn' });
    }
    expect(castleIn(s).kind).toBe('ruin');
    expect(s.rewards).toBe(1);
    expect(s.treasury.gold).toBeGreaterThan(gold);
    expect(s.chronicle.some((c) => (c.de ?? '').includes('eroberten wir'))).toBe(true);
    expect(act(s, { type: 'move', group: 99, to: '6,0' }).groups[0]?.at).toBe('6,0');
  });

  it('a wrong sentence keeps the army where it is', () => {
    let s = facing({ at: '6,0' });
    s = act(s, { type: 'besiege', group: 99, place: castleIn(s).id });
    s = act(s, { type: 'assault', place: castleIn(s).id, tactic: 'advance', said: 'major' });
    expect(assaultIn(act(s, { type: 'endTurn' })).phase).toBe('approach');
  });

  it('can be broken off at any turn', () => {
    let s = facing({ at: '6,0' });
    s = act(s, { type: 'besiege', group: 99, place: castleIn(s).id });
    expect(act(s, { type: 'retreat', place: castleIn(s).id }).assaults).toEqual([]);
    expect(act(s, { type: 'move', group: 99, to: '4,0' }).assaults).toEqual([]);
  });

  const rate = (
    s: CastleState,
    choose: Parameters<typeof besiege>[2],
    said: SaidAs,
  ): { won: number; left: number; turns: number } => {
    const all = SEEDS.flatMap((x) => [x, x * 7 + 1]).map((seed) => besiege(s, seed, choose, said));
    return {
      won: all.filter((r) => r.won).length / all.length,
      left: all.reduce((n, r) => n + r.left, 0) / all.length,
      turns: all.reduce((n, r) => n + r.turns, 0) / all.length,
    };
  };
  const pc = (r: { won: number; left: number; turns: number }): string =>
    `${Math.round(r.won * 100)}%/${r.left.toFixed(1)}/${r.turns.toFixed(0)}t`;
  const only =
    (t: AttackTactic) =>
    (x: Assault, open: AttackTactic[]): AttackTactic | undefined =>
      x.phase === 'wall' && open.includes(t) ? t : fitting({ ...x, stance: 'arrows' }, open);

  for (const [level, garrison] of [
    ['A2', 10],
    ['B1', 16],
    ['B2', 24],
  ] as const) {
    const units = { swordsmen: Math.round(garrison * 1), archers: Math.round(garrison * 0.6) };
    const s = facing({ at: '6,0', garrison, level, report: `${level.toLowerCase()}-night` }, units);
    const good = rate(s, fitting, 'ok');
    const slip = rate(s, fitting, 'minor');
    const all = (['climb', 'ram', 'batter', 'starve'] as const).map(
      (t) => `${t} ${pc(rate(s, only(t), 'ok'))}`,
    );
    it(`castle ${level}: fitting ${pc(good)}, with slips ${pc(slip)}; only ${all.join(', ')}`, () => {
      // An army of 1.6 per defender that reads the reports takes the castle.
      expect(good.won).toBeGreaterThanOrEqual(0.8);
      expect(slip.won).toBeGreaterThanOrEqual(0.6);
    });
  }
});
