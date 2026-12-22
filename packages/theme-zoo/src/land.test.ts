import {
  applyAction,
  capacityOf,
  cellsOf,
  createInitialState,
  createSave,
  groundShares,
  initializeUnlocks,
  landPrice,
  parcelStatus,
  parseSave,
  reachable,
  type ActionResult,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();
const ctx: SimContext = {
  theme,
  vocabMastery: () => 0,
  // The first buildings' words are known (the feeding station needs them).
  wordMastery: () => 0.2,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};

/** The workers finish every construction site (orders aren't what these tests are about). */
function finished(s: GameState): GameState {
  return {
    ...s,
    structures: s.structures.map((x) => {
      const copy = { ...x };
      delete copy.site;
      return copy;
    }),
  };
}

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return finished(r.state);
}

const money = (s: GameState): number => s.resources.geld ?? 0;

function first<T>(xs: readonly T[]): T {
  const x = xs[0];
  if (x === undefined) throw new Error('missing');
  return x;
}

const fresh = (): GameState => {
  const s = initializeUnlocks(createInitialState(theme, 7), ctx);
  return { ...s, resources: { ...s.resources, geld: 100_000 } };
};

/** An L-shaped fence: 6×6 minus a 3×3 corner = 27 cells, inside the starting land. */
const L = [
  { x: 25, y: 30 },
  { x: 31, y: 30 },
  { x: 31, y: 33 },
  { x: 28, y: 33 },
  { x: 28, y: 36 },
  { x: 25, y: 36 },
];

describe('land', () => {
  it('starts with parcels at the entrance and sells the ones next to them', () => {
    const s0 = fresh();
    expect(s0.land).toHaveLength(6);
    expect(parcelStatus(s0, theme, 3, 5)).toBe('owned');
    expect(parcelStatus(s0, theme, 2, 5)).toBe('forSale');
    expect(parcelStatus(s0, theme, 0, 0)).toBe('far');
    // building outside the zoo's land is blocked
    expect(applyAction(s0, { type: 'build', structure: 'weg', x: 10, y: 40 }, ctx)).toEqual({
      ok: false,
      error: 'blocked',
    });
    expect(applyAction(s0, { type: 'buyLand', x: 0, y: 0 }, ctx)).toEqual({
      ok: false,
      error: 'blocked',
    });
    const price = landPrice(s0, theme);
    let s = ok(applyAction(s0, { type: 'buyLand', x: 2, y: 5 }, ctx));
    expect(money(s0) - money(s)).toBe(price);
    expect(landPrice(s, theme)).toBeGreaterThan(price);
    s = ok(applyAction(s, { type: 'build', structure: 'weg', x: 20, y: 44 }, ctx));
    // one star allows three parcels; the fourth needs a better rating
    s = ok(applyAction(s, { type: 'buyLand', x: 1, y: 5 }, ctx));
    s = ok(applyAction(s, { type: 'buyLand', x: 0, y: 5 }, ctx));
    expect(parcelStatus(s, theme, 2, 4)).toBe('needStars');
    expect(applyAction(s, { type: 'buyLand', x: 2, y: 4 }, ctx)).toEqual({
      ok: false,
      error: 'locked',
    });
  });

  it('moves an old save to the bigger map and gives it the land it had', () => {
    const old = fresh();
    delete old.map;
    delete old.land;
    old.structures = [{ uid: 's1', defId: 'weg', x: 15, y: 19, quality: 1, condition: 100 }];
    const parsed = parseSave(createSave(old, theme, 0), theme);
    if (!parsed.ok) throw new Error(parsed.error);
    const s = parsed.save.state;
    // the entrance moved from (15, 19) to (32, 47)
    expect(s.structures[0]).toMatchObject({ x: 32, y: 47 });
    expect(reachable(s, theme).has('s1')).toBe(true);
    expect(s.map).toEqual({ w: 64, h: 48 });
    expect(parcelStatus(s, theme, 2, 3)).toBe('owned');
  });
});

describe('drawn enclosures', () => {
  it('builds a closed fence of posts; its cells, cost and capacity follow the shape', () => {
    const s0 = fresh();
    const s = ok(
      applyAction(s0, { type: 'build', structure: 'gehege', x: 0, y: 0, outline: L }, ctx),
    );
    const home = first(s.structures);
    expect(home).toMatchObject({ x: 25, y: 30, w: 6, h: 6 });
    expect(cellsOf(theme, home)).toHaveLength(27);
    // 2000 for 16 cells
    expect(money(s0) - money(s)).toBe(Math.round((2000 * 27) / 16));
    expect(capacityOf(theme, home)).toBe(Math.round((4 * 27) / 16));
    // the cut-out corner is free for something else
    ok(applyAction(s, { type: 'build', structure: 'futterstand', x: 29, y: 34 }, ctx));
    expect(applyAction(s, { type: 'build', structure: 'futterstand', x: 26, y: 31 }, ctx).ok).toBe(
      false,
    );
    // animals move in, and a furnishing only goes into its own cells
    const a = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: home.uid }, ctx));
    expect(a.agents.some((x) => x.homeUid === home.uid)).toBe(true);
    expect(
      applyAction(s, { type: 'furnish', uid: home.uid, item: 'baum', x: 30, y: 35 }, ctx).ok,
    ).toBe(false);
  });

  it('takes diagonal fences, and counts cells at least half inside', () => {
    const tri = [
      { x: 25, y: 30 },
      { x: 31, y: 30 },
      { x: 25, y: 36 },
    ];
    const s = ok(
      applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0, outline: tri }, ctx),
    );
    // the triangle covers 18 cells' worth: 15 whole cells and 6 cut in half
    expect(cellsOf(theme, first(s.structures))).toHaveLength(21);
  });

  it('refuses fences that cross themselves, are too small or leave the land', () => {
    const bow = [
      { x: 25, y: 30 },
      { x: 30, y: 35 },
      { x: 30, y: 30 },
      { x: 25, y: 35 },
    ];
    const small = [
      { x: 25, y: 30 },
      { x: 27, y: 30 },
      { x: 27, y: 32 },
      { x: 25, y: 32 },
    ];
    const outside = [
      { x: 10, y: 30 },
      { x: 30, y: 30 },
      { x: 30, y: 35 },
      { x: 10, y: 35 },
    ];
    const build = (outline: { x: number; y: number }[]) =>
      applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0, outline }, ctx);
    expect(build(bow)).toEqual({ ok: false, error: 'blocked' });
    expect(build(small)).toEqual({ ok: false, error: 'badSize' });
    expect(build(outside)).toEqual({ ok: false, error: 'blocked' });
  });

  it('keeps an unfinished fence as a draft until it is closed', () => {
    let s = ok(
      applyAction(fresh(), { type: 'draft', structure: 'gehege', points: L.slice(0, 3) }, ctx),
    );
    const uid = first(s.drafts).uid;
    // no animals can live in a draft: it is not a structure yet
    expect(s.structures).toHaveLength(0);
    s = ok(applyAction(s, { type: 'draft', uid, structure: 'gehege', points: L.slice(0, 5) }, ctx));
    expect(first(s.drafts).points).toHaveLength(5);
    s = ok(
      applyAction(
        s,
        { type: 'build', structure: 'gehege', x: 0, y: 0, outline: L, draft: uid },
        ctx,
      ),
    );
    expect(s.drafts).toHaveLength(0);
    expect(s.structures).toHaveLength(1);
  });
});

describe('ground and natural things anywhere', () => {
  it('lays ground and plants trees on the open land; a new enclosure takes them in', () => {
    let s = fresh();
    s = ok(
      applyAction(
        s,
        {
          type: 'paint',
          terrain: 'sand',
          cells: [
            { x: 26, y: 31 },
            { x: 27, y: 31 },
          ],
        },
        ctx,
      ),
    );
    expect(s.groundAt).toEqual({ '26,31': 'sand', '27,31': 'sand' });
    s = ok(applyAction(s, { type: 'furnish', item: 'baum', x: 29, y: 31 }, ctx));
    expect(s.decor).toEqual([{ defId: 'baum', x: 29, y: 31 }]);
    // only natural things stand on the open land, and they block paths
    expect(applyAction(s, { type: 'furnish', item: 'klettergeruest', x: 29, y: 32 }, ctx).ok).toBe(
      false,
    );
    expect(applyAction(s, { type: 'build', structure: 'weg', x: 29, y: 31 }, ctx).ok).toBe(false);
    s = ok(applyAction(s, { type: 'build', structure: 'gehege', x: 0, y: 0, outline: L }, ctx));
    const home = first(s.structures);
    expect(home.items).toEqual([{ defId: 'baum', x: 4, y: 1 }]);
    expect(s.decor).toEqual([]);
    expect(groundShares(theme, home).sand).toBeCloseTo(2 / 27);
    // painting without naming the enclosure still paints its ground
    s = ok(applyAction(s, { type: 'paint', terrain: 'wasser', cells: [{ x: 25, y: 35 }] }, ctx));
    expect(groundShares(theme, first(s.structures)).wasser).toBeCloseTo(1 / 27);
    // and taking a tree away works the same way
    s = ok(applyAction(s, { type: 'unfurnish', x: 29, y: 31 }, ctx));
    expect(first(s.structures).items).toEqual([]);
  });

  it('redraws a fence: growing costs the new cells, things keep their place', () => {
    let s = ok(
      applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0, outline: L }, ctx),
    );
    const uid = first(s.structures).uid;
    s = ok(applyAction(s, { type: 'furnish', uid, item: 'baum', x: 26, y: 31 }, ctx));
    s = ok(applyAction(s, { type: 'paint', uid, terrain: 'sand', cells: [{ x: 27, y: 31 }] }, ctx));
    // the full 6×6 square: 9 more cells
    const square = [
      { x: 25, y: 30 },
      { x: 31, y: 30 },
      { x: 31, y: 36 },
      { x: 25, y: 36 },
    ];
    const before = money(s);
    s = ok(applyAction(s, { type: 'reshape', uid, outline: square }, ctx));
    const home = first(s.structures);
    expect(cellsOf(theme, home)).toHaveLength(36);
    expect(before - money(s)).toBe(Math.round((2000 * 36) / 16) - Math.round((2000 * 27) / 16));
    expect(home.items).toEqual([{ defId: 'baum', x: 1, y: 1 }]);
    expect(groundShares(theme, home).sand).toBeCloseTo(1 / 36);
    // smaller, moved right: free, and the tree (now outside) is gone
    const small = [
      { x: 27, y: 30 },
      { x: 31, y: 30 },
      { x: 31, y: 34 },
      { x: 27, y: 34 },
    ];
    const paid = money(s);
    s = ok(applyAction(s, { type: 'reshape', uid, outline: small }, ctx));
    expect(money(s)).toBe(paid);
    expect(first(s.structures)).toMatchObject({ x: 27, y: 30, w: 4, h: 4 });
    expect(first(s.structures).items).toEqual([]);
    expect(groundShares(theme, first(s.structures)).sand).toBeCloseTo(1 / 16);
    // too small for its animals
    for (let i = 0; i < 4; i++) {
      s = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: uid }, ctx));
    }
    const tiny = [
      { x: 27, y: 30 },
      { x: 30, y: 30 },
      { x: 30, y: 33 },
      { x: 27, y: 33 },
    ];
    expect(applyAction(s, { type: 'reshape', uid, outline: tiny }, ctx)).toEqual({
      ok: false,
      error: 'homeFull',
    });
  });

  it('natural things outside enclosures draw a few more visitors', () => {
    let base = fresh();
    base = ok(
      applyAction(base, { type: 'build', structure: 'gehege', x: 0, y: 0, outline: L }, ctx),
    );
    base = ok(applyAction(base, { type: 'addAgent', agent: 'affe', homeUid: 's1' }, ctx));
    let green = base;
    for (let x = 33; x < 39; x++) {
      green = ok(applyAction(green, { type: 'furnish', item: 'baum', x, y: 26 }, ctx));
    }
    const day = (s: GameState) => ok(applyAction(s, { type: 'advance', ticks: 24 }, ctx));
    const visitors = (s: GameState) => s.history.at(-1)?.visitors ?? 0;
    expect(visitors(day(green))).toBeGreaterThan(visitors(day(base)));
  });
});
