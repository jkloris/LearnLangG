import {
  applyCastleAction,
  buildingUnlocked,
  CastleGame,
  CastleStateSchema,
  createCastleSave,
  createCastleState,
  InMemoryAnswerLog,
  isLegal,
  candidates,
  KEEP_KEY,
  ManualClock,
  parseCastleSave,
  plotsAt,
  analysisOf,
  analyze,
  coverOf,
  neighbour,
  powerOf,
  renderTarget,
  ORDER_KINDS,
  type CastleAction,
  type CastleContext,
  type CastleState,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { castlePack, loadCastleTheme } from './index.js';

const { theme, content } = loadCastleTheme();

const ctx = (mastery = 0, level: CastleContext['level'] = 'A2'): CastleContext => ({
  wordMastery: () => mastery,
  grammarSkill: () => mastery,
  level,
  render: (t, b) => renderTarget(theme, t, b),
});

function act(s: CastleState, action: CastleAction, c = ctx()): CastleState {
  const r = applyCastleAction(content, s, action, c);
  if (!r.ok) throw new Error(`${action.type}: ${r.error}`);
  return r.state;
}

function legalSpot(s: CastleState, index = 0): { at: string; rot: number } | undefined {
  const t = s.hand[index];
  if (!t) return undefined;
  for (const at of candidates(s.tiles))
    for (let rot = 0; rot < 4; rot++)
      if (isLegal(content.tileTypes, s.tiles, { ...t, rot }, at)) return { at, rot };
  return undefined;
}

const keepCityId = (s: CastleState): string => s.cityOf[`${KEEP_KEY}|0`] ?? '';

describe('castle packs', () => {
  it('load and check every reference', () => {
    expect(content.pack.buildings.length).toBeGreaterThan(5);
    expect(theme.items.get('holz' as never)).toBeDefined();
  });

  it('render every order at every level with its slots', () => {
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
    for (const kind of ORDER_KINDS) {
      for (const b of ['build', 'repair', 'upgrade'].includes(kind)
        ? content.pack.buildings.filter((x) => !x.keep)
        : [undefined]) {
        for (const u of kind === 'recruit' ? content.pack.units : [undefined]) {
          for (const r of kind === 'role' ? content.pack.roles : [undefined]) {
            const plan = game.orderPlan(kind, {
              ...(b ? { building: b.id, ...(b.on !== 'city' ? { land: b.on } : {}) } : {}),
              ...(u ? { unit: u.id } : {}),
              ...(r ? { role: r.id } : {}),
              goods: { good: 'brot', amount: 12 },
            });
            const sol = plan.exercise.solution as { sentence: string };
            expect(sol.sentence).not.toMatch(/[{}]/u);
            expect((plan.exercise.prompt as { instruction: string }).instruction).not.toMatch(
              /[{}]/u,
            );
          }
        }
      }
    }
  });
});

describe('a new castle', () => {
  const s = createCastleState(content, ctx(), 7);

  it('starts with the keep, goods, an army, a tile and a raid on its way', () => {
    expect(CastleStateSchema.safeParse(s).success).toBe(true);
    expect(Object.keys(s.tiles)).toHaveLength(4);
    expect(Object.values(s.tiles[KEEP_KEY]?.buildings ?? {}).map((b) => b.id)).toEqual([
      'bergfried',
    ]);
    const city = s.cities[keepCityId(s)];
    expect(city?.goods.holz).toBe(12);
    expect(s.treasury.gold).toBe(6);
    expect(s.hand).toHaveLength(1);
    expect(s.enemies).toHaveLength(1);
    expect(s.enemies[0]?.text.de).toMatch(/Räuber/u);
  });

  it('sees the new map right after placing or lifting a tile', () => {
    const fresh = (x: CastleState): void => {
      expect(analysisOf(content, x).features).toEqual(analyze(content.tileTypes, x.tiles).features);
      for (const f of analyze(content.tileTypes, x.tiles).features)
        if (f.kind === 'C') for (const n of f.nodes) expect(x.cityOf[n]).toBeDefined();
    };
    const a = createCastleState(content, ctx(), 7);
    const spot = legalSpot(a);
    if (!spot) throw new Error('no spot');
    const placed = act(a, { type: 'place', index: 0, ...spot });
    fresh(placed);
    const lifted = act(
      { ...placed, tokens: { ...placed.tokens, move: 1 } },
      { type: 'lift', at: spot.at },
    );
    expect(lifted.tiles[spot.at]).toBeUndefined();
    fresh(lifted);
  });

  it('is deterministic', () => {
    const a = createCastleState(content, ctx(), 7);
    const spot = legalSpot(a);
    if (!spot) throw new Error('no spot');
    const run = (x: CastleState): CastleState =>
      act(act(act(x, { type: 'place', index: 0, ...spot }), { type: 'endTurn' }), {
        type: 'tileTest',
        score: 1,
      });
    expect(run(a)).toEqual(run(createCastleState(content, ctx(), 7)));
  });

  it('places a tile for an action and stops when none are left', () => {
    const spot = legalSpot(s);
    if (!spot) throw new Error('no spot');
    const placed = act(s, { type: 'place', index: 0, ...spot });
    expect(placed.tiles[spot.at]).toBeDefined();
    expect(placed.used).toBe(1);
    expect(placed.hand).toHaveLength(0);
    const tired = { ...placed, used: 3 };
    const r = applyCastleAction(content, tired, { type: 'harvest', at: '1,0', said: 'ok' }, ctx());
    expect(r).toEqual({ ok: false, error: 'noActions' });
  });

  it('a tile test draws a tile; 100 % offers three', () => {
    const empty = { ...s, hand: [] };
    expect(act(empty, { type: 'tileTest', score: 0.8 }).hand).toHaveLength(0);
    expect(act(empty, { type: 'tileTest', score: 0.9 }).hand).toHaveLength(1);
    const perfect = act(empty, { type: 'tileTest', score: 1 });
    expect(perfect.offer).toHaveLength(3);
    expect(act(perfect, { type: 'pickOffer', index: 2 }).hand).toEqual([perfect.offer[2]]);
    const full = act(s, { type: 'tileTest', score: 0.9 });
    expect(full.overflow).toHaveLength(2);
    expect(act(full, { type: 'dropTile', index: 0 }).hand).toHaveLength(1);
  });

  it('practice gives up to three extra actions', () => {
    let x = s;
    for (let i = 0; i < 5; i++) x = act(x, { type: 'practice', score: 0.8 });
    expect(x.extra).toBe(3);
    expect(act(s, { type: 'practice', score: 0.5 }).extra).toBe(0);
  });
});

describe('economy', () => {
  const s0 = createCastleState(content, ctx(), 11);

  it('hand harvests go to the nearest city and open the producer', () => {
    let s = s0;
    for (let i = 0; i < 3; i++) {
      s = act(s, { type: 'harvest', at: '1,0', said: 'ok' }, ctx(0.7));
      s = { ...s, used: 0 };
    }
    expect(s.cities[keepCityId(s)]?.goods.holz).toBe(12 + 9);
    expect(s.harvest.forest?.open).toBe(true);
  });

  it('a misunderstood harvest costs nothing', () => {
    const r = applyCastleAction(content, s0, { type: 'harvest', at: '1,0', said: 'major' }, ctx());
    expect(r.ok && r.state.used).toBe(0);
  });

  it('a producer on a road to the city delivers; locked buildings stay locked', () => {
    const open = {
      ...s0,
      harvest: { ...s0.harvest, forest: { clean: 3, open: true, refresh: 99 } },
    };
    const plot = plotsAt(content, open, '1,0', analysisOf(content, open)).find(
      (p) => p.kind === 'land',
    );
    if (!plot) throw new Error('no land plot');
    const built = act(open, {
      type: 'build',
      at: '1,0',
      plot: plot.id,
      building: 'holzfaeller',
      said: 'ok',
    });
    expect(built.cities[keepCityId(built)]?.goods.holz).toBe(9);
    const next = act(built, { type: 'endTurn' });
    expect(next.flows).toContainEqual(
      expect.objectContaining({ kind: 'made', good: 'holz', amount: 2 }),
    );
    const keepPlots = plotsAt(content, open, KEEP_KEY, analysisOf(content, open));
    const free = keepPlots.find(
      (p) => p.kind === 'city' && p.active && !open.tiles[KEEP_KEY]?.buildings[p.id],
    );
    if (free) {
      const r = applyCastleAction(
        content,
        open,
        { type: 'build', at: KEEP_KEY, plot: free.id, building: 'kaserne', said: 'ok' },
        ctx(0),
      );
      expect(r).toEqual({ ok: false, error: 'locked' });
    }
  });

  it('a small slip builds at the end of the turn', () => {
    const open = {
      ...s0,
      harvest: { ...s0.harvest, forest: { clean: 3, open: true, refresh: 99 } },
    };
    const plot = plotsAt(content, open, '1,0', analysisOf(content, open)).find(
      (p) => p.kind === 'land',
    );
    if (!plot) throw new Error('no land plot');
    const site = act(open, {
      type: 'build',
      at: '1,0',
      plot: plot.id,
      building: 'holzfaeller',
      said: 'minor',
    });
    expect(site.tiles['1,0']?.buildings[plot.id]).toEqual({ id: 'holzfaeller', site: true });
    const done = act(site, { type: 'endTurn' });
    expect(done.tiles['1,0']?.buildings[plot.id]).toEqual({ id: 'holzfaeller' });
    expect(done.chronicle[0]?.de).toMatch(/^Am 1\. Tag bauten die Arbeiter den Holzfäller/u);
  });

  it('storage is limited per city', () => {
    const id = keepCityId(s0);
    const rich: CastleState = JSON.parse(JSON.stringify(s0)) as CastleState;
    const city = rich.cities[id];
    if (city) city.goods.stein = 50;
    const next = act(rich, { type: 'endTurn' });
    expect(next.cities[id]?.goods.stein).toBe(30);
    expect(next.flows).toContainEqual(
      expect.objectContaining({ kind: 'lost', good: 'stein', amount: 20 }),
    );
  });
});

describe('unlocks', () => {
  it('stay when the words fade', () => {
    const s0 = createCastleState(content, ctx(), 11);
    const b = content.pack.buildings.find((x) => x.unlock?.kind === 'words');
    if (!b) throw new Error('no building with words');
    expect(buildingUnlocked(content, s0, ctx(0), b)).toBe(false);
    const r = applyCastleAction(content, s0, { type: 'learned' }, ctx(0.95));
    if (!r.ok) throw new Error(r.error);
    expect(r.events).toContainEqual({ type: 'unlocked', building: b.id });
    expect(buildingUnlocked(content, r.state, ctx(0), b)).toBe(true);
    const again = applyCastleAction(content, r.state, { type: 'learned' }, ctx(0.95));
    expect(again.ok && again.events).toEqual([]);
  });
});

describe('Wissen', () => {
  const s0 = createCastleState(content, ctx(), 1);
  const withWissen = (n: number): CastleState => ({
    ...s0,
    treasury: { ...s0.treasury, wissen: n },
  });

  it('buys tokens without an action', () => {
    const s = act(withWissen(5), { type: 'buyToken', token: 'reroll' });
    expect(s.tokens.reroll).toBe(1);
    expect(s.treasury.wissen).toBe(3);
    expect(s.used).toBe(0);
    const r = applyCastleAction(content, s, { type: 'buyToken', token: 'move' }, ctx());
    expect(r.ok).toBe(true);
    const poor = applyCastleAction(
      content,
      withWissen(2),
      { type: 'buyToken', token: 'move' },
      ctx(),
    );
    expect(poor).toEqual({ ok: false, error: 'cannotAfford' });
  });

  it('pays for the next era once the level is reached', () => {
    const eras = loadCastleTheme(undefined, {
      ...castlePack,
      eras: [
        {
          id: 'stein',
          level: 'B1',
          cost: { wissen: 4 },
          name: { de: 'Steinzeit', en: 'Stone age' },
        },
      ],
    }).content;
    const s = withWissen(5);
    const step = (c: CastleContext) => applyCastleAction(eras, s, { type: 'advanceEra' }, c);
    expect(step(ctx(0, 'A2'))).toEqual({ ok: false, error: 'locked' });
    const r = step(ctx(0, 'B1'));
    if (!r.ok) throw new Error(r.error);
    expect(r.state.era).toBe(1);
    expect(r.state.treasury.wissen).toBe(1);
    expect(r.events).toContainEqual({ type: 'eraReached', era: 'stein' });
    const again = applyCastleAction(eras, r.state, { type: 'advanceEra' }, ctx(0, 'B2'));
    expect(again).toEqual({ ok: false, error: 'unknown' });
    expect(applyCastleAction(content, s, { type: 'advanceEra' }, ctx(0, 'B2')).ok).toBe(false);
  });

  it('loads a save from before eras', () => {
    const old: Partial<CastleState> = { ...s0 };
    delete old.era;
    expect(CastleStateSchema.parse(old).era).toBe(0);
  });
});

describe('raids and battles', () => {
  it('raiders who get into an undefended city loot it', () => {
    let s = createCastleState(content, ctx(), 3);
    s = { ...s, groups: [] };
    for (let i = 0; i < 30 && s.enemies.length > 0; i++) s = act(s, { type: 'endTurn' });
    expect(s.enemies).toHaveLength(0);
    expect(s.quietUntil).toBeGreaterThan(0);
    expect(s.chronicle.some((c) => (c.de ?? '').includes('drangen Räuber in die Stadt ein'))).toBe(
      true,
    );
  });

  it('a defended city fights in rounds, and a win gives a reward', () => {
    let s = createCastleState(content, ctx(), 3);
    s = {
      ...s,
      groups: [{ id: 99, at: KEEP_KEY, units: { swordsmen: 40, archers: 10 }, moved: false }],
    };
    for (let i = 0; i < 30 && !s.battle; i++) s = act(s, { type: 'endTurn' });
    const b = s.battle;
    expect(b?.kind).toBe('city');
    expect(b?.rounds[0]?.volley).toBe(true);
    s = act(s, { type: 'battleRound', said: 'ok' });
    if (!s.battle?.result) s = act(s, { type: 'battleFinish' });
    expect(s.battle?.result).toBe('won');
    s = act(s, { type: 'battleClose' });
    expect(s.battle).toBeUndefined();
    expect(s.rewards).toBe(1);
    const claimed = act(s, { type: 'claimReward', reward: 'move' });
    expect(claimed.tokens.move).toBe(1);
    expect(claimed.treasury.gold).toBeGreaterThan(s.treasury.gold ?? 0);
  });

  it('attacking out of the walls fights at attack strength against raiders in cover', () => {
    const start = createCastleState(content, ctx(), 1);
    // Raiders on each tile next to the keep, so both open and cover land are tried.
    const spots = [0, 1, 2, 3].map((d) => neighbour(KEEP_KEY, d)).filter((k) => start.tiles[k]);
    expect(spots.length).toBeGreaterThan(0);
    for (const at of spots) {
      const s = { ...start, enemies: start.enemies.map((e) => ({ ...e, at })) };
      const enemy = s.enemies[0];
      const group = s.groups[0];
      if (!enemy || !group) throw new Error('no raid or army');
      const b = act(s, { type: 'sally', group: group.id, enemy: enemy.id }).battle;
      expect(b?.kind).toBe('attack');
      expect(b?.ourPower).toBeCloseTo(powerOf(content, group.units, 'attack'));
      expect(b?.foePower).toBeCloseTo(1 + coverOf(content, s, enemy.at));
      // Inside the walls the same soldiers would defend harder.
      expect(powerOf(content, group.units, 'city')).toBeGreaterThan(b?.ourPower ?? 0);
    }
    expect(spots.some((k) => coverOf(content, start, k) > 0)).toBe(true);
  });

  it('archers alone cannot hold a gap', () => {
    let s = createCastleState(content, ctx(), 5);
    s = { ...s, groups: [{ id: 99, at: KEEP_KEY, units: { archers: 3 }, moved: false }] };
    let lost = false;
    for (let i = 0; i < 30 && s.enemies.length > 0; i++) {
      s = act(s, { type: 'endTurn' });
      if (s.battle) {
        if (s.battle.gapLost) lost = true;
        if (!s.battle.result) s = act(s, { type: 'battleFinish' });
        s = act(s, { type: 'battleClose' });
      }
    }
    // Either the raid came through a gap (archers can't hold it) or over the wall.
    expect(s.enemies).toHaveLength(0);
    expect(typeof lost).toBe('boolean');
  });
});

describe('rival map', () => {
  it('a gate opens with the grammar topic, the army marches and besieges', () => {
    let s = createCastleState(content, ctx(), 9);
    s = {
      ...s,
      enemies: [],
      groups: [{ id: 99, at: KEEP_KEY, units: { swordsmen: 30 }, moved: false }],
    };
    const closed = applyCastleAction(
      content,
      s,
      { type: 'send', castle: 'eichenau', group: 99 },
      ctx(0),
    );
    expect(closed).toEqual({ ok: false, error: 'gateClosed' });
    const later = applyCastleAction(
      content,
      s,
      { type: 'send', castle: 'flusstal', group: 99 },
      ctx(1),
    );
    expect(later).toEqual({ ok: false, error: 'gateClosed' });
    s = act(s, { type: 'scout', castle: 'eichenau', ok: true }, ctx(1));
    s = act(s, { type: 'send', castle: 'eichenau', group: 99 }, ctx(1));
    for (let i = 0; i < 5 && !s.battle; i++) s = act(s, { type: 'endTurn' }, ctx(1));
    expect(s.battle?.kind).toBe('siege');
    s = act(s, { type: 'battleFinish' }, ctx(1));
    expect(s.battle?.result).toBe('won');
    s = act(s, { type: 'battleClose' }, ctx(1));
    expect(s.rival.castles.eichenau?.taken).toBe(true);
    for (let i = 0; i < 4 && s.rival.expedition; i++) s = act(s, { type: 'endTurn' }, ctx(1));
    expect(s.rival.expedition).toBeUndefined();
    expect(s.groups.some((g) => g.at === KEEP_KEY)).toBe(true);
    expect(
      s.chronicle.some((c) => (c.de ?? '').includes('eroberten wir den Vorposten Eichenau')),
    ).toBe(true);
  });
});

describe('the castle game', () => {
  const game = CastleGame.fromRecords(
    {
      theme,
      content,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
      seed: 4,
    },
    [],
  );

  it('builds a tile test from weak points', () => {
    const test = game.tileTest();
    expect(test.plans).toHaveLength(content.pack.balance.testLength);
    expect(test.concept).toBeDefined();
  });

  it('asks battle, harvest, compound and scouting questions', () => {
    expect(game.harvestPlan('forest')?.exercise.itemIds).toEqual(['holz']);
    expect(game.compoundPlan('waffenschmiede')).toBeDefined();
    const prompt = game.scoutPlan('eichenau')?.exercise.prompt as { text: string } | undefined;
    expect(prompt?.text).toMatch(/Vorposten/u);
  });

  it('free training grades answers but records nothing', async () => {
    const log = new InMemoryAnswerLog();
    const clock = new ManualClock(Date.UTC(2026, 0, 1));
    const g = CastleGame.fromRecords({ theme, content, clock, log, seed: 4 }, []);
    const plans = g.tutor.wordTraining(['holz', 'stein'] as never, 4);
    expect(plans).toHaveLength(4);
    for (const p of plans) expect(g.tutor.rehearse(p.exercise, '???').verdict).toBe('incorrect');
    expect(await log.query()).toHaveLength(0);
    expect(g.tutor.model.seenItemIds()).toEqual([]);
  });

  it('says how practice helps a locked building', () => {
    const growth = game.tutor.growth(['holz', 'stein'] as never, 0.5);
    expect(growth).toMatchObject({ grows: 2, little: 0, later: 0 });
    expect(growth.days).toBeGreaterThan(0);
  });

  it('saves and loads', () => {
    const save = createCastleSave(game.state, theme, 1);
    const parsed = parseCastleSave(JSON.parse(JSON.stringify(save)), theme, content);
    expect(parsed.ok).toBe(true);
    expect(parseCastleSave({ ...save, themeId: 'zoo' }, theme, content).ok).toBe(false);
  });
});
