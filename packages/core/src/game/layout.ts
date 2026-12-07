import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { StructureDef } from '../theme/theme-pack.js';
import { balanceOf } from './balance.js';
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

/** The size a structure was built with. */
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

/** How much bigger than the default size (1 = default). */
const areaFactor = (def: StructureDef, size: Size): number =>
  (size.w * size.h) / (def.size.w * def.size.h);

/** Cost for building at a size: the definition's cost scaled by area. */
export function costAt(def: StructureDef, size: Size): Record<string, number> {
  const f = areaFactor(def, size);
  return Object.fromEntries(Object.entries(def.cost).map(([id, n]) => [id, Math.round(n * f)]));
}

/** How many agents a structure houses: the definition's capacity, scaled by area. */
export function capacityOf(theme: LoadedTheme, s: StructureInstance): number {
  const def = theme.structure(s.defId);
  const base = def?.capacity ?? 0;
  if (!def || base === 0) return 0;
  return Math.max(1, Math.round(base * areaFactor(def, sizeOf(theme, s))));
}

/** The free land the player may build on: the left `landWidth` columns of the map. */
export function landWidth(state: GameState, theme: LoadedTheme): number {
  const bal = balanceOf(theme.pack);
  return Math.min(bal.mapWidth, bal.landBase + bal.landPerStar * Math.max(0, state.bestStars - 1));
}

export function fits(
  state: GameState,
  theme: LoadedTheme,
  def: StructureDef,
  x: number,
  y: number,
  size: Size = def.size,
  /** A structure to leave out of the check (the one being moved). */
  ignoreUid?: string,
): boolean {
  const bal = balanceOf(theme.pack);
  if (x + size.w > landWidth(state, theme) || y + size.h > bal.mapHeight) return false;
  return state.structures.every((s) => {
    if (s.uid === ignoreUid) return true;
    const other = sizeOf(theme, s);
    return x + size.w <= s.x || s.x + other.w <= x || y + size.h <= s.y || s.y + other.h <= y;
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

export function contains(theme: LoadedTheme, s: StructureInstance, cell: Cell): boolean {
  const { w, h } = sizeOf(theme, s);
  return cell.x >= s.x && cell.x < s.x + w && cell.y >= s.y && cell.y < s.y + h;
}

/** The structure covering a map cell, if any. */
export function structureAt(
  state: GameState,
  theme: LoadedTheme,
  cell: Cell,
): StructureInstance | undefined {
  return state.structures.find((s) => contains(theme, s, cell));
}

/** Terrain id of every cell, row by row (the default ground where none was set). */
export function groundOf(theme: LoadedTheme, s: StructureInstance): string[] {
  const def = theme.structure(s.defId);
  const { w, h } = sizeOf(theme, s);
  if (!def?.ground) return [];
  const cells = s.ground ?? [];
  return Array.from({ length: w * h }, (_, i) => cells[i] ?? def.ground ?? '');
}

/** Share of the ground covered by each terrain (0..1). */
export function groundShares(theme: LoadedTheme, s: StructureInstance): Record<string, number> {
  const cells = groundOf(theme, s);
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
  const key = (c: Cell): string => `${c.x},${c.y}`;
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
  const key = (c: Cell): string => `${c.x},${c.y}`;
  const paths = new Set(state.structures.filter((s) => isPath(theme, s)).map((s) => key(s)));
  const around = (c: Cell): Cell[] => [
    { x: c.x, y: c.y - 1 },
    { x: c.x - 1, y: c.y },
    { x: c.x + 1, y: c.y },
    { x: c.x, y: c.y + 1 },
  ];
  const touches = (c: Cell): boolean => around(c).some((n) => contains(theme, target, n));
  const entrance = entranceCells(theme);
  if (entrance.some((c) => contains(theme, target, c))) return [];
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
