import { addGood, keepCityId, soldiers } from './army.js';
import type { CastleContent } from './content.js';
import {
  analysisOf,
  cityIdOf,
  citiesByAge,
  deliveryCity,
  featureOfCity,
  plotsAt,
  storageOf,
  working,
  cityOfPlot,
} from './map.js';
import type { Building } from './schema.js';
import type { CastleState, Flow } from './state.js';
import { hasOpenLand, neighbour, type Analysis } from './tiles.js';

/**
 * Income at the start of a turn: producers deliver to their city, plains
 * feed closed cities, roads and markets pay gold, monasteries knowledge;
 * then processors convert, soldiers eat and storage limits apply.
 */

/** A producer whose word is due again stands still until it is answered. */
export function producerPaused(s: CastleState, b: Building): boolean {
  if (b.unlock?.kind !== 'harvest') return false;
  const h = s.harvest[b.unlock.land];
  return !!h && h.open && h.refresh <= s.turn;
}

interface Standing {
  readonly at: string;
  readonly building: Building;
  /** Where it delivers and takes its inputs from. */
  readonly city: string | undefined;
}

/** Every working building with the city it serves. */
export function standingBuildings(c: CastleContent, s: CastleState, a: Analysis): Standing[] {
  const out: Standing[] = [];
  for (const k of Object.keys(s.tiles).sort()) {
    const t = s.tiles[k];
    if (!t) continue;
    for (const plot of plotsAt(c, s, k, a)) {
      const placed = t.buildings[plot.id];
      if (!placed || !working(placed)) continue;
      const building = c.building(placed.id);
      if (!building) continue;
      const city = plot.kind === 'city' ? cityOfPlot(s, a, plot) : deliveryCity(c, s, k, placed, a);
      out.push({ at: k, building, city });
    }
  }
  return out;
}

export function income(c: CastleContent, s: CastleState): Flow[] {
  const a = analysisOf(c, s);
  const flows: Flow[] = [];
  const standing = standingBuildings(c, s, a);
  const finished = a.features.filter((f) => f.kind === 'R' && f.closed);
  const roads = finished.length;

  // Producers.
  const made = new Map<
    string,
    { city: string; good: string; amount: number; building: string; count: number }
  >();
  const paused = new Set<string>();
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
    addGood(c, s, x.city, make.good, make.amount);
    const k = `${x.city}|${x.building.id}`;
    const m = made.get(k) ?? {
      city: x.city,
      good: make.good,
      amount: 0,
      building: x.building.id,
      count: 0,
    };
    m.amount += make.amount;
    m.count++;
    made.set(k, m);
  }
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
  const roadGold = a.features
    .filter((f) => f.kind === 'R' && f.closed)
    .reduce((sum, f) => sum + Math.ceil(f.size / 2), 0);
  if (roadGold > 0) {
    addGood(c, s, undefined, 'gold', roadGold);
    flows.push({ kind: 'roads', good: 'gold', amount: roadGold, count: roads });
  }
  // Markets and trade towns earn from the finished roads that reach their city.

  const roadsAt = (cityId: string | undefined): number => {
    if (cityId === undefined) return 0;
    const f = featureOfCity(s, a, cityId);
    const tiles = f === undefined ? undefined : a.features[f]?.tiles;
    if (!tiles) return 0;
    return finished.filter((r) => [...r.tiles].some((k) => tiles.has(k))).length;
  };
  const market = standing.reduce((sum, x) => sum + x.building.marketGold * roadsAt(x.city), 0);
  if (market > 0) {
    addGood(c, s, undefined, 'gold', market);
    flows.push({ kind: 'market', good: 'gold', amount: market });
  }
  const knowledge = c.pack.knowledge;
  const monks = [...a.monasteries.values()].filter((n) => n === 8).length;
  if (monks > 0) {
    addGood(c, s, undefined, knowledge, monks);
    flows.push({ kind: 'monastery', good: knowledge, amount: monks });
  }
  for (const city of citiesByAge(s)) {
    const effect = c.role(city.role ?? '')?.effect;
    const trade = effect === 'trade' ? roadsAt(city.id) : 0;
    if (trade > 0) {
      addGood(c, s, undefined, 'gold', trade);
      flows.push({ kind: 'trade', city: city.id, good: 'gold', amount: trade });
    }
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
      if (x.city !== undefined && input.every(([g, n]) => have(x.city, g) >= n)) {
        for (const [g, n] of input) take(x.city, g, n);
        for (const [g, n] of Object.entries(b.process.output)) addGood(c, s, x.city, g, n);
        r.done++;
      } else r.idle++;
      runs.set(key, r);
    }
    for (const [city, r] of runs) {
      if (r.done > 0) flows.push({ kind: 'processed', city, building: b.id, count: r.done });
      if (r.idle > 0) flows.push({ kind: 'idle', city, building: b.id, count: r.idle });
    }
  }

  // Soldiers eat, from the keep's city first.
  const army =
    s.groups.reduce((sum, g) => sum + soldiers(g.units), 0) +
    (s.rival.expedition ? soldiers(s.rival.expedition.units) : 0);
  let eat = Math.ceil(army / c.pack.balance.soldiersPerFood);
  if (eat > 0) {
    const need = eat;
    const keep = keepCityId(c, s);
    const order = [
      ...(keep !== undefined ? [keep] : []),
      ...citiesByAge(s)
        .map((x) => x.id)
        .filter((id) => id !== keep),
    ];
    for (const good of c.pack.food) {
      for (const id of order) {
        if (eat <= 0) break;
        const g = s.cities[id]?.goods;
        if (!g) continue;
        const n = Math.min(eat, g[good] ?? 0);
        if (n > 0) {
          g[good] = (g[good] ?? 0) - n;
          eat -= n;
          flows.push({ kind: 'eaten', city: id, good, amount: n });
        }
      }
    }
    if (eat > 0) flows.push({ kind: 'hungry', amount: eat, count: need });
  }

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
  return flows;
}
