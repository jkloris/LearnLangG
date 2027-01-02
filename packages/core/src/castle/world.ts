import type { CastleContent } from './content.js';
import type { CastleDraft as Draft, CastleLevel } from './draft.js';
import { foeEra } from './eras.js';
import type { PlaceKind } from './schema.js';
import type { CastleState, HandTile, Place } from './state.js';
import { coords, isLegal, key, KEEP_KEY, neighbour, type Faces, type TileFace } from './tiles.js';

/**
 * The world around the castle: one endless grid. Wilderness is empty squares;
 * the game adds places (castles, villages, ruins, camps), each on one square,
 * region by region and only in the fog. What the player knows of a place is a
 * snapshot from when it was last in sight.
 */

/** Nothing here depends on the learner (a save is converted without one). */
type CastleDraft = Omit<Draft, 'ctx'>;

/** Places are rolled once per region of this many squares a side. */
const REGION = 6;
/** Regions are rolled when own land or soldiers come this near their middle. */
const ROLL_RANGE = 13;
/** No place appears nearer to own land than this. */
const CLEAR = 5;
/** How far tiles and soldiers see, in squares (diagonals count as one). */
const TILE_SIGHT = 2;
const GROUP_SIGHT = 3;

/** Distance in squares, diagonals as one. */
export function squares(a: string, b: string): number {
  const [ax, ay] = coords(a);
  const [bx, by] = coords(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export const placeAt = (s: CastleState, k: string): Place | undefined =>
  s.world.places.find((p) => p.at === k);

export const placeById = (s: CastleState, id: string): Place | undefined =>
  s.world.places.find((p) => p.id === id);

/** A castle or camp with enemies in it: nobody walks through, and nothing is built beside it. */
export const isStanding = (p: Pick<Place, 'kind'>): boolean =>
  p.kind === 'castle' || p.kind === 'camp';

export function placeName(c: CastleContent, p: Pick<Place, 'name'>): string {
  return c.pack.world.names.find((n) => n.id === p.name)?.name ?? p.name;
}

// ---------------------------------------------------------------- tiles beside places

/** Villages and ruins: their edges must match the tiles beside them. */
export function fixedFaces(s: CastleState): Faces {
  const out: Record<string, TileFace> = {};
  for (const p of s.world.places) if (!isStanding(p)) out[p.at] = p.face;
  return out;
}

/** Whether a tile may be placed here: edges match, and no enemy castle or camp is right beside it. */
export function tileFits(c: CastleContent, s: CastleState, t: TileFace, k: string): boolean {
  if (placeAt(s, k)) return false;
  for (let d = 0; d < 4; d++) {
    const p = placeAt(s, neighbour(k, d));
    if (p && isStanding(p)) return false;
  }
  return isLegal(c.tileTypes, s.tiles, t, k, fixedFaces(s));
}

// ---------------------------------------------------------------- sight

/** Every square in sight now. */
export function inSight(s: CastleState): Set<string> {
  const out = new Set<string>();
  const look = (k: string, r: number): void => {
    const [x, y] = coords(k);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.add(key(x + dx, y + dy));
  };
  for (const k of Object.keys(s.tiles)) look(k, TILE_SIGHT);
  for (const g of s.groups) look(g.at, GROUP_SIGHT);
  return out;
}

/** Notes what is in sight: explored squares, and the state of the places seen. */
export function lookAround(d: CastleDraft): void {
  const { s } = d;
  const seen = inSight(s);
  const known = new Set(s.world.explored);
  for (const k of seen) if (!known.has(k)) s.world.explored.push(k);
  for (const p of s.world.places) {
    if (!seen.has(p.at)) continue;
    if (!p.known) d.events.push({ type: 'placeSeen', place: p.id });
    else if (p.known.kind !== p.kind)
      d.events.push({ type: 'placeChanged', place: p.id, was: p.known.kind });
    p.known = { turn: s.turn, kind: p.kind, garrison: p.garrison, wall: p.wall };
  }
}

// ---------------------------------------------------------------- generation

const LEVEL_FROM: readonly (readonly [number, CastleLevel])[] = [
  [17, 'B2'],
  [10.5, 'B1'],
  [0, 'A2'],
];

/** Farther out is harder: the level of the German, and with it the walls and the garrison. */
export function levelAt(k: string): CastleLevel {
  const [x, y] = coords(k);
  const far = Math.hypot(x, y);
  return LEVEL_FROM.find(([from]) => far >= from)?.[1] ?? 'A2';
}

const BASE: Readonly<Record<CastleLevel, number>> = { A2: 3, B1: 6, B2: 10 };

/** What a castle or camp recruits up to: more with the distance, the turns and the era. */
export function fullGarrison(
  c: CastleContent,
  s: CastleState,
  p: Pick<Place, 'kind' | 'at' | 'level'>,
): number {
  const [x, y] = coords(p.at);
  const n = BASE[p.level] + Math.hypot(x, y) * 0.5 + 2 + s.turn * c.pack.balance.castleGrows;
  const grown = n * (1 + foeEra(c, s) * c.pack.balance.eraFoes);
  return Math.max(3, Math.round(p.kind === 'camp' ? grown * 0.6 : grown));
}

function garrisonFor(d: CastleDraft, kind: PlaceKind, k: string, level: CastleLevel): number {
  if (kind !== 'castle' && kind !== 'camp') return 0;
  return Math.max(3, fullGarrison(d.c, d.s, { kind, at: k, level }) + d.rng.int(-2, 3));
}

/** Puts a place on the map. */
export function addPlace(
  d: CastleDraft,
  kind: PlaceKind,
  at: string,
  more: { name?: string; garrison?: number; level?: CastleLevel } = {},
): Place {
  const { c, s, rng } = d;
  const w = c.pack.world;
  const level = more.level ?? levelAt(at);
  const used = new Set(s.world.places.map((p) => p.name));
  const wants = kind === 'ruin' ? 'castle' : kind;
  const names = w.names.filter((n) => n.kind === wants);
  const free = names.filter((n) => !used.has(n.id));
  const name = more.name ?? rng.pick(free.length > 0 ? free : names).id;
  const faces = kind === 'village' ? w.villageTiles : w.castleTiles;
  const face: HandTile = {
    type: rng.pick(faces),
    rot: rng.int(0, 4),
    land: rng.pick(c.pack.lands).id,
  };
  const reports = w.reports.filter((r) => r.level === level);
  const p: Place = {
    id: `p${s.nextId++}`,
    kind,
    at,
    level,
    name,
    face,
    garrison: more.garrison ?? garrisonFor(d, kind, at, level),
    wall: 0,
    ...(kind === 'castle' ? { report: rng.pick(reports).id } : {}),
  };
  s.world.places.push(p);
  return p;
}

/** Whether a new place may appear on a square: in the fog, away from own land and other places. */
function freeFor(s: CastleState, explored: ReadonlySet<string>, k: string): boolean {
  return (
    !explored.has(k) &&
    !s.tiles[k] &&
    Object.keys(s.tiles).every((t) => squares(t, k) >= CLEAR) &&
    s.groups.every((g) => squares(g.at, k) > GROUP_SIGHT) &&
    s.world.places.every((p) => squares(p.at, k) >= 3)
  );
}

/** Rolls the regions that came near: most hold one place, somewhere in the fog. */
export function growWorld(d: CastleDraft): void {
  const { c, s, rng } = d;
  const sources = [...Object.keys(s.tiles), ...s.groups.map((g) => g.at)].map(coords);
  if (sources.length === 0) return;
  const rolled = new Set(s.world.regions);
  const explored = new Set(s.world.explored);
  const range = (i: 0 | 1): [number, number] => {
    const v = sources.map((x) => x[i]);
    return [
      Math.floor((Math.min(...v) - ROLL_RANGE) / REGION),
      Math.floor((Math.max(...v) + ROLL_RANGE) / REGION),
    ];
  };
  const [x0, x1] = range(0);
  const [y0, y1] = range(1);
  for (let ry = y0; ry <= y1; ry++) {
    for (let rx = x0; rx <= x1; rx++) {
      const id = key(rx, ry);
      if (rolled.has(id)) continue;
      const mx = rx * REGION + REGION / 2;
      const my = ry * REGION + REGION / 2;
      if (!sources.some(([x, y]) => Math.max(Math.abs(x - mx), Math.abs(y - my)) <= ROLL_RANGE))
        continue;
      s.world.regions.push(id);
      const kinds = Object.entries(c.pack.world.chances) as [PlaceKind | 'nothing', number][];
      let r = rng.next() * kinds.reduce((n, [, w]) => n + w, 0);
      const kind = kinds.find(([, w]) => (r -= w) < 0)?.[0] ?? 'nothing';
      const at = key(rx * REGION + rng.int(0, REGION), ry * REGION + rng.int(0, REGION));
      if (kind !== 'nothing' && freeFor(s, explored, at)) addPlace(d, kind, at);
    }
  }
}

/** A free square in the fog about `far` squares from the keep. */
function spotInFog(d: CastleDraft, far: number): string {
  const { s, rng } = d;
  const explored = new Set(s.world.explored);
  const turn = rng.next() * Math.PI * 2;
  for (let i = 0; i < 400; i++) {
    const r = far + Math.floor(i / 16);
    const angle = turn + (i % 16) * (Math.PI / 8);
    const k = key(Math.round(Math.cos(angle) * r), Math.round(Math.sin(angle) * r));
    if (freeFor(s, explored, k)) return k;
  }
  throw new Error('no free square in the fog');
}

/**
 * Opens the world of a new castle, or of one from before there was a world:
 * there the rival's castles move onto the grid (taken ones as ruins far out),
 * an army on its way to one comes home, and quiet turns follow.
 */
export function openWorld(d: CastleDraft): void {
  const { c, s } = d;
  if (s.world.open) return;
  const old = s.rival;
  s.world.open = true;
  lookAround(d);
  const first = c.pack.world.names.filter((n) => n.kind === 'castle').slice(0, 3);
  first.forEach((n, i) => {
    const was = old?.castles[n.id];
    if (!old && i > 0) return;
    const at = spotInFog(d, was?.taken ? 12 + i * 3 : 6 + i * 5);
    if (was?.taken) addPlace(d, 'ruin', at, { name: n.id });
    else {
      const level = (['A2', 'B1', 'B2'] as const)[i] ?? 'B2';
      addPlace(d, 'castle', at, { name: n.id, level, ...(i === 0 ? { garrison: 6 } : {}) });
    }
  });
  growWorld(d);
  if (!old) return;
  const ex = old.expedition;
  if (ex && Object.values(ex.units).some((n) => n > 0))
    s.groups.push({ id: s.nextId++, at: KEEP_KEY, units: { ...ex.units }, moved: false });
  if (s.battle?.kind === 'siege') delete s.battle;
  if (!s.battle) s.enemies = [];
  s.pending = s.pending.filter((p) => p.kind !== 'siege');
  s.sieges = [];
  s.quietUntil = Math.max(s.quietUntil, s.turn + c.pack.balance.quietAfterMove);
  delete s.rival;
}
