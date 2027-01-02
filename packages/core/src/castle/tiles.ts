import type { Edge, TileType } from './schema.js';

/**
 * Tile geometry: edges, the 8 × 8 cell map both zoom levels draw from,
 * legality, features (cities, roads) and plots. Pure functions over a map of
 * placed tiles keyed "x,y" (y grows southwards).
 */

export const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
export const opposite = (d: number): number => (d + 2) % 4;
export const key = (x: number, y: number): string => `${x},${y}`;
export function coords(k: string): [number, number] {
  // Not split and map: path searches call this thousands of times a turn.
  const i = k.indexOf(',');
  return [Number(k.slice(0, i)), Number(k.slice(i + 1))];
}
export function neighbour(k: string, d: number): string {
  const [x, y] = coords(k);
  const [dx, dy] = DIRS[d] ?? [0, 0];
  return key(x + dx, y + dy);
}
export const KEEP_KEY = '0,0';

/** What a tile is: its type, rotation (quarter turns clockwise) and land. */
export interface TileFace {
  readonly type: string;
  readonly rot: number;
  readonly land: string;
}

export type TileTypes = ReadonlyMap<string, TileType>;

function typeOf(types: TileTypes, id: string): TileType {
  const t = types.get(id);
  if (!t) throw new Error(`unknown tile type "${id}"`);
  return t;
}

/** The edge on side `d` (0 = north) of a placed tile. */
export function edgeOf(types: TileTypes, t: TileFace, d: number): Edge {
  return typeOf(types, t.type).edges[(d - t.rot + 4) % 4] as Edge;
}

/** A city or road piece of one tile: the sides it touches. */
export interface Segment {
  readonly kind: 'C' | 'R';
  readonly dirs: readonly number[];
}

/**
 * City pieces (one if the type's cities connect, else one per city edge) and
 * road pieces (one if exactly two road edges, else one per edge: a junction
 * ends roads, as in Carcassonne).
 */
export function segments(types: TileTypes, t: TileFace): Segment[] {
  const ty = typeOf(types, t.type);
  const cs: number[] = [];
  const rs: number[] = [];
  for (let d = 0; d < 4; d++) {
    const e = edgeOf(types, t, d);
    if (e === 'C') cs.push(d);
    if (e === 'R') rs.push(d);
  }
  const out: Segment[] = [];
  if (cs.length > 0) {
    if (ty.connected) out.push({ kind: 'C', dirs: cs });
    else for (const d of cs) out.push({ kind: 'C', dirs: [d] });
  }
  if (rs.length === 2) out.push({ kind: 'R', dirs: rs });
  else for (const d of rs) out.push({ kind: 'R', dirs: [d] });
  return out;
}

/** Whether three or four roads meet on the tile (deliveries pass through it). */
export function isJunction(types: TileTypes, t: TileFace): boolean {
  let n = 0;
  for (let d = 0; d < 4; d++) if (edgeOf(types, t, d) === 'R') n++;
  return n > 2;
}

/** Distance of cell (x, y) from side d. */
export const sideDistance = (d: number, x: number, y: number): number =>
  [y, 7 - x, 7 - y, x][d] ?? 99;

/** One cell: F open land, C city, R road, X crossing, M monastery. */
export type TileCell = 'F' | 'C' | 'R' | 'X' | 'M';

const cellCache = new Map<string, readonly TileCell[]>();

/**
 * The 8 × 8 cell map (row-major). A city touches the tile border only along
 * its own city edges, never at a corner, so walls always close and two
 * cities on one tile never touch.
 */
export function cells(types: TileTypes, t: TileFace): readonly TileCell[] {
  const cacheKey = `${t.type}:${t.rot}`;
  const hit = cellCache.get(cacheKey);
  if (hit) return hit;
  const ty = typeOf(types, t.type);
  const cs: number[] = [];
  const os: number[] = [];
  const rs: number[] = [];
  const eg: Edge[] = [];
  for (let d = 0; d < 4; d++) {
    const e = edgeOf(types, t, d);
    eg.push(e);
    if (e === 'C') cs.push(d);
    else os.push(d);
    if (e === 'R') rs.push(d);
  }
  const out: TileCell[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let c: TileCell = 'F';
      if (cs.length > 0) {
        const ds = cs.map((d) => sideDistance(d, x, y));
        const dc = Math.min(...ds);
        if (ty.connected && cs.length > 1) {
          const dn = os.length > 0 ? Math.min(...os.map((d) => sideDistance(d, x, y))) : 99;
          if (dc <= dn || dc <= 1) c = 'C';
        } else if (dc <= 1 && (ds.filter((v) => v <= 1).length === 1 || ds.includes(0))) {
          // Separate city edges are split inside the tile, never on a border.
          c = 'C';
        }
        if (c === 'C') {
          const ring = [0, 1, 2, 3].filter((d) => sideDistance(d, x, y) === 0);
          const [first] = ring;
          if (ring.length > 1 || (first !== undefined && eg[first] !== 'C')) c = 'F';
        }
      }
      out.push(c);
    }
  }
  for (const d of rs) {
    for (let i = 0; i < 4; i++) {
      for (const j of [3, 4]) {
        const [x, y] = d === 0 ? [j, i] : d === 2 ? [j, 7 - i] : d === 1 ? [7 - i, j] : [i, j];
        out[y * 8 + x] = 'R';
      }
    }
  }
  if (rs.length > 2) {
    for (const [x, y] of [
      [3, 3],
      [4, 3],
      [3, 4],
      [4, 4],
    ] as const)
      out[y * 8 + x] = 'X';
  }
  if (ty.monastery) {
    for (let y = 2; y < 6; y++)
      for (let x = 2; x < 6; x++)
        if (!((x === 2 || x === 5) && (y === 2 || y === 5))) out[y * 8 + x] = 'M';
  }
  cellCache.set(cacheKey, out);
  return out;
}

export function hasOpenLand(types: TileTypes, t: TileFace): boolean {
  return cells(types, t).includes('F');
}

const blockCache = new Map<string, readonly (readonly [number, number])[]>();

/** Non-overlapping 2 × 2 blocks of one cell kind, most central first. */
export function blocks(
  types: TileTypes,
  t: TileFace,
  kind: TileCell,
): readonly (readonly [number, number])[] {
  const cacheKey = `${t.type}:${t.rot}:${kind}`;
  const hit = blockCache.get(cacheKey);
  if (hit) return hit;
  const cm = cells(types, t);
  const found: [number, number][] = [];
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 7; x++)
      if ([0, 1, 8, 9].every((o) => cm[y * 8 + x + o] === kind)) found.push([x, y]);
  found.sort(
    (a, b) =>
      Math.hypot(a[0] - 3, a[1] - 3) - Math.hypot(b[0] - 3, b[1] - 3) || a[1] - b[1] || a[0] - b[0],
  );
  const used = new Set<string>();
  const out: (readonly [number, number])[] = [];
  for (const [x, y] of found) {
    const cs = [key(x, y), key(x + 1, y), key(x, y + 1), key(x + 1, y + 1)];
    if (cs.some((q) => used.has(q))) continue;
    for (const q of cs) used.add(q);
    out.push([x, y]);
  }
  blockCache.set(cacheKey, out);
  return out;
}

// ---------------------------------------------------------------- placement

export type Faces = Readonly<Record<string, TileFace>>;

/**
 * Edges match every neighbour, the spot is free and touches the map. `fixed`
 * tiles (villages, ruins) must match too, but touching them is not enough.
 */
export function isLegal(
  types: TileTypes,
  tiles: Faces,
  t: TileFace,
  k: string,
  fixed: Faces = {},
): boolean {
  if (tiles[k] || fixed[k]) return false;
  let n = 0;
  for (let d = 0; d < 4; d++) {
    const own = tiles[neighbour(k, d)];
    const o = own ?? fixed[neighbour(k, d)];
    if (!o) continue;
    if (own) n++;
    if (edgeOf(types, t, d) !== edgeOf(types, o, opposite(d))) return false;
  }
  return n > 0;
}

/** Free spots next to the map. */
export function candidates(tiles: Faces): string[] {
  const out = new Set<string>();
  for (const k of Object.keys(tiles))
    for (let d = 0; d < 4; d++) {
      const n = neighbour(k, d);
      if (!tiles[n]) out.add(n);
    }
  return [...out].sort();
}

/** Spots no drawable tile can ever fill (marked ✕ on the map). */
export function deadSpots(types: TileTypes, tiles: Faces, fixed: Faces = {}): Set<string> {
  const drawable = [...types.values()].filter((t) => t.weight > 0);
  return new Set(
    candidates(tiles).filter(
      (k) =>
        !fixed[k] &&
        !drawable.some((ty) =>
          [0, 1, 2, 3].some((rot) =>
            isLegal(types, tiles, { type: ty.id, rot, land: '' }, k, fixed),
          ),
        ),
    ),
  );
}

// ---------------------------------------------------------------- features

export interface Feature {
  readonly kind: 'C' | 'R';
  readonly tiles: ReadonlySet<string>;
  /** Segment nodes "x,y|i". */
  readonly nodes: readonly string[];
  /** Open edges (a road end, a gap in a city wall). */
  readonly open: number;
  /** City edges with nothing beyond them: gaps in the wall. */
  readonly gaps: readonly (readonly [string, number])[];
  readonly shields: number;
  readonly closed: boolean;
  readonly size: number;
}

export interface Analysis {
  readonly features: readonly Feature[];
  /** Segment node → feature index. */
  readonly featureOf: ReadonlyMap<string, number>;
  /** Monastery tile → placed neighbours (of 8). */
  readonly monasteries: ReadonlyMap<string, number>;
}

/** Joins segments across matching edges into cities and roads. */
export function analyze(types: TileTypes, tiles: Faces): Analysis {
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r) ?? r;
    let c = a;
    while (parent.get(c) !== r) {
      const next = parent.get(c) ?? r;
      parent.set(c, r);
      c = next;
    }
    return r;
  };
  const nodes: { id: string; k: string; s: Segment }[] = [];
  const keys = Object.keys(tiles).sort();
  const segsOf = new Map<string, Segment[]>();
  for (const k of keys) {
    const t = tiles[k];
    if (!t) continue;
    const ss = segments(types, t);
    segsOf.set(k, ss);
    ss.forEach((s, i) => {
      const id = `${k}|${i}`;
      parent.set(id, id);
      nodes.push({ id, k, s });
    });
  }
  for (const n of nodes) {
    for (const d of n.s.dirs) {
      const nk = neighbour(n.k, d);
      const other = segsOf.get(nk);
      if (!other) continue;
      const j = other.findIndex((s) => s.kind === n.s.kind && s.dirs.includes(opposite(d)));
      if (j < 0) continue;
      const a = find(n.id);
      const b = find(`${nk}|${j}`);
      if (a !== b) parent.set(a, b);
    }
  }
  const byRoot = new Map<string, number>();
  const building: {
    kind: 'C' | 'R';
    tiles: Set<string>;
    nodes: string[];
    open: number;
    gaps: [string, number][];
    shields: number;
  }[] = [];
  const featureOf = new Map<string, number>();
  for (const n of nodes) {
    const r = find(n.id);
    let fi = byRoot.get(r);
    if (fi === undefined) {
      fi = building.length;
      byRoot.set(r, fi);
      building.push({ kind: n.s.kind, tiles: new Set(), nodes: [], open: 0, gaps: [], shields: 0 });
    }
    const f = building[fi];
    if (!f) continue;
    featureOf.set(n.id, fi);
    const t = tiles[n.k];
    if (t && !f.tiles.has(n.k) && n.s.kind === 'C' && typeOf(types, t.type).shield) f.shields++;
    f.tiles.add(n.k);
    f.nodes.push(n.id);
    for (const d of n.s.dirs) {
      if (tiles[neighbour(n.k, d)]) continue;
      f.open++;
      if (n.s.kind === 'C') f.gaps.push([n.k, d]);
    }
  }
  const features: Feature[] = building.map((f) => ({
    ...f,
    closed: f.open === 0,
    size: f.tiles.size,
  }));
  const monasteries = new Map<string, number>();
  for (const k of keys) {
    const t = tiles[k];
    if (!t || !typeOf(types, t.type).monastery) continue;
    const [x, y] = coords(k);
    let n = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && tiles[key(x + dx, y + dy)]) n++;
    monasteries.set(k, n);
  }
  return { features, featureOf, monasteries };
}

/** Feature indexes of one kind on a tile. */
export function featuresAt(
  types: TileTypes,
  tiles: Faces,
  k: string,
  kind: 'C' | 'R',
  a: Analysis,
): number[] {
  const t = tiles[k];
  if (!t) return [];
  const out = new Set<number>();
  segments(types, t).forEach((s, i) => {
    if (s.kind !== kind) return;
    const f = a.featureOf.get(`${k}|${i}`);
    if (f !== undefined) out.add(f);
  });
  return [...out];
}

/** The city feature a city cell (x, y) of a tile belongs to. */
export function cityOfCell(
  types: TileTypes,
  tiles: Faces,
  k: string,
  x: number,
  y: number,
  a: Analysis,
): number | undefined {
  const t = tiles[k];
  if (!t) return undefined;
  let best: number | undefined;
  let bd = 99;
  segments(types, t).forEach((s, i) => {
    if (s.kind !== 'C') return;
    const dd = Math.min(...s.dirs.map((d) => sideDistance(d, x, y)));
    if (dd < bd) {
      bd = dd;
      best = i;
    }
  });
  return best === undefined ? undefined : a.featureOf.get(`${k}|${best}`);
}

/** The segment node of the city a city cell belongs to. */
export function cityNodeOfCell(
  types: TileTypes,
  t: TileFace,
  k: string,
  x: number,
  y: number,
): string | undefined {
  let best: number | undefined;
  let bd = 99;
  segments(types, t).forEach((s, i) => {
    if (s.kind !== 'C') return;
    const dd = Math.min(...s.dirs.map((d) => sideDistance(d, x, y)));
    if (dd < bd) {
      bd = dd;
      best = i;
    }
  });
  return best === undefined ? undefined : `${k}|${best}`;
}

// ---------------------------------------------------------------- plots

export interface Plot {
  /** Its top-left cell "x,y" inside the tile. */
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly kind: 'city' | 'land';
  /** The city feature it belongs to (city plots). */
  readonly feature?: number;
  /** Usable now (open cities have fewer plots than closed ones). */
  readonly active: boolean;
}

/** Plots per city tile: open city, closed city. A shield adds one. */
export const PLOTS_OPEN = 1;
export const PLOTS_CLOSED = 3;

/**
 * A tile's plots: 2 × 2 city blocks grouped by city (1 while it is open, 3
 * once closed, +1 for a shield; a plot with a building stays active), and
 * one land plot for a producer unless it is a monastery.
 */
export function plotsOf(
  types: TileTypes,
  tiles: Faces,
  k: string,
  a: Analysis,
  occupied: (plotId: string) => boolean = () => false,
): Plot[] {
  const t = tiles[k];
  if (!t) return [];
  const ty = typeOf(types, t.type);
  const out: Plot[] = [];
  const byFeature = new Map<number, (readonly [number, number])[]>();
  for (const [x, y] of blocks(types, t, 'C')) {
    const f = cityOfCell(types, tiles, k, x + 0.5, y + 0.5, a);
    if (f === undefined) continue;
    const list = byFeature.get(f) ?? [];
    list.push([x, y]);
    byFeature.set(f, list);
  }
  const shield = ty.shield ? 1 : 0;
  for (const [f, list] of byFeature) {
    const closed = a.features[f]?.closed ?? false;
    const limit = (closed ? PLOTS_CLOSED : PLOTS_OPEN) + shield;
    list.slice(0, PLOTS_CLOSED + shield).forEach(([x, y], i) => {
      const id = key(x, y);
      out.push({ id, x, y, kind: 'city', feature: f, active: i < limit || occupied(id) });
    });
  }
  const land = blocks(types, t, 'F')[0];
  if (land && !ty.monastery) {
    out.push({ id: key(land[0], land[1]), x: land[0], y: land[1], kind: 'land', active: true });
  }
  return out;
}
