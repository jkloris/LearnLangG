import {
  analysisOf,
  candidates,
  cells,
  cityOfCell,
  cityOfPlot,
  connections,
  coords,
  deliveryCity,
  DIRS,
  deadSpots,
  eats,
  edgeOf,
  etaOf,
  featuresAt,
  fixedFaces,
  inSight,
  isStanding,
  neighbour,
  nextSteps,
  placeName,
  plotsAt,
  raidPlan,
  siegeOf,
  running,
  sighted,
  soldiers,
  squares,
  tileFits,
  wearStep,
  working,
  type Analysis,
  type CastleContent,
  type CastleState,
  type Group,
  type Place,
  type PlacedBuilding,
  type Plot,
  type RaidPlan,
  type TileFace,
  type Units,
} from '@sprachzoo/core';

/**
 * The castle drawn as SVG markup (bound with innerHTML): tiles from their 8 × 8
 * cell maps, walls and gaps, buildings, raids and groups. All text in here is
 * the game's own content, escaped anyway.
 */

export const TS = 64;
const CS = 8;

export interface Bounds {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface PlotDraw {
  readonly plot: Plot;
  readonly building?: PlacedBuilding;
  /** Why it stands still: paused, no food, or its forest is growing back. */
  readonly idle?: 'paused' | 'hungry' | 'resting';
}

interface TileOpts {
  readonly gaps?: readonly number[];
  readonly plots?: readonly PlotDraw[];
  /** Zoomed in: free plots and locked ones are drawn clearly. */
  readonly sel?: boolean;
  /** Lands of the four neighbours (for soft borders). */
  readonly near?: readonly (string | undefined)[];
  /** Producers here deliver nowhere. */
  readonly cut?: boolean;
}

type Texture = 'trees' | 'stones' | 'peaks' | 'rows';

const TEXTURES: Readonly<Record<string, Texture>> = {
  forest: 'trees',
  hills: 'stones',
  mountain: 'peaks',
  plains: 'rows',
};

export function esc(t: string): string {
  return t.replace(/[&<>"']/gu, (ch) => `&#${ch.charCodeAt(0)};`);
}

function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % 5;
}

const sideDist = (d: number, x: number, y: number): number => [y, 7 - x, 7 - y, x][d] ?? 99;

/** A building's little picture (16 × 16 units at scale 1). */
export function buildingIcon(
  c: CastleContent,
  b: PlacedBuilding,
  x: number,
  y: number,
  s: number,
  idle?: PlotDraw['idle'],
): string {
  const def = c.building(b.id);
  const col = def?.color ?? '#888';
  let g = `<g transform="translate(${x},${y}) scale(${s})"${idle ? ' opacity=".55"' : ''}>`;
  if (b.site) {
    return `${g}<rect x="1.5" y="1.5" width="13" height="13" fill="rgba(255,255,255,.35)" stroke="${col}" stroke-width="1.2" stroke-dasharray="2 1.2"/><path d="M4 12l8-8M4 4l8 8" stroke="${col}" stroke-width=".7" opacity=".7"/></g>`;
  }
  switch (def?.icon) {
    case 'keep':
      g += `<rect x="3.5" y="3" width="9" height="12" fill="${col}"/><path d="M3.5 3h2v-2h1.5v2h1.5v-2h1.5v2h1.5v-2h1v2" fill="${col}"/><rect x="7" y="10" width="2" height="5" fill="#2a1d14"/>`;
      break;
    case 'tower':
      g += `<rect x="5" y="3" width="6" height="12" fill="${col}"/><path d="M4 4l4-3.5 4 3.5z" fill="${col}" opacity=".8"/><rect x="7" y="6" width="2" height="2" fill="#1d2630"/>`;
      break;
    case 'mine':
      g += `<path d="M1.5 15V9Q8 1 14.5 9v6z" fill="${col}"/><path d="M5 15v-4q3-4 6 0v4z" fill="#111"/>`;
      break;
    case 'mill':
      g += `<rect x="5" y="6" width="6" height="9" fill="${col}" stroke="#7a6a4a" stroke-width=".6"/><path d="M8 6 2 1M8 6l6-5M8 6 2 11M8 6l6 5" stroke="#5a4a32" stroke-width="1.3"/>`;
      break;
    case 'quarry':
      g += `<rect x="1.5" y="9" width="6" height="5" fill="${col}"/><rect x="8.5" y="9" width="6" height="5" fill="${col}"/><rect x="5" y="4" width="6" height="5" fill="${col}" opacity=".85"/>`;
      break;
    case 'hut':
      g += `<rect x="2" y="7" width="9" height="7" fill="${col}"/><path d="M1 8l5.5-5 5.5 5z" fill="#4e2e14"/><circle cx="13" cy="12.5" r="1.8" fill="#a8743a"/><circle cx="13" cy="9.2" r="1.8" fill="#a8743a"/>`;
      break;
    case 'barn':
      g += `<rect x="2" y="7" width="12" height="8" fill="${col}"/><path d="M1 8 8 2.5 15 8z" fill="#7a2f18"/><path d="M6 15v-5h4v5" fill="none" stroke="#fff" stroke-width=".8"/>`;
      break;
    default:
      g += `<rect x="2" y="7" width="12" height="8" fill="${col}"/><path d="M1 8 8 1.5 15 8z" fill="${col}" opacity=".8"/><rect x="7" y="11" width="2" height="4" fill="#2a1d14"/>`;
  }
  if (b.damaged) g += `<path d="M2 2l12 12M14 2 2 14" stroke="#ff3b2f" stroke-width="1.6"/>`;
  for (let i = 1; i < (b.level ?? 1); i++)
    g += `<path d="M${-2 + i * 4} 15.6l1.6-2.4 1.6 2.4z" fill="#ffd34d" stroke="#5a4a12" stroke-width=".4"/>`;
  g += '</g>';
  if (idle === 'paused')
    g += `<path d="M${x + 11.5} ${y + 1}v4M${x + 14} ${y + 1}v4" stroke="#fff" stroke-width="1.5"/>`;
  else if (idle === 'hungry')
    g += `<circle cx="${x + 13}" cy="${y + 3}" r="3" fill="#b3261e" stroke="#fff" stroke-width=".7"/><path d="M${x + 13} ${y + 1.3}v2M${x + 13} ${y + 4.3}v.5" stroke="#fff" stroke-width="1"/>`;
  return g;
}

/** A cell of used-up land: stumps, dug pits, bare earth. */
function wornCell(tex: Texture, px: number, py: number, h: number): string {
  const earth = `<rect x="${px}" y="${py}" width="8.4" height="8.4" fill="${tex === 'rows' ? '#a88a5a' : '#8d7a5c'}" opacity=".55"/>`;
  if (tex === 'trees')
    return h < 2
      ? `${earth}<ellipse cx="${px + 4}" cy="${py + 5}" rx="1.7" ry="1.2" fill="#e0c08a" stroke="#6b4420" stroke-width=".8"/>`
      : earth;
  if (tex === 'rows') return earth;
  return h < 2
    ? `${earth}<path d="M${px + 1} ${py + 2.5}h6l-1.5 4h-3z" fill="#3b342c" opacity=".75"/>`
    : earth;
}

/** One tile at (ox, oy); (wx, wy) are its world coordinates, for the texture. */
export function tileSvg(
  c: CastleContent,
  t: TileFace & { readonly wall?: number; readonly wear?: number | undefined },
  ox: number,
  oy: number,
  wx: number,
  wy: number,
  opts: TileOpts = {},
): string {
  const cm = cells(c.tileTypes, t);
  const ty = c.tileType(t.type);
  const landOf = (id: string | undefined) => (id === undefined ? undefined : c.land(id));
  const own = landOf(t.land) ?? c.pack.lands[0];
  const near = opts.near ?? [];
  // Worn land: the more used up, the fewer trees, stones or rows are left.
  const worn = wearStep(
    c,
    t.wear === undefined ? { land: t.land } : { land: t.land, wear: t.wear },
  );
  let s = `<g transform="translate(${ox},${oy})">`;
  for (let i = 0; i < 64; i++) {
    const cell = cm[i];
    const x = i % 8;
    const y = i >> 3;
    const px = x * CS;
    const py = y * CS;
    const h = hash2(wx * 8 + x, wy * 8 + y);
    if (cell === 'F') {
      let land = own;
      for (let d = 0; d < 4; d++) {
        const nl = near[d];
        if (nl === undefined || nl === t.land) continue;
        const dd = sideDist(d, x, y);
        if ((dd === 0 && h < 2) || (dd === 1 && h < 1)) land = landOf(nl) ?? land;
      }
      const base = land?.color.base ?? '#7da35a';
      const dot = land?.color.dot ?? '#5d8a3a';
      s += `<rect x="${px}" y="${py}" width="8.4" height="8.4" fill="${base}"/>`;
      const tex = TEXTURES[land?.id ?? ''] ?? 'rows';
      const gone = worn > 0 && land === own && hash2(y * 5 + wx, x * 3 + wy) % 3 < worn;
      if (gone) s += wornCell(tex, px, py, h);
      else if (tex === 'trees' && h < 2)
        s += `<circle cx="${px + 4}" cy="${py + 4}" r="2.8" fill="${dot}"/>`;
      else if (tex === 'stones' && h < 1)
        s += `<ellipse cx="${px + 4}" cy="${py + 5}" rx="3" ry="2" fill="${dot}"/>`;
      else if (tex === 'peaks' && h < 2)
        s += `<path d="M${px + 1} ${py + 7}L${px + 4} ${py + 1}L${px + 7} ${py + 7}z" fill="${dot}"/>`;
      else if (tex === 'rows' && (wy * 8 + y) % 2 === 0)
        s += `<rect x="${px}" y="${py + 5}" width="8.4" height="2" fill="${dot}"/>`;
    } else if (cell === 'R' || cell === 'X') {
      s += `<rect x="${px}" y="${py}" width="8.4" height="8.4" fill="#e4d5a8"/>`;
    } else if (cell === 'M') {
      s += `<rect x="${px}" y="${py}" width="8.4" height="8.4" fill="#9cbf5a"/>`;
    } else {
      s += `<rect x="${px}" y="${py}" width="8.4" height="8.4" fill="${ty?.stone ? '#c3c7cd' : '#d2c9b6'}"/>`;
      if (h === 0)
        s += `<rect x="${px + 2}" y="${py + 2}" width="4" height="4" fill="${ty?.stone ? '#adb3bc' : '#c1b69f'}"/>`;
    }
  }
  if (ty?.monastery) {
    s += `<rect x="24" y="24" width="16" height="14" fill="#f3ede1"/><path d="M22 25 32 17 42 25z" fill="#a3362a"/><rect x="31" y="28" width="2" height="7" fill="#7a5a3a"/><rect x="29" y="30" width="6" height="2" fill="#7a5a3a"/>`;
  }
  if (ty?.shield) {
    s += `<path d="M52 4h8v6c0 3-4 5-4 5s-4-2-4-5z" fill="#2b5d9e" stroke="#fff" stroke-width=".8"/>`;
  }
  // Walls: between city and other cells inside the tile.
  const wall = Math.min(2, t.wall ?? 0);
  const wc = ['#3f342d', '#c9772c', '#d23b2b'][wall] ?? '#3f342d';
  const wd = ['', '3 2', '1 3'][wall] ?? '';
  let w = '';
  for (let i = 0; i < 64; i++) {
    if (cm[i] !== 'C') continue;
    const x = i % 8;
    const y = i >> 3;
    if (x < 7 && cm[i + 1] !== 'C') w += `M${x * 8 + 8} ${y * 8}v8`;
    if (x > 0 && cm[i - 1] !== 'C') w += `M${x * 8} ${y * 8}v8`;
    if (y < 7 && cm[i + 8] !== 'C') w += `M${x * 8} ${y * 8 + 8}h8`;
    if (y > 0 && cm[i - 8] !== 'C') w += `M${x * 8} ${y * 8}h8`;
  }
  if (w) {
    s += `<path d="${w}" stroke="${wc}" stroke-width="${ty?.stone ? 3.6 : 2.2}" ${wd ? `stroke-dasharray="${wd}"` : ''} fill="none" stroke-linecap="square"/>`;
  }
  const along = (d: number, inset: number): string => {
    let g = '';
    for (let j = 0; j < 8; j++) {
      const [x, y] = [
        [j, 0],
        [7, j],
        [j, 7],
        [0, j],
      ][d] ?? [0, 0];
      if (cm[(y ?? 0) * 8 + (x ?? 0)] !== 'C') continue;
      const px = (x ?? 0) * 8;
      const py = (y ?? 0) * 8;
      g +=
        d === 0
          ? `M${px} ${inset}h8`
          : d === 2
            ? `M${px} ${64 - inset}h8`
            : d === 1
              ? `M${64 - inset} ${py}v8`
              : `M${inset} ${py}v8`;
    }
    return g;
  };
  for (const d of opts.gaps ?? []) {
    const g = along(d, 1);
    if (g) {
      s += `<path d="${g}" stroke="#ff3b2f" stroke-width="2.5" stroke-dasharray="3 2" fill="none"/>`;
    }
  }
  for (const p of opts.plots ?? []) {
    const px = p.plot.x * CS;
    const py = p.plot.y * CS;
    if (p.building) {
      s += buildingIcon(c, p.building, px, py, 1, p.idle);
      if (p.plot.kind === 'land' && opts.cut) {
        s += `<circle cx="${px + 14.5}" cy="${py + 1.5}" r="2.2" fill="#fff" stroke="#b3261e" stroke-width=".9"/><path d="M${px + 13} ${py + 3}l3-3" stroke="#b3261e" stroke-width=".9"/>`;
      }
    } else if (p.plot.active) {
      s +=
        p.plot.kind === 'city' || opts.sel
          ? `<rect x="${px + 1.5}" y="${py + 1.5}" width="13" height="13" rx="1.5" fill="rgba(255,255,255,.14)" stroke="rgba(255,255,255,.85)" stroke-width=".9" stroke-dasharray="2 1.4"/>`
          : `<rect x="${px + 1.5}" y="${py + 1.5}" width="13" height="13" rx="1.5" fill="none" stroke="rgba(255,255,255,.4)" stroke-width=".7" stroke-dasharray="1.5 1.5"/>`;
    } else if (opts.sel) {
      s += `<rect x="${px + 1.5}" y="${py + 1.5}" width="13" height="13" rx="1.5" fill="rgba(0,0,0,.08)" stroke="rgba(40,30,25,.45)" stroke-width=".7" stroke-dasharray=".8 1.2"/>`;
    }
  }
  return `${s}</g>`;
}

/** A tile in the hand, as its own small picture. */
export function handTileSvg(c: CastleContent, t: TileFace, size = 64): string {
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${tileSvg(c, t, 0, 0, 0, 0)}</svg>`;
}

/** A tile of the map, as its own picture (the tile grows out of the map when held). */
export function placedTileSvg(c: CastleContent, s: CastleState, k: string): string {
  const t = s.tiles[k];
  if (!t) return '';
  const a = analysisOf(c, s);
  const [x, y] = coords(k);
  const tile = tileSvg(c, t, 0, 0, x, y, {
    gaps: gapsByTile(a).get(k) ?? [],
    plots: plotDraws(c, s, k, a),
    near: nearLands(s.tiles, k),
    cut: isCut(c, s, k, a),
  });
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${tile}</svg>`;
}

/** Where a group's badge sits on its tile (the i-th group there, from 0), in tile pixels. */
export function badgeAt(i: number): { x: number; y: number } {
  return { x: 14 + i * 18, y: 46 };
}

function gapsByTile(a: Analysis): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const f of a.features) {
    for (const [k, d] of f.gaps) {
      const list = out.get(k) ?? [];
      list.push(d);
      out.set(k, list);
    }
  }
  return out;
}

export function plotDraws(c: CastleContent, s: CastleState, k: string, a: Analysis): PlotDraw[] {
  const t = s.tiles[k];
  return plotsAt(c, s, k, a).map((plot) => {
    const building = t?.buildings[plot.id];
    if (!building) return { plot };
    const idle = idleOf(c, s, k, plot, building, a);
    return idle ? { plot, building, idle } : { plot, building };
  });
}

function idleOf(
  c: CastleContent,
  s: CastleState,
  at: string,
  plot: Plot,
  building: PlacedBuilding,
  a: Analysis,
): PlotDraw['idle'] {
  if (building.off) return 'paused';
  if (building.rest) return 'resting';
  const def = c.building(building.id);
  if (!def || !eats(def) || !working(building)) return undefined;
  const city = plot.kind === 'city' ? cityOfPlot(s, a, plot) : deliveryCity(c, s, at, building, a);
  return running(s, city, { at, plot, building }) ? undefined : 'hungry';
}

/** Whether producers on this tile reach no city. */
export function isCut(c: CastleContent, s: CastleState, k: string, a: Analysis): boolean {
  const t = s.tiles[k];
  if (!t) return false;
  const producer = plotsAt(c, s, k, a).some((p) => p.kind === 'land' && t.buildings[p.id]);
  return producer && connections(c, s, k, a).length === 0;
}

const nearLands = (
  tiles: Readonly<Record<string, { readonly land: string }>>,
  k: string,
): (string | undefined)[] => [0, 1, 2, 3].map((d) => tiles[neighbour(k, d)]?.land);

/** A group's badge: soldiers, and the share that can hold a gap. */
function groupBadge(c: CastleContent, g: Group | { units: Units }, sel: boolean): string {
  const n = soldiers(g.units);
  const holders = Object.entries(g.units)
    .filter(([u]) => c.unit(u)?.holdsGaps)
    .reduce((sum, [, v]) => sum + v, 0);
  const share = n > 0 ? holders / n : 0;
  return `<path d="M-10 -10h20v9c0 7-10 11-10 11s-10-4-10-11z" fill="#2b5d9e" stroke="${sel ? '#ffd75a' : '#fff'}" stroke-width="2"/><text y="2" font-size="11" text-anchor="middle" fill="#fff" font-weight="800">${n}</text><rect x="-10" y="12" width="20" height="4" fill="#5c9e4a" stroke="#fff" stroke-width=".8"/><rect x="-10" y="12" width="${(20 * share).toFixed(1)}" height="4" fill="#9fb6d6"/>${'hungry' in g && g.hungry ? '<circle cx="10" cy="-9" r="5" fill="#a3262a" stroke="#fff"/><text x="10" y="-6" font-size="8" text-anchor="middle" fill="#fff" font-weight="800">!</text>' : ''}`;
}

export interface HomeView {
  readonly selTile?: string | undefined;
  /** The hand tile being placed, as currently turned. */
  readonly placing?: TileFace | undefined;
  /** Spots the selected group can reach. */
  readonly reach?: ReadonlySet<string> | undefined;
  readonly selGroup?: number | undefined;
  /** At least this area (so the map doesn't jump when it shrinks). */
  readonly keep?: Bounds | undefined;
}

export function homeBounds(s: CastleState, keep?: Bounds): Bounds {
  const pts = [
    ...Object.keys(s.tiles),
    ...sighted(s).map((e) => e.at),
    ...s.carts.map((x) => x.at),
    ...s.groups.map((g) => g.at),
    ...s.world.places.filter((p) => p.known).map((p) => p.at),
  ].map(coords);
  let x0 = Math.min(...pts.map((p) => p[0])) - 3;
  let x1 = Math.max(...pts.map((p) => p[0])) + 3;
  let y0 = Math.min(...pts.map((p) => p[1])) - 3;
  let y1 = Math.max(...pts.map((p) => p[1])) + 3;
  // The whole explored land, with a little fog around it.
  for (const k of s.world.explored) {
    const [x, y] = coords(k);
    x0 = Math.min(x0, x - 1);
    x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y - 1);
    y1 = Math.max(y1, y + 1);
  }
  if (keep) {
    x0 = Math.min(x0, keep.x0);
    x1 = Math.max(x1, keep.x1);
    y0 = Math.min(y0, keep.y0);
    y1 = Math.max(y1, keep.y1);
  }
  return { x0, y0, x1, y1 };
}

/** The home map: the player's land, raids on their way, groups. */
export function homeMapSvg(c: CastleContent, s: CastleState, v: HomeView, b: Bounds): string {
  const a = analysisOf(c, s);
  const W = (b.x1 - b.x0 + 1) * TS;
  const H = (b.y1 - b.y0 + 1) * TS;
  const ox = (x: number): number => (x - b.x0) * TS;
  const oy = (y: number): number => (y - b.y0) * TS;
  const gaps = gapsByTile(a);
  let out = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Home map" data-x0="${b.x0}" data-y0="${b.y0}">`;
  out += `<defs><pattern id="fog" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#2b352e"/><circle cx="4" cy="5" r="1.2" fill="#34413a"/><circle cx="12" cy="12" r="1" fill="#34413a"/></pattern><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#ff5a4a"/></marker></defs>`;
  out += `<rect width="${W}" height="${H}" fill="url(#fog)"/>`;
  // Wilderness: lighter where it is in sight now, darker where it was seen before.
  const sight = inSight(s);
  let near = '';
  let past = '';
  for (const k of s.world.explored) {
    if (s.tiles[k]) continue;
    const [x, y] = coords(k);
    const square = `M${ox(x)} ${oy(y)}h64v64h-64z`;
    if (sight.has(k)) near += square;
    else past += square;
  }
  out += `<path d="${past}" fill="#4b4f42"/><path d="${near}" fill="#787a5f"/>`;
  for (const [k, t] of Object.entries(s.tiles)) {
    const [x, y] = coords(k);
    out += tileSvg(c, t, ox(x), oy(y), x, y, {
      gaps: gaps.get(k) ?? [],
      plots: plotDraws(c, s, k, a),
      sel: k === v.selTile,
      near: nearLands(s.tiles, k),
      cut: isCut(c, s, k, a),
    });
  }
  // After the tiles: a place's name reaches over the square above it.
  for (const p of s.world.places) {
    const [x, y] = coords(p.at);
    out += placeSvg(c, s, p, ox(x), oy(y), sight.has(p.at));
  }
  for (const k of deadSpots(c.tileTypes, s.tiles, fixedFaces(s))) {
    const [x, y] = coords(k);
    out += `<g transform="translate(${ox(x) + 32},${oy(y) + 32})" opacity=".85"><path d="M-9 -9l18 18M9 -9l-18 18" stroke="#e8a09a" stroke-width="3"/><text y="24" font-size="9" text-anchor="middle" fill="#e8e2d2">nothing fits</text></g>`;
  }
  if (v.placing) {
    const face = v.placing;
    for (const k of candidates(s.tiles)) {
      const [x, y] = coords(k);
      if (tileFits(c, s, face, k)) {
        out += `<rect x="${ox(x) + 3}" y="${oy(y) + 3}" width="58" height="58" rx="6" fill="rgba(227,178,60,.35)" stroke="#e3b23c" stroke-width="2.5" stroke-dasharray="6 4"/>`;
      } else if ([1, 2, 3].some((r) => tileFits(c, s, { ...face, rot: (face.rot + r) % 4 }, k))) {
        out += `<rect x="${ox(x) + 8}" y="${oy(y) + 8}" width="48" height="48" rx="6" fill="none" stroke="rgba(227,178,60,.55)" stroke-width="1.5" stroke-dasharray="2 4"/>`;
      }
    }
  }
  for (const k of v.reach ?? []) {
    const [x, y] = coords(k);
    // Moving onto raiders attacks them: mark those squares red.
    out += sighted(s).some((e) => e.at === k)
      ? `<rect x="${ox(x) + 2}" y="${oy(y) + 2}" width="60" height="60" rx="5" fill="rgba(220,60,50,.3)" stroke="#ff8a80" stroke-width="2"/><text x="${ox(x) + 32}" y="${oy(y) + 60}" font-size="9" text-anchor="middle" fill="#fff" font-weight="700">attack</text>`
      : `<rect x="${ox(x) + 2}" y="${oy(y) + 2}" width="60" height="60" rx="5" fill="rgba(80,150,255,.28)" stroke="#7fb2ff" stroke-width="1.5"/>`;
  }
  if (v.selTile !== undefined) {
    const [x, y] = coords(v.selTile);
    out += `<rect x="${ox(x) + 1}" y="${oy(y) + 1}" width="62" height="62" fill="none" stroke="#fff" stroke-width="2.5"/>`;
  }
  for (const e of sighted(s)) {
    const siege = siegeOf(s, e.id);
    const eta = siege ? undefined : etaOf(c, s, e);
    const f = featuresAt(c.tileTypes, s.tiles, e.target, 'C', a)[0];
    const city = f === undefined ? undefined : a.features[f];
    if (city && f !== undefined) {
      const ts = [...city.tiles];
      let d = '';
      for (const k of ts) {
        const t = s.tiles[k];
        if (!t) continue;
        const [x, y] = coords(k);
        const cm = cells(c.tileTypes, t);
        for (let i = 0; i < 64; i++) {
          if (cm[i] !== 'C') continue;
          if (cityOfCell(c.tileTypes, s.tiles, k, (i % 8) + 0.5, (i >> 3) + 0.5, a) !== f) continue;
          d += `M${ox(x) + (i % 8) * 8} ${oy(y) + (i >> 3) * 8}h8.4v8.4h-8.4z`;
        }
      }
      out += `<path d="${d}" fill="rgba(255,60,40,.28)"/>`;
      const cx = ts.reduce((sum, k) => sum + coords(k)[0], 0) / ts.length;
      const cy = ts.reduce((sum, k) => sum + coords(k)[1], 0) / ts.length;
      const mid = ts.reduce((best, k) => {
        const [x, y] = coords(k);
        const [bx, by] = coords(best);
        return Math.hypot(x - cx, y - cy) < Math.hypot(bx - cx, by - cy) ? k : best;
      }, ts[0] ?? e.target);
      const [lx, ly] = coords(mid);
      out += `<text x="${ox(lx) + 32}" y="${oy(ly) + 36}" font-size="11" text-anchor="middle" fill="#fff" stroke="#7a1010" stroke-width="3" paint-order="stroke" font-weight="800">Ziel${eta !== undefined ? ` · ${eta === 1 ? 'now' : `in ${eta}`}` : ''}</text>`;
      const plan: Pick<RaidPlan, 'type' | 'at' | 'into'> | undefined = siege
        ? {
            type: siege.into === undefined ? 'wall' : 'gap',
            at: siege.at,
            ...(siege.into !== undefined ? { into: siege.into } : {}),
          }
        : raidPlan(c, s, e.at, e.target);
      if (plan && plan.type !== 'field') {
        let bx: number;
        let by: number;
        const [a1, a2] = coords(plan.at);
        if (plan.type === 'gap' && plan.into !== undefined) {
          const [b1, b2] = coords(plan.into);
          bx = (ox(a1) + ox(b1)) / 2 + 32;
          by = (oy(a2) + oy(b2)) / 2 + 32;
        } else {
          const t = s.tiles[plan.at];
          const cd = t ? [0, 1, 2, 3].find((dd) => edgeOf(c.tileTypes, t, dd) === 'C') : undefined;
          const [dx, dy] = DIRS[cd ?? 0] ?? [0, 0];
          bx = ox(a1) + 32 + dx * 16;
          by = oy(a2) + 32 + dy * 16;
        }
        out += `<g transform="translate(${bx},${by})"><path d="M0 -11 3 -4 10 -6 5 0 10 6 3 4 0 11 -3 4 -10 6 -5 0 -10 -6 -3 -4z" fill="#ffd34d" stroke="#a3262a" stroke-width="1.5"/><text y="22" font-size="9.5" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="2.5" paint-order="stroke" font-weight="700">${plan.type === 'gap' ? 'gap' : 'wall'}</text></g>`;
      }
    }
    const steps = (siege ? [] : nextSteps(c, s, e)).map((k) => {
      const [x, y] = coords(k);
      return `${ox(x) + 32},${oy(y) + 32}`;
    });
    if (steps.length > 1) {
      out += `<polyline points="${steps.join(' ')}" fill="none" stroke="#ff5a4a" stroke-width="3" stroke-dasharray="6 4" marker-end="url(#ah)"/>`;
    }
    const [x, y] = coords(e.at);
    out += `<g transform="translate(${ox(x) + 16},${oy(y) + 6})"><rect x="0" y="0" width="2.5" height="40" fill="#3a2a20"/><path d="M2.5 0h28l-6 9 6 9h-28z" fill="#a3262a" stroke="#fff" stroke-width="1"/><text x="14" y="13" font-size="11" text-anchor="middle" fill="#fff" font-weight="800">${e.strength}</text>${
      eta !== undefined
        ? `<rect x="-4" y="42" width="40" height="15" rx="7" fill="#fff"/><text x="16" y="53" font-size="10.5" text-anchor="middle" fill="#a3262a" font-weight="800">${eta === 1 ? 'now' : `in ${eta}`}</text>`
        : siege
          ? `<rect x="-8" y="42" width="48" height="15" rx="7" fill="#a3262a" stroke="#fff"/><text x="16" y="53" font-size="10.5" text-anchor="middle" fill="#fff" font-weight="800">siege</text>`
          : ''
    }</g>`;
  }
  for (const x of s.carts) {
    const [cx, cy] = coords(x.at);
    out += `<g transform="translate(${ox(cx) + 40},${oy(cy) + 12})"><path d="M-9 -4h18l-2 8h-14z" fill="#a8763e" stroke="#3a2a20" stroke-width="1.4"/><circle cx="-5" cy="6" r="3" fill="#3a2a20"/><circle cx="5" cy="6" r="3" fill="#3a2a20"/><text y="-6" font-size="9" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="2.2" paint-order="stroke" font-weight="700">${x.amount}</text></g>`;
  }
  const perTile = new Map<string, number>();
  for (const g of s.groups) {
    const i = (perTile.get(g.at) ?? 0) + 1;
    perTile.set(g.at, i);
    const [x, y] = coords(g.at);
    const at = badgeAt(i - 1);
    out += `<g transform="translate(${ox(x) + at.x},${oy(y) + at.y})" opacity="${g.moved ? 0.6 : 1}">${groupBadge(c, g, g.id === v.selGroup)}</g>`;
  }
  return `${out}</svg>`;
}

/** A castle, village, ruin or camp as the player last saw it. */
function placeSvg(
  c: CastleContent,
  s: CastleState,
  p: Place,
  x: number,
  y: number,
  seen: boolean,
): string {
  const k = p.known;
  if (!k) return '';
  const wall = ['#8c8478', '#8c6a50', '#7a4a3a'][Math.min(2, k.wall)] ?? '#8c8478';
  let g: string;
  if (k.kind === 'castle') {
    g = `<rect x="6" y="6" width="52" height="52" rx="6" fill="#4d5b3f"/><path d="M12 54V26h6v-5h5v5h6v-5h6v5h6v-5h5v5h6v28z" fill="${wall}" stroke="#2f2923" stroke-width="2"/><path d="M28 54V43a4 4 0 0 1 8 0v11z" fill="#2f2923"/><path d="M32 21V7" stroke="#2f2923" stroke-width="2"/><path d="M33 7h13l-4 4 4 4H33z" fill="#5b1a24"/>`;
  } else if (k.kind === 'camp') {
    g = `<path d="M8 50 21 24l13 26zM30 50l11-22 12 22z" fill="#8a6a48" stroke="#3a2a20" stroke-width="1.8"/><path d="M17 50l4-12 4 12zM38 50l3-9 3 9z" fill="#3a2a20"/><path d="M29 56l6-8 5 8z" fill="#e07b2f"/>`;
  } else {
    g = tileSvg(c, p.face, 0, 0, 40, 40, {});
    if (k.kind === 'ruin')
      g += `<rect width="64" height="64" fill="rgba(60,50,45,.42)"/><path d="M18 46V28l5 4 3-8 4 9 5-5 2 7 5-3v14z" fill="#6f675e" stroke="#2f2923" stroke-width="1.6"/><path d="M12 50h7M43 51h8M27 53h6" stroke="#8c8478" stroke-width="4" stroke-linecap="round"/>`;
    else
      g += `<path d="M10 30l8-7 8 7v10H10zM38 24l8-7 8 7v10H38zM30 46l7-6 7 6v9H30z" fill="#efe2c4" stroke="#5a3a24" stroke-width="1.5"/><path d="M8 31l10-9 10 9M36 25l10-9 10 9M28 47l9-8 9 8" fill="none" stroke="#a3362a" stroke-width="3"/>`;
  }
  const sieged = s.assaults.some((a) => a.place === p.id);
  const name = esc(placeName(c, p));
  const width = Math.min(150, name.length * 5.9 + 12);
  const label = `<rect x="${32 - width / 2}" y="-16" width="${width}" height="15" rx="4" fill="${isStanding(k) ? '#5b1a24' : '#3d4a38'}" opacity=".94"/><text x="32" y="-4.7" font-size="9.5" text-anchor="middle" fill="#fff" font-weight="700">${name}</text>`;
  const note = sieged
    ? 'your siege'
    : p.work !== undefined
      ? `ready in ${p.work}`
      : seen
        ? ''
        : `seen T${k.turn}`;
  const foot = note
    ? `<text x="32" y="71" font-size="9" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="2.4" paint-order="stroke" font-weight="700">${note}</text>`
    : '';
  return `<g transform="translate(${x},${y})"><g opacity="${seen ? 1 : 0.55}">${g}</g>${label}${foot}</g>`;
}

/** How many defenders the player believes to be in a place. */
export function defendersText(p: Place): string {
  if (!p.known) return 'unknown';
  if (p.scouted) return `${p.known.garrison} defenders`;
  return `about ${Math.max(5, Math.round(p.known.garrison / 5) * 5)} defenders`;
}

/** Places within `far` squares, nearest first. */
export function placesNear(s: CastleState, at: string, far: number): Place[] {
  return s.world.places
    .filter((p) => p.known && squares(p.at, at) <= far)
    .sort((a, b) => squares(a.at, at) - squares(b.at, at));
}

/** Inside a tile: its plots, labelled, to tap. */
export function interiorSvg(
  c: CastleContent,
  s: CastleState,
  k: string,
  label: (p: PlotDraw) => string,
  selPlot?: string,
): string {
  const t = s.tiles[k];
  if (!t) return '';
  const a = analysisOf(c, s);
  const [wx, wy] = coords(k);
  const plots = plotDraws(c, s, k, a);
  let g = `<svg viewBox="0 0 64 64" role="img" aria-label="Inside the tile">${tileSvg(c, t, 0, 0, wx, wy, { plots, sel: true, gaps: gapsByTile(a).get(k) ?? [], cut: isCut(c, s, k, a) })}`;
  for (const p of plots) {
    const x = p.plot.x * 8;
    const y = p.plot.y * 8;
    const text = label(p);
    g += `<text x="${x + 8}" y="${y + 15.4}" font-size="${text.length > 12 ? 1.75 : 2.1}" text-anchor="middle" fill="#fff" stroke="rgba(0,0,0,.7)" stroke-width=".55" paint-order="stroke" font-weight="700" pointer-events="none">${esc(text)}</text>`;
    if (selPlot === p.plot.id) {
      g += `<rect x="${x + 0.6}" y="${y + 0.6}" width="14.8" height="14.8" rx="1.5" fill="none" stroke="#e3b23c" stroke-width="1" pointer-events="none"/>`;
    }
    g += `<rect x="${x}" y="${y}" width="16" height="16" fill="transparent" data-plot="${p.plot.id}" style="cursor:pointer"/>`;
  }
  return `${g}</svg>`;
}
