import { describe, expect, it } from 'vitest';
import { clipToCell, outlineCells, polygonArea, selfIntersects } from './geometry.js';

const square = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 3 },
  { x: 0, y: 3 },
];

describe('geometry', () => {
  it('measures and clips polygons', () => {
    expect(polygonArea(square)).toBe(9);
    expect(polygonArea(clipToCell(square, 1, 1))).toBe(1);
    expect(clipToCell(square, 5, 5)).toEqual([]);
    const tri = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ];
    expect(polygonArea(clipToCell(tri, 1, 0))).toBeCloseTo(0.5);
  });

  it('finds the cells inside an outline', () => {
    expect(outlineCells(square).inside).toHaveLength(9);
    const tri = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 0, y: 4 },
    ];
    // 6 whole cells, 4 halves (counted), nothing else touched
    const { inside, touched } = outlineCells(tri);
    expect(inside).toHaveLength(10);
    expect(touched).toHaveLength(10);
  });

  it('tells crossing and folding outlines apart from good ones', () => {
    expect(selfIntersects(square, true)).toBe(false);
    const bow = [
      { x: 0, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ];
    expect(selfIntersects(bow, true)).toBe(true);
    // going back along the last segment
    expect(
      selfIntersects(
        [
          { x: 0, y: 0 },
          { x: 3, y: 0 },
          { x: 1, y: 0 },
        ],
        false,
      ),
    ).toBe(true);
    // an open chain need not be closed
    expect(selfIntersects(square.slice(0, 3), false)).toBe(false);
  });
});
