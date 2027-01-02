import { eraStorage } from './eras.js';
import type { CastleContent } from './content.js';
import { dropKey } from './draft.js';
import type { CastleState, City, PlacedBuilding, TileState } from './state.js';
import {
  analyze,
  coords,
  edgeOf,
  featuresAt,
  KEEP_KEY,
  neighbour,
  opposite,
  plotsOf,
  segments,
  type Analysis,
  type Faces,
  type Plot,
} from './tiles.js';

/**
 * Questions about the castle's map that rules and views share: which city a
 * tile belongs to, where a producer delivers, what a city may store.
 */

const analysisCache = new WeakMap<object, Analysis>();

/**
 * Cities and roads of the current tiles, cached per tiles object: code that
 * adds or removes a tile must give the state a new tiles object.
 */
export function analysisOf(c: CastleContent, s: CastleState): Analysis {
  const hit = analysisCache.get(s.tiles);
  if (hit) return hit;
  const a = analyze(c.tileTypes, s.tiles);
  analysisCache.set(s.tiles, a);
  return a;
}

/** The city id of a city feature (its segments all carry the same id after a sync). */
export function cityIdOf(s: CastleState, a: Analysis, feature: number): string | undefined {
  const f = a.features[feature];
  if (f?.kind !== 'C') return undefined;
  for (const n of f.nodes) {
    const id = s.cityOf[n];
    if (id !== undefined) return id;
  }
  return undefined;
}

/** The feature index of a city id. */
export function featureOfCity(s: CastleState, a: Analysis, cityId: string): number | undefined {
  const i = a.features.findIndex(
    (f) => f.kind === 'C' && f.nodes.some((n) => s.cityOf[n] === cityId),
  );
  return i < 0 ? undefined : i;
}

/** Cities on a tile, oldest first. */
export function citiesAt(c: CastleContent, s: CastleState, k: string, a: Analysis): City[] {
  return featuresAt(c.tileTypes, s.tiles as Faces, k, 'C', a)
    .map((f) => cityIdOf(s, a, f))
    .flatMap((id) => (id !== undefined && s.cities[id] ? [s.cities[id]] : []))
    .sort((x, y) => x.founded - y.founded);
}

/** The city around the keep. */
export function keepCity(c: CastleContent, s: CastleState, a = analysisOf(c, s)): City | undefined {
  return citiesAt(c, s, KEEP_KEY, a)[0];
}

/** Cities by age. */
export function citiesByAge(s: CastleState): City[] {
  return Object.values(s.cities).sort((x, y) => x.founded - y.founded);
}

/**
 * Gives every city feature a city id after the map changed: new cities get
 * a fresh id and an empty storehouse; joined cities keep the oldest id and
 * pool their goods; a city split by lifting a tile leaves the new part empty.
 */
export function syncCities(c: CastleContent, s: CastleState): void {
  const a = analysisOf(c, s);
  const cityOf: Record<string, string> = {};
  const seen = new Set<string>();
  for (const f of a.features) {
    if (f.kind !== 'C') continue;
    const ids = [...new Set(f.nodes.map((n) => s.cityOf[n]).filter((id): id is string => !!id))]
      .filter((id) => s.cities[id] && !seen.has(id))
      .sort((x, y) => (s.cities[x]?.founded ?? 0) - (s.cities[y]?.founded ?? 0));
    let id = ids[0];
    if (id === undefined) {
      id = `c${s.nextId}`;
      s.cities[id] = { id, founded: s.nextId, goods: {} };
      s.nextId++;
    }
    const city = s.cities[id];
    if (!city) continue;
    for (const other of ids.slice(1)) {
      const o = s.cities[other];
      if (!o) continue;
      for (const [g, n] of Object.entries(o.goods)) city.goods[g] = (city.goods[g] ?? 0) + n;
      if (city.role === undefined && o.role !== undefined) city.role = o.role;
      dropKey(s.cities, other);
      for (const t of Object.values(s.tiles))
        for (const b of Object.values(t.buildings)) if (b.route === other) b.route = id;
    }
    seen.add(id);
    for (const n of f.nodes) cityOf[n] = id;
  }
  for (const id of Object.keys(s.cities)) if (!seen.has(id)) dropKey(s.cities, id);
  s.cityOf = cityOf;
}

/** Plots of a tile; a plot with a building stays usable. */
export function plotsAt(c: CastleContent, s: CastleState, k: string, a: Analysis): Plot[] {
  const t = s.tiles[k];
  return plotsOf(c.tileTypes, s.tiles, k, a, (id) => t?.buildings[id] !== undefined);
}

/** The city a city plot belongs to. */
export function cityOfPlot(s: CastleState, a: Analysis, plot: Plot): string | undefined {
  return plot.kind === 'city' && plot.feature !== undefined
    ? cityIdOf(s, a, plot.feature)
    : undefined;
}

export interface BuildingAt {
  readonly at: string;
  readonly plot: Plot;
  readonly building: PlacedBuilding;
}

/** Buildings standing on a city's plots. */
export function cityBuildings(
  c: CastleContent,
  s: CastleState,
  cityId: string,
  a: Analysis,
): BuildingAt[] {
  const f = featureOfCity(s, a, cityId);
  if (f === undefined) return [];
  const out: BuildingAt[] = [];
  for (const k of a.features[f]?.tiles ?? []) {
    const t = s.tiles[k];
    if (!t) continue;
    for (const plot of plotsAt(c, s, k, a)) {
      const b = t.buildings[plot.id];
      if (b && plot.kind === 'city' && plot.feature === f) out.push({ at: k, plot, building: b });
    }
  }
  return out;
}

/** Built and not damaged (it may still be paused, or stand still for want of food). */
export const working = (b: PlacedBuilding): boolean => !b.site && !b.damaged;

export const levelOf = (b: PlacedBuilding): number => b.level ?? 1;

/** A building's address on the map: "x,y|plot". */
export const spotOf = (at: string, plotId: string): string => `${at}|${plotId}`;

/** At work: not paused, and its city has food (or keeps this one going without). */
export function running(s: CastleState, cityId: string | undefined, x: BuildingAt): boolean {
  if (!working(x.building) || x.building.off) return false;
  const only = cityId === undefined ? undefined : s.cities[cityId]?.hungry;
  return only === undefined || only === spotOf(x.at, x.plot.id);
}

/** Storage per good in a city: the base plus its working storehouses. */
export function storageOf(c: CastleContent, s: CastleState, cityId: string, a: Analysis): number {
  return (
    c.pack.balance.storage +
    eraStorage(c, s) +
    cityBuildings(c, s, cityId, a)
      .filter((x) => working(x.building))
      .reduce((sum, x) => sum + (c.building(x.building.id)?.storage ?? 0) * levelOf(x.building), 0)
  );
}

// ---------------------------------------------------------------- delivery

export interface Connection {
  readonly city: string;
  /** Tiles along the road. */
  readonly distance: number;
}

/**
 * Cities a producer on tile `k` can deliver to: a city on its own tile, or
 * one its road leads to (a road tile that also holds part of the city: the
 * gate). Deliveries pass through crossroads. Closest first, then older.
 */
export function connections(
  c: CastleContent,
  s: CastleState,
  k: string,
  a: Analysis,
): Connection[] {
  const best = new Map<string, number>();
  const offer = (city: string, d: number): void => {
    const prev = best.get(city);
    if (prev === undefined || d < prev) best.set(city, d);
  };
  for (const city of citiesAt(c, s, k, a)) offer(city.id, 0);
  const tiles = s.tiles;
  const start = tiles[k];
  if (start && segments(c.tileTypes, start).some((x) => x.kind === 'R')) {
    // Breadth-first along road edges; junctions pass deliveries through.
    const dist = new Map<string, number>([[k, 0]]);
    const queue = [k];
    while (queue.length > 0) {
      const u = queue.shift() ?? k;
      const du = dist.get(u) ?? 0;
      const tu = tiles[u];
      if (!tu) continue;
      for (const city of citiesAt(c, s, u, a)) offer(city.id, du);
      for (let d = 0; d < 4; d++) {
        if (edgeOf(c.tileTypes, tu, d) !== 'R') continue;
        const v = neighbour(u, d);
        const tv = tiles[v];
        if (!tv || edgeOf(c.tileTypes, tv, opposite(d)) !== 'R' || dist.has(v)) continue;
        dist.set(v, du + 1);
        queue.push(v);
      }
    }
  }
  return [...best]
    .map(([city, distance]) => ({ city, distance }))
    .sort(
      (x, y) =>
        x.distance - y.distance ||
        (s.cities[x.city]?.founded ?? 0) - (s.cities[y.city]?.founded ?? 0),
    );
}

/** Where a producer delivers: its chosen route if still connected, else the closest city. */
export function deliveryCity(
  c: CastleContent,
  s: CastleState,
  k: string,
  b: PlacedBuilding,
  a: Analysis,
): string | undefined {
  const cs = connections(c, s, k, a);
  if (b.route !== undefined && cs.some((x) => x.city === b.route)) return b.route;
  return cs[0]?.city;
}

/** Whether a road joins two cities (goods can be sent between them). */
export function joined(
  c: CastleContent,
  s: CastleState,
  from: string,
  to: string,
  a: Analysis,
): boolean {
  if (from === to) return false;
  const f = featureOfCity(s, a, from);
  return [...((f === undefined ? undefined : a.features[f]?.tiles) ?? [])].some((k) =>
    connections(c, s, k, a).some((x) => x.city === to),
  );
}

// ---------------------------------------------------------------- land

type WornLand = Pick<TileState, 'land' | 'wear'>;

/** What is left of a tile's land, 0–1 (1 where nothing wears it). */
export function landLeft(c: CastleContent, t: WornLand): number {
  const stock = c.land(t.land)?.wear?.stock;
  return stock === undefined ? 1 : Math.max(0, 1 - (t.wear ?? 0) / stock);
}

/** The land's state in four steps, as drawn: 0 fresh, 1 worn, 2 nearly used up, 3 empty. */
export function wearStep(c: CastleContent, t: WornLand): 0 | 1 | 2 | 3 {
  const left = landLeft(c, t);
  return left <= 0 ? 3 : left < 1 / 3 ? 2 : left < 2 / 3 ? 1 : 0;
}

/** Stone or iron at an end: its plot can take a workshop instead. */
export const exhausted = (c: CastleContent, t: WornLand): boolean =>
  c.land(t.land)?.wear?.kind === 'finite' && landLeft(c, t) <= 0;

/** The city closest to a tile as the crow flies (hand harvests need no road). */
export function nearestCity(s: CastleState, k: string, a: Analysis): string | undefined {
  const [x, y] = coords(k);
  let best: { id: string; d: number; founded: number } | undefined;
  for (const [i, f] of a.features.entries()) {
    if (f.kind !== 'C') continue;
    const id = cityIdOf(s, a, i);
    if (id === undefined) continue;
    const founded = s.cities[id]?.founded ?? 0;
    for (const t of f.tiles) {
      const [tx, ty] = coords(t);
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (!best || d < best.d || (d === best.d && founded < best.founded))
        best = { id, d, founded };
    }
  }
  return best?.id;
}

/**
 * The city that pays for (and stores) what happens on a plot: a city plot's
 * own city; on land, where its producer delivers, else the nearest city.
 */
export function homeCity(
  c: CastleContent,
  s: CastleState,
  k: string,
  plot: Plot,
  a: Analysis,
): string | undefined {
  if (plot.kind === 'city') return cityOfPlot(s, a, plot);
  return connections(c, s, k, a)[0]?.city ?? nearestCity(s, k, a);
}

// ---------------------------------------------------------------- walls and soldiers

/** Whether a tile holds any part of a city: soldiers there stand inside the walls. */
export function isWalled(c: CastleContent, t: TileState | undefined): boolean {
  return !!t && [0, 1, 2, 3].some((d) => edgeOf(c.tileTypes, t, d) === 'C');
}

/** Whether a tile's wall counts one state better: a fortress city's, or one of stone. */
export function isFortress(c: CastleContent, s: CastleState, k: string, a: Analysis): boolean {
  return (
    c.tileType(s.tiles[k]?.type ?? '')?.stone === true ||
    citiesAt(c, s, k, a).some((city) => c.role(city.role ?? '')?.effect === 'fortress')
  );
}

/** The wall as it stands: 0 intact, 1 damaged, 2 broken. */
export function wallState(c: CastleContent, s: CastleState, k: string, a: Analysis): number {
  const t = s.tiles[k];
  if (!t) return 0;
  return isFortress(c, s, k, a) ? Math.max(0, t.wall - 1) : Math.min(2, t.wall);
}

export type LiftBlock = 'keep' | 'buildings' | 'soldiers' | 'closedCity' | 'split' | 'missing';

/** Why a tile can't be lifted with a move token, or undefined if it can. */
export function liftBlock(c: CastleContent, s: CastleState, k: string): LiftBlock | undefined {
  const t = s.tiles[k];
  if (!t) return 'missing';
  if (k === KEEP_KEY) return 'keep';
  if (Object.keys(t.buildings).length > 0) return 'buildings';
  if (s.groups.some((g) => g.at === k)) return 'soldiers';
  const a = analysisOf(c, s);
  if (featuresAt(c.tileTypes, s.tiles, k, 'C', a).some((f) => a.features[f]?.closed)) {
    return 'closedCity';
  }
  // A rebuilt city may lie apart: only the land this tile holds together counts.
  const rest = { ...s.tiles };
  dropKey(rest, k);
  return partsOf(rest) > partsOf(s.tiles) ? 'split' : undefined;
}

/** In how many separate pieces these tiles lie. */
function partsOf(tiles: Readonly<Record<string, unknown>>): number {
  const left = new Set(Object.keys(tiles));
  let parts = 0;
  for (const first of left) {
    parts++;
    const stack = [first];
    left.delete(first);
    while (stack.length > 0) {
      const u = stack.pop() ?? first;
      for (let d = 0; d < 4; d++) {
        const v = neighbour(u, d);
        if (left.delete(v)) stack.push(v);
      }
    }
  }
  return parts;
}
