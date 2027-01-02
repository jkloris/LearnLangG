import { addGood, removeSoldiers, soldiers } from './army.js';
import type { CastleContent } from './content.js';
import { recoverPrices } from './market.js';
import {
  analysisOf,
  citiesAt,
  cityIdOf,
  citiesByAge,
  deliveryCity,
  cityOfPlot,
  landLeft,
  levelOf,
  nearestCity,
  plotsAt,
  spotOf,
  storageOf,
  working,
} from './map.js';
import type { Building } from './schema.js';
import type { CastleState, Flow, Group, PlacedBuilding } from './state.js';
import { hasOpenLand, neighbour, type Analysis } from './tiles.js';
import { placeAt } from './world.js';

/**
 * Income at the start of a turn: cities feed their buildings (without food
 * all but one stop), producers deliver to their city and wear the land, plains
 * feed closed cities, roads pay gold, monasteries knowledge; then processors
 * convert, soldiers eat and storage limits apply.
 */

/** A producer whose word is due again stands still until it is answered. */
export function producerPaused(s: CastleState, b: Building): boolean {
  if (b.unlock?.kind !== 'harvest') return false;
  const h = s.harvest[b.unlock.land];
  return !!h && h.open && h.refresh <= s.turn;
}

export interface Standing {
  readonly at: string;
  /** Its address, "x,y|plot". */
  readonly spot: string;
  readonly placed: PlacedBuilding;
  readonly building: Building;
  /** Where it delivers and takes its inputs from. */
  readonly city: string | undefined;
}

/**
 * Every building at work with the city it serves (paused ones are not).
 * `sites` counts those still being built: they are done when the turn ends.
 */
export function standingBuildings(
  c: CastleContent,
  s: CastleState,
  a: Analysis,
  sites = false,
): Standing[] {
  const out: Standing[] = [];
  for (const k of Object.keys(s.tiles).sort()) {
    const t = s.tiles[k];
    if (!t) continue;
    for (const plot of plotsAt(c, s, k, a)) {
      const placed = t.buildings[plot.id];
      if (!placed || placed.off) continue;
      if (!working(placed) && !(sites && placed.site && !placed.damaged)) continue;
      const building = c.building(placed.id);
      if (!building) continue;
      const city = plot.kind === 'city' ? cityOfPlot(s, a, plot) : deliveryCity(c, s, k, placed, a);
      out.push({ at: k, spot: spotOf(k, plot.id), placed, building, city });
    }
  }
  return out;
}

// ---------------------------------------------------------------- food

/** Buildings with people in them eat; the keep and storehouses don't. */
export const eats = (b: Building): boolean => !b.keep && b.storage === 0;

/** Whether a producer has nothing to do: its word is due, or its land is used up. */
function still(c: CastleContent, s: CastleState, x: Standing): boolean {
  if (!x.building.make) return false;
  if (producerPaused(s, x.building) || x.placed.rest) return true;
  const t = s.tiles[x.at];
  return !!t && landLeft(c, t) <= 0;
}

export interface CityFood {
  readonly city: string;
  /** Buildings that eat now, and what they and the free ones need. */
  readonly eaters: readonly Standing[];
  readonly need: number;
  readonly have: number;
  /** The building that works on without food. */
  readonly vital: string | undefined;
}

/** What each city's buildings will eat at the next income, and what it has. */
export function cityFood(
  c: CastleContent,
  s: CastleState,
  standing = standingBuildings(c, s, analysisOf(c, s), true),
): CityFood[] {
  const bal = c.pack.balance;
  return citiesByAge(s).map((city) => {
    const eaters = standing.filter(
      (x) => x.city === city.id && eats(x.building) && !still(c, s, x),
    );
    const marked = eaters.find((x) => x.spot === city.vital);
    const farm = eaters.find((x) => x.building.make && c.pack.food.includes(x.building.make.good));
    return {
      city: city.id,
      eaters,
      need: Math.ceil(Math.max(0, eaters.length - bal.freeBuildings) / bal.buildingsPerFood),
      have: c.pack.food.reduce((sum, g) => sum + (city.goods[g] ?? 0), 0),
      vital: (marked ?? farm ?? eaters[0])?.spot,
    };
  });
}

/** Feeds each city's buildings; returns the spots that stop for want of food. */
function feedBuildings(
  c: CastleContent,
  s: CastleState,
  standing: readonly Standing[],
  flows: Flow[],
): Set<string> {
  const stopped = new Set<string>();
  for (const f of cityFood(c, s, [...standing])) {
    const city = s.cities[f.city];
    if (!city) continue;
    delete city.hungry;
    if (f.need === 0) continue;
    if (f.have < f.need && f.vital !== undefined) {
      city.hungry = f.vital;
      for (const x of f.eaters) if (x.spot !== f.vital) stopped.add(x.spot);
      flows.push({
        kind: 'starved',
        city: f.city,
        amount: f.need - f.have,
        count: f.eaters.length - 1,
      });
      continue;
    }
    let eat = f.need;
    for (const good of c.pack.food) {
      const n = Math.min(eat, city.goods[good] ?? 0);
      if (n <= 0) continue;
      city.goods[good] = (city.goods[good] ?? 0) - n;
      eat -= n;
      flows.push({ kind: 'fed', city: f.city, good, amount: n });
    }
  }
  return stopped;
}

// ---------------------------------------------------------------- land

/** A producer works its land: what it gets, and the land it uses up. */
function workLand(c: CastleContent, s: CastleState, x: Standing, flows: Flow[]): number {
  const t = s.tiles[x.at];
  const amount = (x.building.make?.amount ?? 0) * levelOf(x.placed);
  const wear = t ? c.land(t.land)?.wear : undefined;
  if (!t || !wear) return amount;
  const used = t.wear ?? 0;
  const got = wear.kind === 'plough' ? amount : Math.min(amount, wear.stock - used);
  t.wear = used + (wear.kind === 'plough' ? 1 : got);
  if (t.wear >= wear.stock) {
    flows.push({ kind: `empty-${wear.kind}`, building: x.building.id });
    if (wear.kind === 'regrow') x.placed.rest = true;
  }
  return got;
}

/** Forests nobody cut this turn grow back; a resting producer starts again at half. */
function regrow(c: CastleContent, s: CastleState, cut: ReadonlySet<string>): void {
  for (const [k, t] of Object.entries(s.tiles)) {
    const wear = c.land(t.land)?.wear;
    if (wear?.kind !== 'regrow' || !t.wear || cut.has(k)) continue;
    t.wear = Math.max(0, t.wear - c.pack.balance.regrow);
    if (t.wear <= wear.stock / 2) for (const b of Object.values(t.buildings)) delete b.rest;
  }
}

export function income(c: CastleContent, s: CastleState): Flow[] {
  const a = analysisOf(c, s);
  const flows: Flow[] = [];
  const atWork = standingBuildings(c, s, a);
  const stopped = feedBuildings(c, s, atWork, flows);
  const standing = atWork.filter((x) => !stopped.has(x.spot));

  // Producers.
  const made = new Map<
    string,
    { city: string; good: string; amount: number; building: string; count: number }
  >();
  const paused = new Set<string>();
  const worked = new Set<string>();
  let cut = 0;
  for (const x of standing) {
    const make = x.building.make;
    if (!make) continue;
    if (producerPaused(s, x.building)) {
      paused.add(x.building.id);
      continue;
    }
    if (x.city === undefined) {
      cut++;
      continue;
    }
    if (still(c, s, x)) continue;
    const amount = workLand(c, s, x, flows);
    worked.add(x.at);
    addGood(c, s, x.city, make.good, amount);
    const k = `${x.city}|${x.building.id}`;
    const m = made.get(k) ?? {
      city: x.city,
      good: make.good,
      amount: 0,
      building: x.building.id,
      count: 0,
    };
    m.amount += amount;
    m.count++;
    made.set(k, m);
  }
  regrow(c, s, worked);
  for (const m of made.values()) flows.push({ kind: 'made', ...m });
  for (const id of paused) flows.push({ kind: 'paused', building: id });
  if (cut > 0) flows.push({ kind: 'cut', count: cut });

  // Plains next to closed cities.
  for (const [i, f] of a.features.entries()) {
    if (f.kind !== 'C' || !f.closed) continue;
    const city = cityIdOf(s, a, i);
    if (city === undefined) continue;
    const near = new Map<string, number>();
    const goodOf = new Map<string, string>();
    for (const k of f.tiles) {
      for (let d = 0; d < 4; d++) {
        const n = neighbour(k, d);
        const t = s.tiles[n];
        const fields = t ? c.land(t.land)?.fields : undefined;
        if (!t || !fields || !hasOpenLand(c.tileTypes, t)) continue;
        near.set(n, fields.amount);
        goodOf.set(n, fields.good);
      }
    }
    const byGood = new Map<string, number>();
    for (const [n, amount] of near) {
      const g = goodOf.get(n) ?? '';
      byGood.set(g, (byGood.get(g) ?? 0) + amount);
    }
    for (const [good, amount] of byGood) {
      addGood(c, s, city, good, amount);
      flows.push({ kind: 'fields', city, good, amount });
    }
  }

  // Gold and knowledge.
  const roads = a.features.filter((f) => f.kind === 'R' && f.closed);
  const roadGold = roads.reduce((sum, f) => sum + Math.ceil(f.size / 2), 0);
  if (roadGold > 0) {
    addGood(c, s, undefined, 'gold', roadGold);
    flows.push({ kind: 'roads', good: 'gold', amount: roadGold, count: roads.length });
  }
  const knowledge = c.pack.knowledge;
  const monks = [...a.monasteries.values()].filter((n) => n === 8).length;
  if (monks > 0) {
    addGood(c, s, undefined, knowledge, monks);
    flows.push({ kind: 'monastery', good: knowledge, amount: monks });
  }
  for (const city of citiesByAge(s)) {
    const effect = c.role(city.role ?? '')?.effect;
    if (effect === 'monastery') {
      addGood(c, s, undefined, knowledge, 1);
      flows.push({ kind: 'cloister', city: city.id, good: knowledge, amount: 1 });
    }
  }

  // Processors, in pack order, each once if its city has the inputs.
  const have = (city: string | undefined, good: string): number =>
    c.isTreasury(good)
      ? (s.treasury[good] ?? 0)
      : city === undefined
        ? 0
        : (s.cities[city]?.goods[good] ?? 0);
  const take = (city: string | undefined, good: string, n: number): void => {
    if (c.isTreasury(good)) s.treasury[good] = (s.treasury[good] ?? 0) - n;
    else if (city !== undefined) {
      const g = s.cities[city]?.goods;
      if (g) g[good] = (g[good] ?? 0) - n;
    }
  };
  for (const b of c.pack.buildings) {
    if (!b.process) continue;
    const runs = new Map<string, { done: number; idle: number }>();
    for (const x of standing) {
      if (x.building.id !== b.id) continue;
      const key = x.city ?? '';
      const r = runs.get(key) ?? { done: 0, idle: 0 };
      const input = Object.entries(b.process.input);
      let batches = 0;
      while (
        batches < levelOf(x.placed) &&
        x.city !== undefined &&
        input.every(([g, n]) => have(x.city, g) >= n)
      ) {
        for (const [g, n] of input) take(x.city, g, n);
        for (const [g, n] of Object.entries(b.process.output)) addGood(c, s, x.city, g, n);
        batches++;
      }
      if (batches > 0) r.done += batches;
      else r.idle++;
      runs.set(key, r);
    }
    for (const [city, r] of runs) {
      if (r.done > 0) flows.push({ kind: 'processed', city, building: b.id, count: r.done });
      if (r.idle > 0) flows.push({ kind: 'idle', city, building: b.id, count: r.idle });
    }
  }

  feedArmy(c, s, a, flows);

  // Storage limits per city.
  for (const city of citiesByAge(s)) {
    const cap = storageOf(c, s, city.id, a);
    for (const [g, n] of Object.entries(city.goods)) {
      if (n > cap) {
        city.goods[g] = cap;
        flows.push({ kind: 'lost', city: city.id, good: g, amount: n - cap });
      }
      if ((city.goods[g] ?? 0) < 0) city.goods[g] = 0;
    }
  }
  recoverPrices(c, s);
  return flows;
}

// ---------------------------------------------------------------- soldiers

/** What soldiers take from a store of food; returns what is missing. */
function eatFrom(c: CastleContent, store: Record<string, number>, need: number, flow: FoodFlow) {
  let left = need;
  for (const good of c.pack.food) {
    const n = Math.min(left, store[good] ?? 0);
    if (n <= 0) continue;
    store[good] = (store[good] ?? 0) - n;
    left -= n;
    flow(good, n);
  }
  return left;
}
type FoodFlow = (good: string, amount: number) => void;

/**
 * Soldiers eat. On own land from the closest city, then from the others;
 * in a ruin from its store; elsewhere what they carry. Without food they
 * fight worse, and from the second turn on some leave.
 */
function feedArmy(c: CastleContent, s: CastleState, a: Analysis, flows: Flow[]): void {
  const bal = c.pack.balance;
  const home = new Map<string, Group[]>();
  for (const g of s.groups) {
    if (s.tiles[g.at]) {
      const city = nearestCity(s, g.at, a) ?? '';
      home.set(city, [...(home.get(city) ?? []), g]);
      continue;
    }
    const need = Math.ceil(soldiers(g.units) / bal.soldiersPerFood);
    const store = placeAt(s, g.at)?.store;
    if (store && c.pack.food.reduce((n, good) => n + (store[good] ?? 0), 0) >= need) {
      eatFrom(c, store, need, (good, amount) => flows.push({ kind: 'eaten', good, amount }));
      delete g.hungry;
      continue;
    }
    const food = g.food ?? bal.armyFood;
    if (food > 0) {
      g.food = food - 1;
      delete g.hungry;
    } else goHungry(c, [g], flows, need, need);
  }
  for (const [city, groups] of home) {
    const count = groups.reduce((n, g) => n + soldiers(g.units), 0);
    const need = Math.ceil(count / bal.soldiersPerFood);
    const order = [city, ...citiesByAge(s).map((x) => x.id)].filter(
      (id, i, all) => all.indexOf(id) === i,
    );
    let left = need;
    for (const id of order) {
      const goods = s.cities[id]?.goods;
      if (goods && left > 0)
        left = eatFrom(c, goods, left, (good, amount) =>
          flows.push({ kind: 'eaten', city: id, good, amount }),
        );
    }
    for (const g of groups) {
      delete g.food;
      if (left === 0) delete g.hungry;
    }
    // In a siege the camp outside already starves them (siege.ts).
    const shut = s.sieges.some((x) => citiesAt(c, s, x.into ?? x.at, a).some((y) => y.id === city));
    if (left > 0) goHungry(c, groups, flows, left, need, shut ? 0 : undefined);
  }
  s.groups = s.groups.filter((g) => soldiers(g.units) > 0);
}

function goHungry(
  c: CastleContent,
  groups: readonly Group[],
  flows: Flow[],
  missing: number,
  need: number,
  loss = c.pack.balance.hungryLoss,
): void {
  flows.push({ kind: 'hungry', amount: missing, count: need });
  let gone = 0;
  for (const g of groups) {
    g.hungry = (g.hungry ?? 0) + 1;
    if (g.hungry < 2 || loss === 0) continue;
    const before = soldiers(g.units);
    removeSoldiers(g.units, Math.max(1, Math.round(before * loss)));
    gone += before - soldiers(g.units);
  }
  if (gone > 0) flows.push({ kind: 'deserted', amount: gone });
}
