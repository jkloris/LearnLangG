/**
 * Plane geometry for outlines drawn on the grid: polygons with vertices at
 * grid corners (integer coordinates; cell (x, y) spans x..x+1, y..y+1).
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Twice the signed area (positive: counter-clockwise in y-up coordinates). */
function area2(poly: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (a && b) sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

export const polygonArea = (poly: readonly Point[]): number => Math.abs(area2(poly)) / 2;

/** Even-odd rule; points exactly on an edge may go either way. */
export function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) continue;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** The part of `poly` inside the unit cell at (cx, cy) (Sutherland–Hodgman against the square). */
export function clipToCell(poly: readonly Point[], cx: number, cy: number): Point[] {
  const edges: readonly ((p: Point) => number)[] = [
    (p) => p.x - cx,
    (p) => cx + 1 - p.x,
    (p) => p.y - cy,
    (p) => cy + 1 - p.y,
  ];
  let out: Point[] = [...poly];
  for (const inside of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      if (!cur || !prev) continue;
      const dc = inside(cur);
      const dp = inside(prev);
      if (dc >= 0) {
        if (dp < 0) out.push(lerp(prev, cur, dp / (dp - dc)));
        out.push(cur);
      } else if (dp >= 0) {
        out.push(lerp(prev, cur, dp / (dp - dc)));
      }
    }
    if (out.length === 0) break;
  }
  return out;
}

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const cross = (o: Point, a: Point, b: Point): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

const onSegment = (p: Point, a: Point, b: Point): boolean =>
  cross(a, b, p) === 0 &&
  Math.min(a.x, b.x) <= p.x &&
  p.x <= Math.max(a.x, b.x) &&
  Math.min(a.y, b.y) <= p.y &&
  p.y <= Math.max(a.y, b.y);

/** Whether segments ab and cd share any point. */
export function segmentsTouch(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return onSegment(a, c, d) || onSegment(b, c, d) || onSegment(c, a, b) || onSegment(d, a, b);
}

/**
 * Whether the open chain of points crosses or touches itself (consecutive
 * segments may share their joint; with `closed`, the last joins the first).
 */
export function selfIntersects(points: readonly Point[], closed: boolean): boolean {
  const segs: [Point, Point][] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a && b) segs.push([a, b]);
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (closed && first && last && points.length > 2) segs.push([last, first]);
  for (let i = 0; i < segs.length; i++) {
    const [a, b] = segs[i] ?? [];
    if (!a || !b || (a.x === b.x && a.y === b.y)) return true;
    for (let j = i + 1; j < segs.length; j++) {
      const [c, d] = segs[j] ?? [];
      if (!c || !d) continue;
      const adjacent = j === i + 1 || (closed && i === 0 && j === segs.length - 1);
      if (adjacent) {
        // Neighbours share one joint; they must not fold back onto each other.
        const shared = j === i + 1 ? b : a;
        const p = j === i + 1 ? a : b;
        const q = j === i + 1 ? d : c;
        if (
          cross(shared, p, q) === 0 &&
          (p.x - shared.x) * (q.x - shared.x) + (p.y - shared.y) * (q.y - shared.y) > 0
        ) {
          return true;
        }
        continue;
      }
      if (segmentsTouch(a, b, c, d)) return true;
    }
  }
  return false;
}

/** Integer bounding box of points: x, y, w, h (in cells). */
export function boundsOf(points: readonly Point[]): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Cells of a closed outline: those at least half inside. `touched` also lists
 * cells the outline covers only a little (for collision checks).
 */
export function outlineCells(poly: readonly Point[]): {
  inside: Point[];
  touched: Point[];
} {
  const inside: Point[] = [];
  const touched: Point[] = [];
  if (poly.length < 3) return { inside, touched };
  const b = boundsOf(poly);
  for (let y = b.y; y < b.y + b.h; y++) {
    for (let x = b.x; x < b.x + b.w; x++) {
      const piece = clipToCell(poly, x, y);
      const a = piece.length >= 3 ? polygonArea(piece) : 0;
      if (a > 1e-9) touched.push({ x, y });
      if (a >= 0.5 - 1e-9) inside.push({ x, y });
    }
  }
  return { inside, touched };
}
