import { createRng } from '../shared/rng.js';
import {
  addGood,
  attack,
  battleRound,
  closeBattle,
  fightOut,
  groupMovement,
  keepCityId,
  nextBattle,
  reach,
  soldiers,
  type Units,
} from './army.js';
import { assaultOn, assaultStep, orderAttack, startAssault } from './assault.js';
import { cartsStep, sendCart, type CartGoal } from './carts.js';
import type { CastleContent } from './content.js';
import {
  CastleRuleError,
  dropKey,
  fail,
  type CastleContext,
  type CastleError,
  type CastleEvent,
  type CastleDraft,
  type CastleLevel,
  type SaidAs,
} from './draft.js';
import { eats, income } from './economy.js';
import { lotPrice, marketLevel } from './market.js';
import {
  analysisOf,
  citiesAt,
  cityOfPlot,
  connections,
  deliveryCity,
  exhausted,
  featureOfCity,
  homeCity,
  isWalled,
  joined,
  levelOf,
  liftBlock,
  nearestCity,
  plotsAt,
  running,
  spotOf,
  syncCities,
  working,
} from './map.js';
import { moveEnemy, raidWhims, sightRaids, spawnRaids } from './raids.js';
import { checkRebuild, livePlaces, rebuildStep, startRebuild, search } from './ruins.js';
import type { AttackTactic, Building, DefenceTactic, Kit } from './schema.js';
import { orderTactic, siegeOf, siegeStep } from './siege.js';
import {
  emptyNotes,
  type CastleState,
  type DelayedOrder,
  type HandTile,
  type Place,
  type PlacedBuilding,
  type TileState,
} from './state.js';
import { chronicleEntry } from './texts.js';
import { nextEra, tileChance, upgradesOf } from './eras.js';
import { barter, talk } from './villages.js';
import { candidates, deadSpots, hasOpenLand, KEEP_KEY, key, neighbour } from './tiles.js';
import {
  tileFits,
  fixedFaces,
  growWorld,
  lookAround,
  openWorld,
  placeById,
  squares,
} from './world.js';

/**
 * The castle's rules: a pure reducer over the JSON state. The app runs the
 * German exercise first and passes how it went (`said`, `score`); the rules
 * check, pay and change the world. Learning never advances time: only
 * End turn does.
 */

export type Reward = 'reroll' | 'choose' | 'move' | 'store';
export type Token = 'reroll' | 'choose' | 'move';

export type CastleAction =
  /** A tile test's score (0–1): a pass draws a tile, 100 % offers three. */
  | { type: 'tileTest'; score: number }
  /** A practice session's score: a pass gives one more action this turn. */
  | { type: 'practice'; score: number }
  | { type: 'pickOffer'; index: number }
  /** The hand was full: drop one of hand + new tile. */
  | { type: 'dropTile'; index: number }
  | { type: 'reroll'; index: number }
  | { type: 'place'; index: number; at: string; rot: number }
  | { type: 'lift'; at: string }
  | { type: 'build'; at: string; plot: string; building: string; said: SaidAs }
  | { type: 'repair'; at: string; plot: string; said: SaidAs }
  | { type: 'upgrade'; at: string; plot: string; said: SaidAs }
  /** Pauses a building or sets it to work again (no action). */
  | { type: 'pause'; at: string; plot: string; off: boolean }
  /** The one building its city keeps going without food (no action). */
  | { type: 'vital'; at: string; plot: string }
  /** Takes down a quarry or mine whose land is empty (no action). */
  | { type: 'clear'; at: string; plot: string }
  | { type: 'plough'; at: string; said: SaidAs }
  /** One lot sold or bought at a city's market (no action). */
  | { type: 'trade'; city: string; good: string; sell: boolean }
  /** Goods from one city to another along a road. */
  | {
      type: 'sendGoods';
      from: string;
      to: string;
      good: string;
      amount: number;
      said: SaidAs;
    }
  | { type: 'wall'; at: string; said: SaidAs }
  | { type: 'recruit'; at: string; unit: string; said: SaidAs }
  | { type: 'role'; city: string; role: string; said: SaidAs }
  | { type: 'harvest'; at: string; said: SaidAs }
  | { type: 'refresh'; land: string; said: SaidAs }
  | { type: 'route'; at: string; plot: string; city: string }
  | { type: 'move'; group: number; to: string }
  | { type: 'sally'; group: number; enemy: number }
  /** This turn's order in a siege (no action; one per turn). */
  | { type: 'tactic'; enemy: number; tactic: DefenceTactic; said: SaidAs }
  | { type: 'split'; group: number; units: Units }
  | { type: 'merge'; at: string }
  /** Soldiers near a castle read its report (no action). */
  | { type: 'scout'; place: string; ok: boolean }
  /** Siege equipment for a group standing in one of our cities. */
  | { type: 'equip'; group: number; kit: Kit; said: SaidAs }
  /** A group beside a castle or camp settles down before it (no action). */
  | { type: 'besiege'; group: number; place: string }
  /** This turn's order before its walls (no action; one per turn). */
  | { type: 'assault'; place: string; tactic: AttackTactic; said: SaidAs }
  | { type: 'retreat'; place: string }
  /** One load of goods by cart to soldiers away from home, or to a ruin they hold. */
  | {
      type: 'cart';
      from: string;
      good: string;
      amount: number;
      goal: CartGoal;
      said: SaidAs;
    }
  /** Soldiers in a ruin rebuild it with what the carts brought. */
  | { type: 'rebuild'; place: string; said: SaidAs }
  /** Soldiers in a ruin read the old text they found (no action). */
  | { type: 'search'; place: string; ok: boolean }
  /** A conversation in a village our road reaches: the share of fitting replies (no action). */
  | { type: 'talk'; place: string; score: number }
  /** One swap with a village that trades with us (no action, once a turn). */
  | { type: 'barter'; place: string }
  | { type: 'claimReward'; reward: Reward }
  /** Wissen buys a token (no action). */
  | { type: 'buyToken'; token: Token }
  /** The next era: the learner's level, building levels, and its cost (no action). */
  | { type: 'advanceEra' }
  | { type: 'battleRound'; said: SaidAs | 'skip' }
  | { type: 'battleFinish' }
  | { type: 'battleClose' }
  /** The learner model changed (an answer): new unlocks are noted for good. */
  | { type: 'learned' }
  | { type: 'endTurn' };

export type CastleResult =
  { ok: true; state: CastleState; events: CastleEvent[] } | { ok: false; error: CastleError };

const BATTLE_ACTIONS = new Set<CastleAction['type']>([
  'battleRound',
  'battleFinish',
  'battleClose',
  'learned',
]);

/** Actions after which there may be something new to see. */
const MAP_ACTIONS = new Set<CastleAction['type']>(['place', 'lift', 'move', 'endTurn']);

export function applyCastleAction(
  c: CastleContent,
  state: CastleState,
  action: CastleAction,
  ctx: CastleContext,
): CastleResult {
  const s = JSON.parse(JSON.stringify(state)) as CastleState;
  const rng = createRng(s.rngState);
  const d: CastleDraft = { s, c, ctx, rng, events: [] };
  try {
    if (s.battle && !BATTLE_ACTIONS.has(action.type)) fail('battle');
    apply(d, action);
    checkProducers(d);
    recordUnlocks(d);
    s.sieges = s.sieges.filter((x) => s.enemies.some((e) => e.id === x.enemy));
    s.assaults = s.assaults.filter((x) => s.groups.some((g) => g.at === x.from));
    if (MAP_ACTIONS.has(action.type)) {
      growWorld(d);
      lookAround(d);
      sightRaids(d);
    }
  } catch (e) {
    if (e instanceof CastleRuleError) return { ok: false, error: e.code };
    throw e;
  }
  s.rngState = rng.state();
  return { ok: true, state: s, events: d.events };
}

/** Why an action can't be done now, or undefined if it can (nothing changes). */
export function castleActionError(
  c: CastleContent,
  s: CastleState,
  action: CastleAction,
  ctx: CastleContext,
): CastleError | undefined {
  const r = applyCastleAction(c, s, action, ctx);
  return r.ok ? undefined : r.error;
}

// ---------------------------------------------------------------- queries

export const actionsLeft = (c: CastleContent, s: CastleState): number =>
  c.pack.balance.actions + s.extra - s.used;

/** Whether a building may be built: unlocked before, or its words or harvests are there now. */
export function buildingUnlocked(
  c: CastleContent,
  s: CastleState,
  ctx: CastleContext,
  b: Building,
): boolean {
  if (b.keep) return false;
  if (!b.unlock || s.unlocked.includes(b.id)) return true;
  if (b.unlock.kind === 'words') return ctx.wordMastery(b.unlock.items) >= b.unlock.min;
  return s.harvest[b.unlock.land]?.open ?? false;
}

const LEVELS: readonly CastleLevel[] = ['A2', 'B1', 'B2'];

/**
 * Whether a building may stand on a plot: city buildings in cities, producers
 * on their land, and workshops also where stone or iron ran out.
 */
export function standsOn(
  c: CastleContent,
  b: Building,
  t: TileState,
  plot: 'city' | 'land',
): boolean {
  if (b.on !== 'city') return plot === 'land' && b.on === t.land && !exhausted(c, t);
  return plot === 'city' || (b.process !== undefined && exhausted(c, t));
}

/** What a building's next level costs, if it has one. */
export function levelCost(
  c: CastleContent,
  placed: PlacedBuilding,
): Readonly<Record<string, number>> | undefined {
  return c.building(placed.id)?.keep ? undefined : c.pack.balance.upgradeCost[levelOf(placed) - 1];
}

/** Whether a city can pay a cost (treasury goods from the treasury). */
export function canAfford(
  c: CastleContent,
  s: CastleState,
  city: string | undefined,
  cost: Readonly<Record<string, number>>,
): boolean {
  return Object.entries(cost).every(([g, n]) => have(c, s, city, g) >= n);
}

function have(c: CastleContent, s: CastleState, city: string | undefined, good: string): number {
  if (c.isTreasury(good)) return s.treasury[good] ?? 0;
  return city === undefined ? 0 : (s.cities[city]?.goods[good] ?? 0);
}

function pay(
  c: CastleContent,
  s: CastleState,
  city: string | undefined,
  cost: Readonly<Record<string, number>>,
): void {
  for (const [g, n] of Object.entries(cost)) {
    if (c.isTreasury(g)) s.treasury[g] = (s.treasury[g] ?? 0) - n;
    else if (city !== undefined) {
      const goods = s.cities[city]?.goods;
      if (goods) goods[g] = (goods[g] ?? 0) - n;
    }
  }
}

// ---------------------------------------------------------------- new castle

export function createCastleState(c: CastleContent, ctx: CastleContext, seed: number): CastleState {
  const bal = c.pack.balance;
  const s: CastleState = {
    version: 1,
    rngState: seed | 0,
    turn: 1,
    used: 0,
    extra: 0,
    tiles: {},
    cityOf: {},
    cities: {},
    treasury: {},
    hand: [],
    handMax: bal.startHand,
    offer: [],
    overflow: [],
    tokens: { reroll: 0, choose: 0, move: 0 },
    deadlocks: [],
    groups: [],
    enemies: [],
    sieges: [],
    delayed: [],
    pending: [],
    rewards: 0,
    era: 0,
    eraTurns: [],
    quietUntil: 0,
    nextRaid: bal.firstRaid,
    nextId: 1,
    harvest: {},
    unlocked: [],
    market: {},
    world: { open: false, regions: [], explored: [], places: [] },
    assaults: [],
    carts: [],
    notes: emptyNotes(),
    chronicle: [],
    flows: [],
  };
  const rng = createRng(s.rngState);
  const d: CastleDraft = { s, c, ctx, rng, events: [] };
  for (const t of c.pack.start) {
    s.tiles[key(t.at[0], t.at[1])] = {
      type: t.type,
      rot: t.rot,
      land: t.land,
      wall: 0,
      buildings: {},
    };
  }
  syncCities(c, s);
  const a = analysisOf(c, s);
  const keepPlot = plotsAt(c, s, KEEP_KEY, a).find((p) => p.kind === 'city' && p.active);
  const keepTile = s.tiles[KEEP_KEY];
  if (keepPlot && keepTile) keepTile.buildings[keepPlot.id] = { id: c.keep.id };
  const keep = keepCityId(c, s);
  for (const [g, n] of Object.entries(c.pack.startGoods)) addGood(c, s, keep, g, n);
  s.groups.push({ id: s.nextId++, at: KEEP_KEY, units: { ...c.pack.startArmy }, moved: false });
  for (const l of c.pack.lands)
    if (l.harvest) s.harvest[l.id] = { clean: 0, open: false, refresh: 0 };
  openWorld(d);
  gainTile(d, drawTile(d));
  spawnRaids(d);
  recordUnlocks(d);
  s.notes = emptyNotes();
  s.rngState = rng.state();
  return s;
}

// ---------------------------------------------------------------- tiles

/** A random tile that fits somewhere (redrawn for free otherwise). */
export function drawTile(d: CastleDraft): HandTile {
  const { c, s, rng } = d;
  const types = c.pack.tiles
    .map((t) => ({ id: t.id, weight: tileChance(c, s, t) }))
    .filter((t) => t.weight > 0);
  const lands = c.pack.lands.filter((l) => l.weight > 0);
  const weighted = <T extends { weight: number }>(list: readonly T[]): T => {
    const total = list.reduce((sum, x) => sum + x.weight, 0);
    let r = rng.next() * total;
    for (const x of list) {
      r -= x.weight;
      if (r < 0) return x;
    }
    return rng.pick(list);
  };
  let tile: HandTile = { type: '', rot: 0, land: '' };
  let redrawn = 0;
  const spots = candidates(s.tiles);
  for (let i = 0; i < 40; i++) {
    tile = { type: weighted(types).id, rot: rng.int(0, 4), land: weighted(lands).id };
    if (spots.some((k) => [0, 1, 2, 3].some((rot) => tileFits(c, s, { ...tile, rot }, k)))) break;
    redrawn++;
  }
  d.events.push({ type: 'tileDrawn', redrawn });
  return tile;
}

function gainTile(d: CastleDraft, t: HandTile): void {
  const s = d.s;
  if (s.hand.length < s.handMax) s.hand.push(t);
  else s.overflow = [...s.hand, t];
}

const signature = (f: { kind: string; tiles: ReadonlySet<string> }): string =>
  `${f.kind}:${[...f.tiles].sort().join(';')}`;

/** After the map changed: cities resync; closed features and deadlocked gaps are noted. */
function afterMapChange(
  d: CastleDraft,
  closedBefore: ReadonlySet<string>,
  monksBefore: ReadonlyMap<string, number>,
): void {
  const { c, s } = d;
  syncCities(c, s);
  const a = analysisOf(c, s);
  for (const f of a.features) {
    if (!f.closed || closedBefore.has(signature(f))) continue;
    if (f.kind === 'C') {
      s.notes.citiesClosed++;
      const city = s.cityOf[f.nodes[0] ?? ''];
      d.events.push({ type: 'cityClosed', city: city ?? '', size: f.size });
    } else {
      s.notes.roadsClosed++;
      d.events.push({ type: 'roadClosed', size: f.size, gold: Math.ceil(f.size / 2) });
    }
  }
  for (const [k, n] of a.monasteries) {
    if (n === 8 && monksBefore.get(k) !== 8) d.events.push({ type: 'monastery', at: k });
  }
  const dead = deadSpots(c.tileTypes, s.tiles, fixedFaces(s));
  for (const f of a.features) {
    if (f.kind !== 'C') continue;
    for (const [k, dir] of f.gaps) {
      const id = `${k}|${dir}`;
      if (!dead.has(neighbour(k, dir)) || s.deadlocks.includes(id)) continue;
      s.deadlocks.push(id);
      s.tokens.move++;
      d.events.push({ type: 'tokenGained', token: 'move', reason: 'deadlock' });
    }
  }
}

function closedSignatures(d: CastleDraft): { closed: Set<string>; monks: Map<string, number> } {
  const a = analysisOf(d.c, d.s);
  return {
    closed: new Set(a.features.filter((f) => f.closed).map(signature)),
    monks: new Map(a.monasteries),
  };
}

// ---------------------------------------------------------------- actions

function spend(d: CastleDraft): void {
  if (actionsLeft(d.c, d.s) <= 0) fail('noActions');
  d.s.used++;
}

/** Checks there is an action left; spends it only once the order is understood. */
function needAction(d: CastleDraft): void {
  if (actionsLeft(d.c, d.s) <= 0) fail('noActions');
}

function addSoldiers(d: CastleDraft, at: string, unit: string, count: number): void {
  const s = d.s;
  const g = s.groups.find((x) => x.at === at && !x.moved);
  if (g) g.units[unit] = (g.units[unit] ?? 0) + count;
  else s.groups.push({ id: s.nextId++, at, units: { [unit]: count }, moved: true });
  d.events.push({ type: 'recruited', at, unit, count });
}

function plotOf(d: CastleDraft, at: string, plotId: string) {
  const t = d.s.tiles[at];
  if (!t) fail('illegal');
  const plot = plotsAt(d.c, d.s, at, analysisOf(d.c, d.s)).find((p) => p.id === plotId);
  if (!plot) fail('illegal');
  return { t, plot };
}

/** A barracks standing on this tile, and the city it belongs to. */
function barracksCity(d: CastleDraft, at: string): string | undefined {
  const { c, s } = d;
  const t = s.tiles[at];
  if (!t) return undefined;
  const a = analysisOf(c, s);
  for (const plot of plotsAt(c, s, at, a)) {
    const b = t.buildings[plot.id];
    if (!b || !c.building(b.id)?.barracks) continue;
    const city = homeCity(c, s, at, plot, a) ?? citiesAt(c, s, at, a)[0]?.id ?? '';
    if (running(s, city, { at, plot, building: b })) return city;
  }
  return undefined;
}

function finishOrder(d: CastleDraft, o: DelayedOrder): void {
  const { c, s } = d;
  switch (o.kind) {
    case 'build': {
      const b = s.tiles[o.at]?.buildings[o.plot];
      if (b?.id === o.building) {
        delete b.site;
        s.notes.built.push(b.id);
      }
      d.events.push({ type: 'delayedDone', order: 'build', building: o.building });
      return;
    }
    case 'repair': {
      const b = s.tiles[o.at]?.buildings[o.plot];
      if (b) delete b.damaged;
      d.events.push({ type: 'delayedDone', order: 'repair', ...(b ? { building: b.id } : {}) });
      return;
    }
    case 'wall': {
      const t = s.tiles[o.at];
      if (t) t.wall = 0;
      d.events.push({ type: 'delayedDone', order: 'wall' });
      return;
    }
    case 'recruit': {
      const u = c.unit(o.unit);
      if (u) addSoldiers(d, o.at, o.unit, u.count);
      d.events.push({ type: 'delayedDone', order: 'recruit' });
      return;
    }
    case 'upgrade': {
      const b = s.tiles[o.at]?.buildings[o.plot];
      if (b) b.level = levelOf(b) + 1;
      d.events.push({ type: 'delayedDone', order: 'upgrade', ...(b ? { building: b.id } : {}) });
      return;
    }
    case 'goods':
      // The city may have joined another one meanwhile: then the keep gets them.
      addGood(c, s, s.cities[o.to] ? o.to : keepCityId(c, s), o.good, o.amount);
      d.events.push({ type: 'delayedDone', order: 'goods' });
      return;
    case 'role': {
      const city = s.cities[o.city];
      if (city) city.role = o.role;
      d.events.push({ type: 'delayedDone', order: 'role' });
      return;
    }
  }
}

function checkProducers(d: CastleDraft): void {
  const { c, s, ctx } = d;
  const bal = c.pack.balance;
  for (const l of c.pack.lands) {
    const h = s.harvest[l.id];
    if (!h || h.open || !l.harvest) continue;
    if (
      h.clean >= bal.producerHarvests &&
      ctx.wordMastery([l.harvest.itemId]) >= bal.producerWord
    ) {
      h.open = true;
      h.refresh = s.turn + bal.refreshEvery;
      const b = c.producerFor(l.id);
      if (b) d.events.push({ type: 'unlocked', building: b.id });
    }
  }
}

/**
 * Unlocks are permanent: a building whose words are known, or that already
 * stands, stays unlocked when words fade. (Producers keep theirs in `harvest`.)
 */
function recordUnlocks(d: CastleDraft): void {
  const { c, s, ctx } = d;
  const standing = new Set(
    Object.values(s.tiles).flatMap((t) => Object.values(t.buildings).map((b) => b.id)),
  );
  for (const b of c.pack.buildings) {
    if (b.unlock?.kind !== 'words' || s.unlocked.includes(b.id)) continue;
    const learnt = buildingUnlocked(c, s, ctx, b);
    if (!learnt && !standing.has(b.id)) continue;
    s.unlocked.push(b.id);
    if (!standing.has(b.id)) d.events.push({ type: 'unlocked', building: b.id });
  }
}

function apply(d: CastleDraft, action: CastleAction): void {
  const { c, s, ctx } = d;
  const bal = c.pack.balance;
  switch (action.type) {
    case 'tileTest': {
      if (action.score < bal.testPass) return;
      if (action.score >= 1 || s.tokens.choose > 0) {
        if (action.score < 1) s.tokens.choose--;
        s.offer = [drawTile(d), drawTile(d), drawTile(d)];
        return;
      }
      gainTile(d, drawTile(d));
      return;
    }
    case 'practice': {
      if (action.score >= bal.practicePass && s.extra < bal.extraActions) {
        s.extra++;
        d.events.push({ type: 'extraAction', extra: s.extra });
      }
      return;
    }
    case 'pickOffer': {
      const t = s.offer[action.index];
      if (!t) fail('noTile');
      s.offer = [];
      gainTile(d, t);
      return;
    }
    case 'dropTile': {
      if (!s.overflow[action.index]) fail('noTile');
      s.hand = s.overflow.filter((_, i) => i !== action.index);
      s.overflow = [];
      return;
    }
    case 'reroll': {
      if (s.tokens.reroll <= 0) fail('noToken');
      if (!s.hand[action.index]) fail('noTile');
      s.tokens.reroll--;
      s.hand[action.index] = drawTile(d);
      return;
    }
    case 'place': {
      const t = s.hand[action.index];
      if (!t) fail('noTile');
      const face = { ...t, rot: ((action.rot % 4) + 4) % 4 };
      if (!tileFits(c, s, face, action.at)) fail('illegal');
      spend(d);
      const before = closedSignatures(d);
      // A new tiles object: the map analysis is cached per tiles object.
      s.tiles = { ...s.tiles, [action.at]: { ...face, wall: 0, buildings: {} } };
      s.hand.splice(action.index, 1);
      s.notes.placed++;
      d.events.push({ type: 'placed', at: action.at });
      afterMapChange(d, before.closed, before.monks);
      return;
    }
    case 'lift': {
      if (s.tokens.move <= 0) fail('noToken');
      if (liftBlock(c, s, action.at) !== undefined) fail('cannotLift');
      const t = s.tiles[action.at];
      if (!t) fail('cannotLift');
      const before = closedSignatures(d);
      s.tokens.move--;
      s.tiles = { ...s.tiles };
      dropKey(s.tiles, action.at);
      s.hand.push({ type: t.type, rot: t.rot, land: t.land });
      d.events.push({ type: 'lifted', at: action.at });
      afterMapChange(d, before.closed, before.monks);
      return;
    }
    case 'build': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      if (!plot.active || t.buildings[plot.id]) fail('notFree');
      const b = c.building(action.building);
      if (!b || b.keep) fail('unknown');
      if (!standsOn(c, b, t, plot.kind)) fail('wrongLand');
      if (!buildingUnlocked(c, s, ctx, b)) fail('locked');
      const city = homeCity(c, s, action.at, plot, analysisOf(c, s));
      if (!canAfford(c, s, city, b.cost)) fail('cannotAfford');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'build' });
        return;
      }
      spend(d);
      pay(c, s, city, b.cost);
      if (action.said === 'ok') {
        t.buildings[plot.id] = { id: b.id };
        s.notes.built.push(b.id);
        d.events.push({ type: 'built', at: action.at, building: b.id });
      } else {
        t.buildings[plot.id] = { id: b.id, site: true };
        s.delayed.push({ kind: 'build', at: action.at, plot: plot.id, building: b.id });
        d.events.push({ type: 'delayed', order: 'build' });
      }
      return;
    }
    case 'repair': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      const placed = t.buildings[plot.id];
      if (!placed?.damaged) fail('notDamaged');
      if (s.delayed.some((o) => o.kind === 'repair' && o.at === action.at && o.plot === plot.id))
        fail('busy');
      const city = homeCity(c, s, action.at, plot, analysisOf(c, s));
      if (!canAfford(c, s, city, bal.buildingRepair)) fail('cannotAfford');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'repair' });
        return;
      }
      spend(d);
      pay(c, s, city, bal.buildingRepair);
      if (action.said === 'ok') {
        delete placed.damaged;
        d.events.push({ type: 'repaired', at: action.at, building: placed.id });
      } else {
        s.delayed.push({ kind: 'repair', at: action.at, plot: plot.id });
        d.events.push({ type: 'delayed', order: 'repair' });
      }
      return;
    }
    case 'upgrade': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      const placed = t.buildings[plot.id];
      if (!placed || !working(placed)) fail('illegal');
      const cost = levelCost(c, placed);
      if (!cost) fail('topLevel');
      if (s.delayed.some((o) => o.kind === 'upgrade' && o.at === action.at && o.plot === plot.id))
        fail('busy');
      const city = homeCity(c, s, action.at, plot, analysisOf(c, s));
      if (!canAfford(c, s, city, cost)) fail('cannotAfford');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'upgrade' });
        return;
      }
      spend(d);
      pay(c, s, city, cost);
      if (action.said === 'ok') {
        placed.level = levelOf(placed) + 1;
        d.events.push({
          type: 'upgraded',
          at: action.at,
          building: placed.id,
          level: placed.level,
        });
      } else {
        s.delayed.push({ kind: 'upgrade', at: action.at, plot: plot.id });
        d.events.push({ type: 'delayed', order: 'upgrade' });
      }
      return;
    }
    case 'pause': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      const placed = t.buildings[plot.id];
      const b = placed && c.building(placed.id);
      if (!b || !eats(b)) fail('illegal');
      if (action.off) placed.off = true;
      else delete placed.off;
      d.events.push({ type: 'paused', building: b.id, off: action.off });
      return;
    }
    case 'vital': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      const placed = t.buildings[plot.id];
      const b = placed && c.building(placed.id);
      if (!b || !eats(b)) fail('illegal');
      const a = analysisOf(c, s);
      const city =
        plot.kind === 'city' ? cityOfPlot(s, a, plot) : deliveryCity(c, s, action.at, placed, a);
      const home = city === undefined ? undefined : s.cities[city];
      if (!home) fail('noCity');
      home.vital = spotOf(action.at, plot.id);
      if (home.hungry !== undefined) home.hungry = home.vital;
      return;
    }
    case 'clear': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      const placed = t.buildings[plot.id];
      if (!placed || !c.building(placed.id)?.make || !exhausted(c, t)) fail('notEmpty');
      dropKey(t.buildings, plot.id);
      s.delayed = s.delayed.filter(
        (o) => !('plot' in o && o.at === action.at && o.plot === plot.id),
      );
      d.events.push({ type: 'cleared', building: placed.id });
      return;
    }
    case 'plough': {
      const t = s.tiles[action.at];
      if (!t?.wear || c.land(t.land)?.wear?.kind !== 'plough') fail('notDue');
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'plough' });
        return;
      }
      delete t.wear;
      d.events.push({ type: 'ploughed', at: action.at });
      return;
    }
    case 'trade': {
      const a = analysisOf(c, s);
      const city = s.cities[action.city];
      if (!city || marketLevel(c, s, action.city, a) === 0) fail('noMarket');
      const gold = lotPrice(c, s, action.city, action.good, action.sell, a);
      if (gold === undefined || gold <= 0) fail('noMarket');
      const lot = bal.marketLot;
      const have = city.goods[action.good] ?? 0;
      if (action.sell ? have < lot : (s.treasury.gold ?? 0) < gold) fail('notEnough');
      city.goods[action.good] = have + (action.sell ? -lot : lot);
      s.treasury.gold = (s.treasury.gold ?? 0) + (action.sell ? gold : -gold);
      const moved = (s.market[action.good] ?? 0) + (action.sell ? 1 : -1);
      if (moved === 0) dropKey(s.market, action.good);
      else s.market[action.good] = moved;
      d.events.push({
        type: 'traded',
        good: action.good,
        amount: lot,
        gold,
        sold: action.sell,
      });
      return;
    }
    case 'sendGoods': {
      const { from, to, good, amount } = action;
      const a = analysisOf(c, s);
      const store = s.cities[from]?.goods;
      if (!store || !s.cities[to]) fail('noCity');
      if (from === to) fail('illegal');
      if (c.isTreasury(good) || !Number.isInteger(amount) || amount < 2) fail('illegal');
      if ((store[good] ?? 0) < amount) fail('notEnough');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'send' });
        return;
      }
      spend(d);
      // Without a road a cart has to find its way across the land.
      if (!joined(c, s, from, to, a)) {
        sendCart(d, from, good, amount, { city: to }, action.said);
        return;
      }
      store[good] = (store[good] ?? 0) - amount;
      if (action.said === 'ok') {
        addGood(c, s, to, good, amount);
        d.events.push({ type: 'goodsSent', from, to, good, amount });
      } else {
        s.delayed.push({ kind: 'goods', to, good, amount });
        d.events.push({ type: 'delayed', order: 'send' });
      }
      return;
    }
    case 'wall': {
      const t = s.tiles[action.at];
      if (!t || t.wall <= 0) fail('notDamaged');
      if (s.sieges.some((x) => x.at === action.at)) fail('besieged');
      if (s.delayed.some((o) => o.kind === 'wall' && o.at === action.at)) fail('busy');
      const city = citiesAt(c, s, action.at, analysisOf(c, s))[0]?.id;
      if (!canAfford(c, s, city, bal.wallRepair)) fail('cannotAfford');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'wall' });
        return;
      }
      spend(d);
      pay(c, s, city, bal.wallRepair);
      if (action.said === 'ok') {
        t.wall = 0;
        d.events.push({ type: 'repaired', at: action.at });
      } else {
        s.delayed.push({ kind: 'wall', at: action.at });
        d.events.push({ type: 'delayed', order: 'wall' });
      }
      return;
    }
    case 'recruit': {
      const u = c.unit(action.unit);
      if (!u) fail('unknown');
      const city = barracksCity(d, action.at);
      if (city === undefined) fail('noBarracks');
      const cost = { gold: u.gold, [u.weapon]: u.count };
      if (!canAfford(c, s, city, cost)) fail('cannotAfford');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'recruit' });
        return;
      }
      spend(d);
      pay(c, s, city, cost);
      if (action.said === 'ok') addSoldiers(d, action.at, u.id, u.count);
      else {
        s.delayed.push({ kind: 'recruit', at: action.at, unit: u.id });
        d.events.push({ type: 'delayed', order: 'recruit' });
      }
      return;
    }
    case 'role': {
      const city = s.cities[action.city];
      if (!city) fail('noCity');
      const role = c.role(action.role);
      if (!role) fail('noRole');
      if (city.role !== undefined || s.delayed.some((o) => o.kind === 'role' && o.city === city.id))
        fail('busy');
      const a = analysisOf(c, s);
      const f = featureOfCity(s, a, city.id);
      if (f === undefined || !a.features[f]?.closed) fail('noCity');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'role' });
        return;
      }
      spend(d);
      if (action.said === 'ok') {
        city.role = role.id;
        d.events.push({ type: 'roleChosen', city: city.id, role: role.id });
      } else {
        s.delayed.push({ kind: 'role', city: city.id, role: role.id });
        d.events.push({ type: 'delayed', order: 'role' });
      }
      return;
    }
    case 'harvest': {
      const t = s.tiles[action.at];
      const land = t ? c.land(t.land) : undefined;
      if (!t || !land?.harvest || !hasOpenLand(c.tileTypes, t)) fail('notHarvestable');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'harvest' });
        return;
      }
      spend(d);
      const amount = action.said === 'ok' ? bal.harvestOk : bal.harvestSlip;
      const city = nearestCity(s, action.at, analysisOf(c, s));
      addGood(c, s, city, land.harvest.good, amount);
      const h = s.harvest[land.id] ?? { clean: 0, open: false, refresh: 0 };
      if (action.said === 'ok') h.clean++;
      s.harvest[land.id] = h;
      d.events.push({
        type: 'harvested',
        at: action.at,
        good: land.harvest.good,
        amount,
        ...(city !== undefined ? { city } : {}),
      });
      return;
    }
    case 'refresh': {
      const h = s.harvest[action.land];
      if (!h?.open || h.refresh > s.turn) fail('notDue');
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'refresh' });
        return;
      }
      h.refresh = s.turn + bal.refreshEvery;
      d.events.push({ type: 'refreshed', land: action.land });
      return;
    }
    case 'route': {
      const { t, plot } = plotOf(d, action.at, action.plot);
      const placed = t.buildings[plot.id];
      if (!placed || plot.kind !== 'land') fail('illegal');
      if (!connections(c, s, action.at, analysisOf(c, s)).some((x) => x.city === action.city))
        fail('noCity');
      placed.route = action.city;
      d.events.push({ type: 'routed', at: action.at, city: action.city });
      return;
    }
    case 'move': {
      const g = s.groups.find((x) => x.id === action.group);
      if (!g) fail('noSuchGroup');
      if (g.moved) fail('moved');
      if (!reach(c, s, g.at, groupMovement(c, g)).has(action.to)) fail('unreachable');
      g.at = action.to;
      g.moved = true;
      d.events.push({ type: 'groupMoved', group: g.id, to: action.to });
      // Inside a besieged city's walls they join its defenders; anywhere else they attack.
      const enemy = s.enemies.find(
        (e) => e.at === action.to && !(siegeOf(s, e.id) && isWalled(c, s.tiles[action.to])),
      );
      if (enemy) attack(d, g, enemy);
      return;
    }
    case 'sally': {
      const g = s.groups.find((x) => x.id === action.group);
      if (!g) fail('noSuchGroup');
      if (g.moved) fail('moved');
      const enemy = s.enemies.find((e) => e.id === action.enemy);
      if (!enemy) fail('unknown');
      const near =
        enemy.at === g.at || [0, 1, 2, 3].some((dir) => neighbour(g.at, dir) === enemy.at);
      if (!near) fail('unreachable');
      if (siegeOf(s, enemy.id) && isWalled(c, s.tiles[g.at])) fail('besieged');
      g.moved = true;
      attack(d, g, enemy);
      return;
    }
    case 'tactic':
      orderTactic(d, action.enemy, action.tactic, action.said);
      return;
    case 'split': {
      const g = s.groups.find((x) => x.id === action.group);
      if (!g) fail('noSuchGroup');
      const take: Units = {};
      for (const [u, n] of Object.entries(action.units)) {
        if (!Number.isInteger(n) || n < 0 || n > (g.units[u] ?? 0)) fail('illegal');
        if (n > 0) take[u] = n;
      }
      const moving = soldiers(take);
      if (moving < 1 || moving >= soldiers(g.units)) fail('illegal');
      for (const [u, n] of Object.entries(take)) {
        g.units[u] = (g.units[u] ?? 0) - n;
        if (g.units[u] === 0) dropKey(g.units, u);
      }
      s.groups.push({
        id: s.nextId++,
        at: g.at,
        units: take,
        moved: g.moved,
        ...(g.food !== undefined ? { food: g.food } : {}),
        ...(g.hungry !== undefined ? { hungry: g.hungry } : {}),
      });
      d.events.push({ type: 'groupsSplit', group: g.id, soldiers: moving });
      return;
    }
    case 'merge': {
      const gs = s.groups.filter((g) => g.at === action.at);
      const [first, ...rest] = gs;
      if (!first || rest.length === 0) fail('noSuchGroup');
      for (const g of rest) {
        for (const [u, n] of Object.entries(g.units)) first.units[u] = (first.units[u] ?? 0) + n;
        first.moved = first.moved || g.moved;
        if (g.food !== undefined) first.food = Math.min(first.food ?? g.food, g.food);
        if (g.hungry !== undefined) first.hungry = Math.max(first.hungry ?? 0, g.hungry);
        const kit = [...new Set([...(first.kit ?? []), ...(g.kit ?? [])])];
        if (kit.length > 0) first.kit = kit;
      }
      s.groups = s.groups.filter((g) => !rest.includes(g));
      d.events.push({ type: 'groupsJoined', soldiers: soldiers(first.units) });
      return;
    }
    case 'scout': {
      const p = placeById(s, action.place);
      if (p?.kind !== 'castle' || !c.report(p.report)) fail('unknown');
      if (p.scouted || p.misread === s.turn) fail('busy');
      if (!s.groups.some((g) => squares(g.at, p.at) <= 2)) fail('notScoutable');
      if (action.ok) p.scouted = true;
      else p.misread = s.turn;
      d.events.push({ type: 'scouted', place: p.id, ok: action.ok });
      return;
    }
    case 'equip': {
      const g = s.groups.find((x) => x.id === action.group);
      if (!g) fail('noSuchGroup');
      if (g.kit?.includes(action.kit)) fail('busy');
      const city = citiesAt(c, s, g.at, analysisOf(c, s))[0]?.id;
      if (city === undefined) fail('noCity');
      const cost = action.kit === 'ram' ? bal.ramCost : bal.ladderCost;
      if (!canAfford(c, s, city, cost)) fail('cannotAfford');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({
          type: 'misunderstood',
          order: action.kit === 'ram' ? 'makeRam' : 'makeLadders',
        });
        return;
      }
      spend(d);
      pay(c, s, city, cost);
      g.kit = [...(g.kit ?? []), action.kit];
      d.events.push({ type: 'equipped', group: g.id, kit: action.kit });
      return;
    }
    case 'besiege': {
      const g = s.groups.find((x) => x.id === action.group);
      const p = placeById(s, action.place);
      if (!g) fail('noSuchGroup');
      if (!p) fail('unknown');
      startAssault(d, g, p);
      return;
    }
    case 'assault':
      orderAttack(d, action.place, action.tactic, action.said);
      return;
    case 'retreat': {
      const x = assaultOn(s, action.place);
      if (!x) fail('unknown');
      s.assaults = s.assaults.filter((y) => y !== x);
      d.events.push({ type: 'retreated', place: action.place });
      return;
    }
    case 'cart': {
      const { from, good, amount, goal } = action;
      const store = s.cities[from]?.goods;
      if (!store) fail('noCity');
      if (c.isTreasury(good) || !Number.isInteger(amount) || amount < 2) fail('illegal');
      if ((store[good] ?? 0) < amount) fail('notEnough');
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'send' });
        return;
      }
      spend(d);
      sendCart(d, from, good, amount, goal, action.said);
      return;
    }
    case 'rebuild': {
      const p = checkRebuild(d, action.place);
      needAction(d);
      if (action.said === 'major') {
        d.events.push({ type: 'misunderstood', order: 'rebuild' });
        return;
      }
      spend(d);
      startRebuild(d, p, action.said);
      return;
    }
    case 'search':
      search(d, action.place, action.ok);
      return;
    case 'talk':
      talk(d, action.place, action.score);
      return;
    case 'barter':
      barter(d, action.place);
      return;
    case 'claimReward': {
      if (s.rewards <= 0) fail('noReward');
      if (action.reward === 'store') {
        if (s.handMax >= bal.handMax) fail('illegal');
        s.handMax++;
      } else s.tokens[action.reward]++;
      s.rewards--;
      const keep = keepCityId(c, s);
      for (const [g, n] of Object.entries(bal.victoryReward)) addGood(c, s, keep, g, n);
      d.events.push({ type: 'rewardClaimed', reward: action.reward });
      return;
    }
    case 'buyToken': {
      const cost = { [c.pack.knowledge]: bal.tokenPrice[action.token] };
      if (!canAfford(c, s, undefined, cost)) fail('cannotAfford');
      pay(c, s, undefined, cost);
      s.tokens[action.token]++;
      d.events.push({ type: 'tokenGained', token: action.token, reason: 'bought' });
      return;
    }
    case 'advanceEra': {
      const era = nextEra(c, s);
      if (!era) fail('unknown');
      if (LEVELS.indexOf(ctx.level) < LEVELS.indexOf(era.level)) fail('locked');
      if (upgradesOf(s) < era.upgrades) fail('fewUpgrades');
      if (!canAfford(c, s, undefined, era.cost)) fail('cannotAfford');
      pay(c, s, undefined, era.cost);
      s.era++;
      s.eraTurns.push(s.turn);
      d.events.push({ type: 'eraReached', era: era.id });
      return;
    }
    case 'battleRound': {
      const b = s.battle;
      if (!b || b.result) fail('battle');
      const m =
        action.said === 'ok'
          ? 1 + bal.battleRight
          : action.said === 'minor'
            ? 1 + bal.battleSlip
            : action.said === 'major'
              ? 1 + bal.battleWrong
              : 1;
      battleRound(d, m);
      return;
    }
    case 'battleFinish': {
      if (!s.battle || s.battle.result) fail('battle');
      fightOut(d);
      return;
    }
    case 'battleClose': {
      if (!s.battle?.result) fail('battle');
      closeBattle(d);
      return;
    }
    case 'learned':
      return;
    case 'endTurn':
      endTurn(d);
      return;
  }
}

function endTurn(d: CastleDraft): void {
  const { c, s, ctx } = d;
  const bal = c.pack.balance;
  const orders = s.delayed;
  s.delayed = [];
  for (const o of orders) finishOrder(d, o);
  siegeStep(d);
  assaultStep(d);
  cartsStep(d);
  raidWhims(d);
  for (const e of [...s.enemies]) {
    if (s.enemies.includes(e) && !s.pending.some((p) => p.enemy === e.id)) moveEnemy(d, e);
  }
  if (s.enemies.length === 0 && s.turn >= s.quietUntil && s.turn >= s.nextRaid) {
    spawnRaids(d);
    s.nextRaid = s.turn + bal.raidEvery;
  }
  for (const p of rebuildStep(d)) newCity(d, p);
  livePlaces(d);
  s.chronicle.unshift(chronicleEntry(c, s, ctx));
  s.chronicle = s.chronicle.slice(0, 40);
  d.events.push({ type: 'turnEnded', turn: s.turn });
  s.turn++;
  s.used = 0;
  s.extra = 0;
  for (const g of s.groups) g.moved = false;
  for (const [i, t] of s.eraTurns.entries()) {
    const era = c.pack.eras[i];
    if (era && s.turn === t + bal.eraDelay) d.events.push({ type: 'foesFollow', era: era.id });
  }
  s.notes = emptyNotes();
  s.flows = income(c, s);
  nextBattle(d);
}

/** A rebuilt ruin is a city of ours: its square becomes a tile like any other. */
function newCity(d: CastleDraft, p: Place): void {
  const { c, s } = d;
  const before = closedSignatures(d);
  s.world.places = s.world.places.filter((x) => x !== p);
  s.tiles = { ...s.tiles, [p.at]: { ...p.face, wall: 0, buildings: {} } };
  s.notes.rebuilt = p.name;
  d.events.push({ type: 'rebuilt', name: p.name, at: p.at });
  afterMapChange(d, before.closed, before.monks);
  const city = citiesAt(c, s, p.at, analysisOf(c, s))[0]?.id;
  for (const [g, n] of Object.entries(p.store ?? {})) addGood(c, s, city, g, n);
}
