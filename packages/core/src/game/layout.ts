import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { StructureDef } from '../theme/theme-pack.js';
import { balanceOf } from './balance.js';
import { boundsOf, outlineCells, selfIntersects, type Point } from './geometry.js';
import { ownsCell } from './land.js';
import type { GameState, StructureInstance } from './state.js';

/** Map geometry: sizes, capacity, ground cells, and which places the paths connect. */

export interface Size {
  readonly w: number;
  readonly h: number;
}

export interface Cell {
  readonly x: number;
  readonly y: number;
}

const key = (c: Cell): string => `${c.x},${c.y}`;

/** The size a structure was built with (the bounding box of a drawn one). */
export function sizeOf(theme: LoadedTheme, s: StructureInstance): Size {
  const def = theme.structure(s.defId);
  return { w: s.w ?? def?.size.w ?? 1, h: s.h ?? def?.size.h ?? 1 };
}

/** Whether a structure may be built at this size. */
export function sizeAllowed(def: StructureDef, size: Size): boolean {
  const r = def.resizable;
  if (!r) return size.w === def.size.w && size.h === def.size.h;
  return size.w >= r.min.w && size.w <= r.max.w && size.h >= r.min.h && size.h <= r.max.h;
}

/** How much bigger than the default size (1 = default), by cells covered. */
const areaFactor = (def: StructureDef, cells: number): number => cells / (def.size.w * def.size.h);

/** Cost for building with this many cells: the definition's cost scaled by area. */
export function costForCells(def: StructureDef, cells: number): Record<string, number> {
  const f = areaFactor(def, cells);
  return Object.fromEntries(Object.entries(def.cost).map(([id, n]) => [id, Math.round(n * f)]));
}

/** Cost for building at a size (rectangles). */
export function costAt(def: StructureDef, size: Size): Record<string, number> {
  return costForCells(def, size.w * size.h);
}

// ------------------------------------------------------------ drawn outlines

interface Shape {
  readonly inside: readonly Cell[];
  readonly insideSet: ReadonlySet<string>;
  readonly touchedSet: ReadonlySet<string>;
}

const shapeCache = new Map<string, Shape>();

/** Member and touched cells of a closed outline (map coordinates), cached. */
function shapeOfOutline(points: readonly Point[]): Shape {
  const k = points.map(key).join(';');
  let shape = shapeCache.get(k);
  if (!shape) {
    const { inside, touched } = outlineCells(points);
    shape = { inside, insideSet: new Set(inside.map(key)), touchedSet: new Set(touched.map(key)) };
    if (shapeCache.size > 500) shapeCache.clear();
    shapeCache.set(k, shape);
  }
  return shape;
}

/** A drawn structure's fence posts in map coordinates (undefined for rectangles). */
export function outlineOf(s: StructureInstance): Point[] | undefined {
  return s.outline?.map((p) => ({ x: s.x + p.x, y: s.y + p.y }));
}

/** The cells that belong to a structure (map coordinates). */
export function cellsOf(theme: LoadedTheme, s: StructureInstance): Cell[] {
  const outline = outlineOf(s);
  if (outline) return [...shapeOfOutline(outline).inside];
  const { w, h } = sizeOf(theme, s);
  const out: Cell[] = [];
  for (let y = s.y; y < s.y + h; y++) for (let x = s.x; x < s.x + w; x++) out.push({ x, y });
  return out;
}

/** Number of cells a structure has. */
export function areaOf(theme: LoadedTheme, s: StructureInstance): number {
  if (s.outline) return cellsOf(theme, s).length;
  const { w, h } = sizeOf(theme, s);
  return w * h;
}

/**
 * Why an outline can't be built, or null: posts on the map, a closed shape
 * that doesn't cross itself, and a size within the definition's limits.
 */
export function outlineProblem(
  theme: LoadedTheme,
  def: StructureDef,
  points: readonly Cell[],
): 'badSize' | 'blocked' | null {
  if (!def.outline || points.length < 3) return 'badSize';
  const bal = balanceOf(theme.pack);
  if (points.some((p) => p.x < 0 || p.y < 0 || p.x > bal.mapWidth || p.y > bal.mapHeight)) {
    return 'blocked';
  }
  if (selfIntersects(points, true)) return 'blocked';
  const n = shapeOfOutline(points).inside.length;
  if (n < def.outline.minCells || n > def.outline.maxCells) return 'badSize';
  return null;
}

/** An outline as a structure's fields: corner, bounding box, posts relative to the corner. */
export function placeOutline(points: readonly Cell[]): {
  x: number;
  y: number;
  w: number;
  h: number;
  outline: Cell[];
} {
  const b = boundsOf(points);
  return { ...b, outline: points.map((p) => ({ x: p.x - b.x, y: p.y - b.y })) };
}

/** How many residents a structure houses: the definition's capacity, scaled by area. */
export function capacityOf(theme: LoadedTheme, s: StructureInstance): number {
  const def = theme.structure(s.defId);
  const base = def?.capacity ?? 0;
  if (!def || base === 0) return 0;
  return Math.max(1, Math.round(base * areaFactor(def, areaOf(theme, s))));
}

/**
 * Why an animal can't move into a home, or null: the right kind of home, built,
 * with room, and no other species unless the home is for several (`mixed`).
 */
export function houseProblem(
  state: GameState,
  theme: LoadedTheme,
  agentDefId: string,
  home: StructureInstance,
): 'wrongHome' | 'underConstruction' | 'homeFull' | 'homeOccupied' | null {
  const agent = theme.agent(agentDefId);
  const def = theme.structure(home.defId);
  if (!agent || !def || !agent.housedIn.includes(home.defId)) return 'wrongHome';
  if (home.site !== undefined) return 'underConstruction';
  const residents = state.agents.filter((a) => a.homeUid === home.uid);
  if (residents.length >= capacityOf(theme, home)) return 'homeFull';
  if (!def.mixed && residents.some((a) => a.defId !== agentDefId)) return 'homeOccupied';
  return null;
}

/** Whether a cell belongs to a structure (for drawn ones: at least half inside). */
export function contains(theme: LoadedTheme, s: StructureInstance, cell: Cell): boolean {
  const outline = outlineOf(s);
  if (outline) return shapeOfOutline(outline).insideSet.has(key(cell));
  const { w, h } = sizeOf(theme, s);
  return cell.x >= s.x && cell.x < s.x + w && cell.y >= s.y && cell.y < s.y + h;
}

/** Whether a structure covers any part of a cell (its fence may cut through it). */
export function covers(theme: LoadedTheme, s: StructureInstance, cell: Cell): boolean {
  const outline = outlineOf(s);
  if (outline) return shapeOfOutline(outline).touchedSet.has(key(cell));
  return contains(theme, s, cell);
}

/** The structure covering a map cell, if any. */
export function structureAt(
  state: GameState,
  theme: LoadedTheme,
  cell: Cell,
): StructureInstance | undefined {
  return state.structures.find((s) => covers(theme, s, cell));
}

/** A natural thing on the open land at a cell, if any. */
export function decorAt(state: GameState, cell: Cell): GameState['decor'][number] | undefined {
  return state.decor.find((d) => d.x === cell.x && d.y === cell.y);
}

/**
 * Whether a structure can go here: on the zoo's land, over no other structure,
 * and (unless it takes them in, like a habitat) over no natural things.
 * With `outline` the structure is drawn and x, y, size are ignored.
 */
export function fits(
  state: GameState,
  theme: LoadedTheme,
  def: StructureDef,
  x: number,
  y: number,
  size: Size = def.size,
  /** A structure to leave out of the check (the one being moved). */
  ignoreUid?: string,
  outline?: readonly Cell[],
): boolean {
  let cells: Cell[];
  if (outline) {
    if (outlineProblem(theme, def, outline) !== null) return false;
    const shape = shapeOfOutline(outline);
    cells = [...shape.touchedSet].map((k) => {
      const [cx = 0, cy = 0] = k.split(',').map(Number);
      return { x: cx, y: cy };
    });
  } else {
    cells = [];
    for (let cy = y; cy < y + size.h; cy++)
      for (let cx = x; cx < x + size.w; cx++) cells.push({ x: cx, y: cy });
  }
  if (!cells.every((c) => ownsCell(state, theme, c))) return false;
  // A new habitat takes in what stands there; nothing else (and no move) may cover it.
  const takesDecor = def.ground !== undefined && ignoreUid === undefined;
  if (!takesDecor && cells.some((c) => decorAt(state, c))) return false;
  return state.structures.every((s) => {
    if (s.uid === ignoreUid) return true;
    if (!outline && !s.outline) {
      const other = sizeOf(theme, s);
      return x + size.w <= s.x || s.x + other.w <= x || y + size.h <= s.y || s.y + other.h <= y;
    }
    return !cells.some((c) => covers(theme, s, c));
  });
}

/** First free position scanning row by row, or null if the land is full. */
export function findFreeSpot(
  state: GameState,
  theme: LoadedTheme,
  defId: string,
  size?: Size,
): Cell | null {
  const def = theme.structure(defId);
  if (!def) return null;
  const s = size ?? def.size;
  const bal = balanceOf(theme.pack);
  for (let y = 0; y + s.h <= bal.mapHeight; y++) {
    for (let x = 0; x + s.w <= bal.mapWidth; x++) {
      if (fits(state, theme, def, x, y, s)) return { x, y };
    }
  }
  return null;
}

/** Terrain id of every cell of the bounding box, row by row (the default ground where none was set). */
export function groundOf(theme: LoadedTheme, s: StructureInstance): string[] {
  const def = theme.structure(s.defId);
  const { w, h } = sizeOf(theme, s);
  if (!def?.ground) return [];
  const cells = s.ground ?? [];
  return Array.from({ length: w * h }, (_, i) => cells[i] ?? def.ground ?? '');
}

/** Share of the ground covered by each terrain (0..1), over the structure's own cells. */
export function groundShares(theme: LoadedTheme, s: StructureInstance): Record<string, number> {
  const all = groundOf(theme, s);
  const { w } = sizeOf(theme, s);
  const cells = s.outline
    ? cellsOf(theme, s).map((c) => all[(c.y - s.y) * w + (c.x - s.x)] ?? '')
    : all;
  const count: Record<string, number> = {};
  for (const t of cells) count[t] = (count[t] ?? 0) + 1;
  return Object.fromEntries(Object.entries(count).map(([t, n]) => [t, n / cells.length]));
}

/** The entrance: the bottom edge of the map, in the middle (two cells wide). */
export function entranceCells(theme: LoadedTheme): Cell[] {
  const bal = balanceOf(theme.pack);
  const x = Math.floor(bal.mapWidth / 2);
  return [
    { x: x - 1, y: bal.mapHeight - 1 },
    { x, y: bal.mapHeight - 1 },
  ];
}

const isPath = (theme: LoadedTheme, s: StructureInstance): boolean =>
  theme.structure(s.defId)?.category === 'path';

/**
 * Structures visitors can reach: those touching a path that is connected to
 * the entrance (or standing at the entrance themselves). Paths count as
 * reached when they are part of that network.
 */
export function reachable(state: GameState, theme: LoadedTheme): Set<string> {
  const pathAt = new Map<string, StructureInstance>();
  for (const s of state.structures) if (isPath(theme, s)) pathAt.set(key(s), s);
  const seen = new Set<string>();
  const queue: Cell[] = [];
  const out = new Set<string>();
  for (const c of entranceCells(theme)) {
    const p = pathAt.get(key(c));
    if (p && !seen.has(key(c))) {
      seen.add(key(c));
      queue.push(c);
    }
    const s = structureAt(state, theme, c);
    if (s && !isPath(theme, s)) out.add(s.uid);
  }
  const around = (c: Cell): Cell[] => [
    { x: c.x + 1, y: c.y },
    { x: c.x - 1, y: c.y },
    { x: c.x, y: c.y + 1 },
    { x: c.x, y: c.y - 1 },
  ];
  for (let c = queue.shift(); c; c = queue.shift()) {
    const here = pathAt.get(key(c));
    if (here) out.add(here.uid);
    for (const n of around(c)) {
      if (seen.has(key(n))) continue;
      if (pathAt.has(key(n))) {
        seen.add(key(n));
        queue.push(n);
      } else {
        const s = structureAt(state, theme, n);
        if (s) out.add(s.uid);
      }
    }
  }
  return out;
}

/**
 * The walk from the entrance to a structure along the paths: path cells in
 * order, ending next to the structure. Empty if it stands at the entrance;
 * undefined if no path leads there.
 */
export function routeTo(state: GameState, theme: LoadedTheme, uid: string): Cell[] | undefined {
  const target = state.structures.find((s) => s.uid === uid);
  if (!target) return undefined;
  const paths = new Set(state.structures.filter((s) => isPath(theme, s)).map((s) => key(s)));
  const around = (c: Cell): Cell[] => [
    { x: c.x, y: c.y - 1 },
    { x: c.x - 1, y: c.y },
    { x: c.x + 1, y: c.y },
    { x: c.x, y: c.y + 1 },
  ];
  const touches = (c: Cell): boolean => around(c).some((n) => covers(theme, target, n));
  const entrance = entranceCells(theme);
  if (entrance.some((c) => covers(theme, target, c))) return [];
  const from = new Map<string, Cell | null>();
  const queue: Cell[] = [];
  for (const c of entrance) {
    if (paths.has(key(c))) {
      from.set(key(c), null);
      queue.push(c);
    }
  }
  for (let c = queue.shift(); c; c = queue.shift()) {
    if (touches(c)) {
      const route: Cell[] = [];
      for (let at: Cell | null | undefined = c; at; at = from.get(key(at))) route.unshift(at);
      return route;
    }
    for (const n of around(c)) {
      if (paths.has(key(n)) && !from.has(key(n))) {
        from.set(key(n), c);
        queue.push(n);
      }
    }
  }
  return undefined;
}

/** Whether visitors need a path to use this structure (paths themselves and service buildings don't). */
export function needsPath(theme: LoadedTheme, s: StructureInstance): boolean {
  const def = theme.structure(s.defId);
  if (!def || def.category === 'path') return false;
  return (
    (def.capacity ?? 0) > 0 ||
    (def.stats.appeal ?? 0) > 0 ||
    (def.stats.incomePerVisitor ?? 0) > 0 ||
    (def.stats.satisfaction ?? 0) > 0
  );
}
