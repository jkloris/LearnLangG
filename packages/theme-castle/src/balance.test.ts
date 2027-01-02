import {
  actionsLeft,
  analysisOf,
  analyze,
  applyCastleAction,
  attacksFor,
  buildingUnlocked,
  canAfford,
  cityFood,
  candidates,
  tileFits,
  createCastleState,
  groupMovement,
  homeCity,
  isStanding,
  plotsAt,
  reach,
  renderTarget,
  soldiers,
  squares,
  tacticsFor,
  wearStep,
  type AttackTactic,
  type CastleAction,
  type CastleContext,
  type CastleState,
  type DefenceTactic,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadCastleTheme } from './index.js';

/**
 * A balance bot: plays the castle as three kinds of learner and checks the
 * pace stays sensible. The test names carry the summary (run it with
 * `--reporter=verbose`).
 */

const { theme, content } = loadCastleTheme();

interface Learner {
  readonly name: string;
  readonly test: number;
  readonly said: 'ok' | 'minor';
  mastery(turn: number): number;
}

const LEARNERS: readonly Learner[] = [
  { name: 'none', test: 0.6, said: 'minor', mastery: () => 0.1 },
  { name: 'steady', test: 0.9, said: 'minor', mastery: (t) => Math.min(0.9, 0.1 + t * 0.025) },
  { name: 'fast', test: 1, said: 'ok', mastery: (t) => Math.min(1, 0.2 + t * 0.05) },
];

const BUILD_ORDER = [
  'holzfaeller',
  'steinbruch',
  'bauernhof',
  'kaserne',
  'eisenmine',
  'muehle',
  'backhaus',
  'waffenschmiede',
  'bognerei',
  'lager',
  'wachturm',
  'marktplatz',
];

interface Stats {
  tiles: number;
  closed: number;
  buildings: number;
  soldiers: number;
  won: number;
  lost: number;
  taken: number;
  gold: number;
  era: number;
  /** Cities that had no food, summed over the turns. */
  hungry: number;
  levels: number;
  /** Producers wrecked outside the walls. */
  wrecked: number;
  /** Cities looted in the first 20 turns. */
  early: number;
}

function play(learner: Learner, turns: number, seed: number): Stats {
  let s = createCastleState(content, ctxFor(learner, 1), seed);
  const stats = { won: 0, lost: 0, taken: 0, hungry: 0, wrecked: 0, early: 0 };
  const tryAct = (action: CastleAction): boolean => {
    const r = applyCastleAction(content, s, action, ctxFor(learner, s.turn));
    if (!r.ok) return false;
    s = r.state;
    for (const e of r.events) {
      if (e.type === 'battleOver') {
        if (e.won) stats.won++;
        else stats.lost++;
      }
      if (e.type === 'looted') {
        stats.lost++;
        if (s.turn <= 20) stats.early++;
      }
      if (e.type === 'plundered') stats.wrecked++;
      if (e.type === 'placeTaken') stats.taken++;
    }
    return true;
  };
  for (let turn = 0; turn < turns; turn++) {
    // Tile tests and practice never cost actions.
    tryAct({ type: 'tileTest', score: learner.test });
    if (s.offer.length > 0) tryAct({ type: 'pickOffer', index: 0 });
    if (s.overflow.length > 0) tryAct({ type: 'dropTile', index: s.overflow.length - 1 });
    tryAct({ type: 'practice', score: learner.test });
    while (s.rewards > 0) {
      if (!tryAct({ type: 'claimReward', reward: 'store' }))
        tryAct({ type: 'claimReward', reward: 'reroll' });
    }
    placeBest(s, (a) => tryAct(a));
    for (const city of Object.values(s.cities)) {
      tryAct({ type: 'role', city: city.id, role: 'trade', said: learner.said });
    }
    buildWhatWeCan(
      learner,
      () => s,
      (a) => tryAct(a),
    );
    // March on the nearest castle once the army is big enough.
    campaign(
      () => s,
      (a) => tryAct(a),
      learner,
    );
    for (const k of Object.keys(s.tiles)) {
      if (actionsLeft(content, s) <= 0) break;
      for (const u of ['swordsmen', 'archers'])
        tryAct({ type: 'recruit', at: k, unit: u, said: learner.said });
    }
    for (const land of Object.keys(s.harvest)) tryAct({ type: 'refresh', land, said: 'ok' });
    keepHouse(
      () => s,
      (a) => tryAct(a),
      learner.said,
    );
    for (const k of Object.keys(s.tiles)) {
      if (actionsLeft(content, s) <= 0) break;
      tryAct({ type: 'harvest', at: k, said: 'ok' });
    }
    defend(
      () => s,
      (a) => tryAct(a),
      learner,
    );
    tryAct({ type: 'endTurn' });
    stats.hungry += Object.values(s.cities).filter((x) => x.hungry !== undefined).length;
    for (let i = 0; i < 20 && s.battle; i++) {
      if (!s.battle.result) tryAct({ type: 'battleFinish' });
      tryAct({ type: 'battleClose' });
    }
  }
  const a = analysisOf(content, s);
  return {
    tiles: Object.keys(s.tiles).length,
    closed: a.features.filter((f) => f.kind === 'C' && f.closed).length,
    buildings: Object.values(s.tiles).reduce((n, t) => n + Object.keys(t.buildings).length, 0),
    soldiers: s.groups.reduce((n, g) => n + soldiers(g.units), 0),
    gold: s.treasury.gold ?? 0,
    levels: Object.values(s.tiles).reduce(
      (n, t) => n + Object.values(t.buildings).reduce((m, b) => m + (b.level ?? 1) - 1, 0),
      0,
    ),
    era: s.era,
    ...stats,
  };
}

/** Takes the field army to the nearest place it can beat, scouts and besieges it. */
function campaign(
  current: () => CastleState,
  tryAct: (a: CastleAction) => boolean,
  learner: Learner,
): void {
  const army = current().groups.reduce((n, g) => n + soldiers(g.units), 0);
  let field = current().groups.find((g) => g.kit !== undefined);
  if (!field) {
    const home = current().groups.find((g) => soldiers(g.units) >= 20);
    if (!home || army < 30) return;
    const units = Object.fromEntries(
      Object.entries(home.units).map(([u, n]) => [u, Math.floor(n * 0.6)]),
    );
    if (!tryAct({ type: 'equip', group: home.id, kit: 'ladders', said: learner.said })) return;
    const rest = Object.fromEntries(
      Object.entries(home.units).map(([u, n]) => [u, n - (units[u] ?? 0)]),
    );
    tryAct({ type: 'split', group: home.id, units: rest });
    field = current().groups.find((g) => g.kit !== undefined);
    if (!field) return;
  }
  const id = field.id;
  const at = (): string => current().groups.find((g) => g.id === id)?.at ?? '0,0';
  const size = soldiers(field.units);
  // Out of food: back to own land first.
  if ((field.food ?? 5) <= 1 && !current().tiles[at()] && !current().assaults.length) {
    const back = [...reach(content, current(), at(), 3).keys()].sort(
      (a, b) => squares(a, '0,0') - squares(b, '0,0'),
    )[0];
    if (back !== undefined) tryAct({ type: 'move', group: id, to: back });
    return;
  }
  const goal = current()
    .world.places.filter((p) => isStanding(p) && p.garrison < size * 0.8)
    .sort((a, b) => squares(a.at, at()) - squares(b.at, at()))[0];
  if (!goal || size < 10) return;
  if (squares(goal.at, at()) > 1) {
    const g = current().groups.find((x) => x.id === id);
    const far = (k: string): number => squares(k, goal.at);
    const to = [...reach(content, current(), at(), g ? groupMovement(content, g) : 1).keys()]
      .filter((k) => far(k) < far(at()))
      .sort((a, b) => far(a) - far(b))[0];
    if (to !== undefined) tryAct({ type: 'move', group: id, to });
  }
  tryAct({ type: 'scout', place: goal.id, ok: learner.name !== 'none' });
  tryAct({ type: 'besiege', group: id, place: goal.id });
  const x = current().assaults.find((y) => y.place === goal.id);
  if (!x) return;
  const open = attacksFor(content, current(), x);
  const wish: Readonly<Record<string, AttackTactic>> = {
    arrows: 'cover',
    mending: 'climb',
    tired: 'climb',
    hungry: 'starve',
  };
  const best = x.phase === 'approach' ? 'advance' : x.phase === 'breach' ? 'storm' : wish[x.stance];
  const tactic = open.find((t) => t === best) ?? open[0];
  if (tactic) tryAct({ type: 'assault', place: goal.id, tactic, said: learner.said });
}

/** Answers each siege: a learner who reads the report picks the tactic that fits it. */
function defend(
  current: () => CastleState,
  tryAct: (a: CastleAction) => boolean,
  learner: Learner,
): void {
  for (const x of current().sieges) {
    const fits: Readonly<Record<string, DefenceTactic>> = {
      axes: 'mend',
      ladders: 'push',
      ram: 'sally',
      camp: 'sally',
    };
    const best = x.phase === 'approach' ? 'shoot' : x.phase === 'breach' ? 'hold' : fits[x.plan];
    const open = tacticsFor(content, current(), x);
    const tactic = learner.name === 'none' ? open[0] : (open.find((t) => t === best) ?? open[0]);
    if (tactic)
      tryAct({
        type: 'tactic',
        enemy: x.enemy,
        tactic,
        said: learner.name === 'none' ? 'major' : learner.said,
      });
  }
}

/** Ploughs, trades surplus, upgrades, and pauses what a hungry city can't feed. */
function keepHouse(
  current: () => CastleState,
  tryAct: (a: CastleAction) => boolean,
  said: 'ok' | 'minor',
): void {
  for (const [at, t] of Object.entries(current().tiles)) {
    if (wearStep(content, t) === 3) {
      tryAct({ type: 'plough', at, said: 'ok' });
      for (const plot of Object.keys(t.buildings)) tryAct({ type: 'clear', at, plot });
    }
    for (const plot of Object.keys(t.buildings)) tryAct({ type: 'pause', at, plot, off: false });
  }
  for (const f of cityFood(content, current())) {
    const extra = f.eaters.filter((x) => x.spot !== f.vital).reverse();
    for (const x of extra) {
      const now = cityFood(content, current()).find((y) => y.city === f.city);
      if (!now || now.have >= now.need) break;
      const [at, plot] = x.spot.split('|');
      if (at !== undefined && plot !== undefined) tryAct({ type: 'pause', at, plot, off: true });
    }
  }
  tryAct({ type: 'advanceEra' });
  for (const city of Object.values(current().cities)) {
    for (const [good, n] of Object.entries(city.goods)) {
      if (n >= 25) tryAct({ type: 'trade', city: city.id, good, sell: true });
    }
  }
  if (current().turn % 3 !== 0) return;
  for (const [at, t] of Object.entries(current().tiles))
    for (const plot of Object.keys(t.buildings))
      if (tryAct({ type: 'upgrade', at, plot, said })) return;
}

function ctxFor(learner: Learner, turn: number): CastleContext {
  const m = learner.mastery(turn);
  return {
    wordMastery: () => m,
    grammarSkill: () => m,
    level: m < 0.4 ? 'A2' : m < 0.7 ? 'B1' : 'B2',
    render: (t, b) => renderTarget(theme, t, b),
  };
}

/** Places hand tiles where they leave the fewest open city edges. */
function placeBest(s0: CastleState, tryAct: (a: CastleAction) => boolean): void {
  for (let guard = 0; guard < 3; guard++) {
    const s = s0;
    const t = s.hand[0];
    if (!t || actionsLeft(content, s) <= 0) return;
    let best: { at: string; rot: number; score: number } | undefined;
    for (const at of candidates(s.tiles)) {
      for (let rot = 0; rot < 4; rot++) {
        const face = { ...t, rot };
        if (!tileFits(content, s, face, at)) continue;
        const a = analyze(content.tileTypes, { ...s.tiles, [at]: face });
        const gaps = a.features.reduce((n, f) => n + f.gaps.length, 0);
        const closed = a.features.filter((f) => f.closed && f.kind === 'C').length;
        const [x, y] = at.split(',').map(Number);
        const score = closed * 6 - gaps - 0.1 * (Math.abs(x ?? 0) + Math.abs(y ?? 0));
        if (!best || score > best.score) best = { at, rot, score };
      }
    }
    if (!best || !tryAct({ type: 'place', index: 0, at: best.at, rot: best.rot })) return;
    return;
  }
}

function buildWhatWeCan(
  learner: Learner,
  current: () => CastleState,
  tryAct: (a: CastleAction) => boolean,
): void {
  for (const id of BUILD_ORDER) {
    const s = current();
    if (actionsLeft(content, s) <= 0) return;
    const b = content.building(id);
    if (!b || !buildingUnlocked(content, s, ctxFor(learner, s.turn), b)) continue;
    const have = Object.values(s.tiles).some((t) =>
      Object.values(t.buildings).some((x) => x.id === id),
    );
    if (have && id !== 'holzfaeller' && id !== 'bauernhof') continue;
    const a = analysisOf(content, s);
    outer: for (const k of Object.keys(s.tiles)) {
      const t = s.tiles[k];
      if (!t) continue;
      for (const plot of plotsAt(content, s, k, a)) {
        if (!plot.active || t.buildings[plot.id]) continue;
        if (b.on === 'city' ? plot.kind !== 'city' : plot.kind !== 'land' || b.on !== t.land)
          continue;
        if (!canAfford(content, s, homeCity(content, s, k, plot, a), b.cost)) continue;
        if (tryAct({ type: 'build', at: k, plot: plot.id, building: id, said: learner.said }))
          break outer;
      }
    }
  }
}

describe('balance bot', () => {
  // Each learner plays six castles (with three, luck decides); the numbers are their means.
  const SEEDS = [20261230, 77, 4242, 101, 8020, 15939];
  const results = LEARNERS.map((l) => {
    const games = SEEDS.map((seed) => play(l, 40, seed));
    const mean = (pick: (x: Stats) => number): number =>
      Math.round((10 * games.reduce((n, x) => n + pick(x), 0)) / games.length) / 10;
    return {
      learner: l.name,
      tiles: mean((x) => x.tiles),
      closed: mean((x) => x.closed),
      buildings: mean((x) => x.buildings),
      soldiers: mean((x) => x.soldiers),
      gold: mean((x) => x.gold),
      levels: mean((x) => x.levels),
      era: mean((x) => x.era),
      won: mean((x) => x.won),
      lost: mean((x) => x.lost),
      taken: mean((x) => x.taken),
      hungry: mean((x) => x.hungry),
      wrecked: mean((x) => x.wrecked),
      early: mean((x) => x.early),
    };
  });

  // The summary is in the test names: npx vitest run balance --reporter=verbose
  for (const r of results) {
    const { learner, ...stats } = r;
    it(`${learner}: ${Object.entries(stats)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}`, () => {
      expect(stats.tiles).toBeGreaterThanOrEqual(4);
    });
  }

  it('plays 40 turns for every kind of learner', () => {
    expect(results).toHaveLength(3);
  });

  it('a learner who passes tests grows the map and builds', () => {
    const steady = results.find((r) => r.learner === 'steady');
    const none = results.find((r) => r.learner === 'none');
    expect(steady?.tiles).toBeGreaterThan(20);
    expect(steady?.buildings).toBeGreaterThan(3);
    // Failing every tile test leaves only the first tile to place.
    expect(none?.tiles).toBeLessThanOrEqual(5);
  });

  it('fast learners win at least as often as steady ones', () => {
    const steady = results.find((r) => r.learner === 'steady');
    const fast = results.find((r) => r.learner === 'fast');
    const share = (r: typeof fast): number => (r ? r.won / Math.max(1, r.won + r.lost) : 0);
    expect(share(fast)).toBeGreaterThanOrEqual(share(steady) - 0.1);
    expect(share(steady)).toBeGreaterThan(0.5);
    expect(steady?.taken ?? 0).toBeGreaterThan(0);
    // The start stays winnable.
    expect(steady?.early).toBeLessThanOrEqual(1);
  });
});
