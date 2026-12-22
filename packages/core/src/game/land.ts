import type { LoadedTheme } from '../theme/loaded-theme.js';
import { balanceOf } from './balance.js';
import type { Cell } from './layout.js';
import type { GameAction, GameState } from './state.js';

/**
 * Land: the map is cut into square parcels. The zoo starts with a few at the
 * entrance and buys more next to them; better ratings allow more purchases.
 * A pack without `land.parcel` gives the whole map from the start.
 */

export const parcelKey = (x: number, y: number): string => `${x},${y}`;

export interface ParcelGrid {
  /** Cells per parcel side. */
  readonly size: number;
  readonly cols: number;
  readonly rows: number;
}

export function parcelGrid(theme: LoadedTheme): ParcelGrid | undefined {
  const bal = balanceOf(theme.pack);
  const size = bal.landParcel;
  if (size <= 0) return undefined;
  return { size, cols: Math.ceil(bal.mapWidth / size), rows: Math.ceil(bal.mapHeight / size) };
}

/** The parcels a new zoo has: a block at the bottom, centred on the entrance. */
export function startLand(theme: LoadedTheme): string[] {
  const grid = parcelGrid(theme);
  if (!grid) return [];
  const bal = balanceOf(theme.pack);
  const cols = Math.min(grid.cols, bal.landStartCols);
  const rows = Math.min(grid.rows, bal.landStartRows);
  const middle = Math.floor(bal.mapWidth / 2) / grid.size;
  const x0 = Math.max(0, Math.min(grid.cols - cols, Math.round(middle - cols / 2)));
  const out: string[] = [];
  for (let y = grid.rows - rows; y < grid.rows; y++) {
    for (let x = x0; x < x0 + cols; x++) out.push(parcelKey(x, y));
  }
  return out;
}

const ownedCache = new WeakMap<readonly string[], ReadonlySet<string>>();

function owned(state: GameState): ReadonlySet<string> {
  const land = state.land ?? [];
  let set = ownedCache.get(land);
  if (!set) {
    set = new Set(land);
    ownedCache.set(land, set);
  }
  return set;
}

export function ownsParcel(state: GameState, x: number, y: number): boolean {
  return owned(state).has(parcelKey(x, y));
}

/** Whether a cell is on the map and on the zoo's own land. */
export function ownsCell(state: GameState, theme: LoadedTheme, c: Cell): boolean {
  const bal = balanceOf(theme.pack);
  if (c.x < 0 || c.y < 0 || c.x >= bal.mapWidth || c.y >= bal.mapHeight) return false;
  const grid = parcelGrid(theme);
  if (!grid) return true;
  return ownsParcel(state, Math.floor(c.x / grid.size), Math.floor(c.y / grid.size));
}

/** Parcels bought so far (beyond the ones the zoo started with). */
function bought(state: GameState, theme: LoadedTheme): number {
  const bal = balanceOf(theme.pack);
  return Math.max(0, (state.land?.length ?? 0) - bal.landStartCols * bal.landStartRows);
}

/** What the next parcel costs, in money. */
export function landPrice(state: GameState, theme: LoadedTheme): number {
  const bal = balanceOf(theme.pack);
  return Math.round(bal.landPrice * (1 + bal.landPriceGrowth * bought(state, theme)));
}

/** How many more parcels the current best rating allows. */
export function landAllowance(state: GameState, theme: LoadedTheme): number {
  const bal = balanceOf(theme.pack);
  return Math.max(0, bal.landPerStar * state.bestStars - bought(state, theme));
}

export type ParcelStatus =
  /** The zoo's already. */
  | 'owned'
  /** Next to the zoo's land and allowed: can be bought now (if there is money). */
  | 'forSale'
  /** Not next to the zoo's land. */
  | 'far'
  /** Next to it, but a better rating is needed first. */
  | 'needStars';

export function parcelStatus(
  state: GameState,
  theme: LoadedTheme,
  x: number,
  y: number,
): ParcelStatus {
  if (ownsParcel(state, x, y)) return 'owned';
  const near = [
    [x + 1, y],
    [x - 1, y],
    [x, y + 1],
    [x, y - 1],
  ].some(([nx, ny]) => ownsParcel(state, nx ?? -1, ny ?? -1));
  if (!near) return 'far';
  return landAllowance(state, theme) > 0 ? 'forSale' : 'needStars';
}

/**
 * Brings an older save up to date: coordinates move with the entrance when the
 * map grew (the entrance stays bottom middle), and a save from before parcels
 * gets the starting land plus every parcel its old map covered.
 */
export function migrateLayout(state: GameState, theme: LoadedTheme): GameState {
  const bal = balanceOf(theme.pack);
  const old = state.map ?? { w: 30, h: 20 };
  const dx = Math.max(0, Math.floor(bal.mapWidth / 2) - Math.floor(old.w / 2));
  const dy = Math.max(0, bal.mapHeight - old.h);
  const out: GameState = { ...state, map: { w: bal.mapWidth, h: bal.mapHeight } };
  if (dx !== 0 || dy !== 0) {
    const shift = <T extends Cell>(c: T): T => ({ ...c, x: c.x + dx, y: c.y + dy });
    out.structures = state.structures.map((s) => shift(s));
    out.decor = state.decor.map((d) => shift(d));
    out.drafts = state.drafts.map((d) => ({ ...d, points: d.points.map(shift) }));
    out.groundAt = Object.fromEntries(
      Object.entries(state.groundAt).map(([k, t]) => {
        const [x = 0, y = 0] = k.split(',').map(Number);
        return [`${x + dx},${y + dy}`, t];
      }),
    );
    out.pending = state.pending.map((p) => ({ ...p, action: shiftAction(p.action, dx, dy) }));
  }
  const grid = parcelGrid(theme);
  if (state.land === undefined) {
    const land = new Set(startLand(theme));
    if (grid) {
      for (let y = dy; y < dy + old.h; y += 1) {
        for (let x = dx; x < dx + old.w; x += 1) {
          land.add(parcelKey(Math.floor(x / grid.size), Math.floor(y / grid.size)));
        }
      }
    }
    out.land = [...land];
  }
  return out;
}

function shiftAction(a: GameAction, dx: number, dy: number): GameAction {
  const move = (c: Cell): Cell => ({ x: c.x + dx, y: c.y + dy });
  switch (a.type) {
    case 'build':
      return {
        ...a,
        ...move(a),
        ...(a.outline ? { outline: a.outline.map(move) } : {}),
      };
    case 'move':
    case 'furnish':
    case 'unfurnish':
      return { ...a, ...move(a) };
    case 'paint':
      return { ...a, cells: a.cells.map(move) };
    case 'moveItem':
      return { ...a, from: move(a.from), to: move(a.to) };
    case 'reshape':
      return { ...a, outline: a.outline.map(move) };
    default:
      return a;
  }
}
