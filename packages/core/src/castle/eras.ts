import type { CastleContent } from './content.js';
import type { Era, TileType } from './schema.js';
import type { CastleState } from './state.js';

/**
 * Eras: a step needs the learner's level, enough building levels and a price,
 * and is never lost. It brings stronger tiles and bigger stores; some turns
 * later the castles around have caught up.
 */

/** The era the castle can step into next, if any. */
export const nextEra = (c: CastleContent, s: CastleState): Era | undefined => c.pack.eras[s.era];

/** The era the castle is in, if it reached one. */
export const currentEra = (c: CastleContent, s: CastleState): Era | undefined =>
  s.era > 0 ? c.pack.eras[s.era - 1] : undefined;

/** Building levels above the first, over all cities. */
export function upgradesOf(s: CastleState): number {
  let n = 0;
  for (const t of Object.values(s.tiles))
    for (const b of Object.values(t.buildings)) n += (b.level ?? 1) - 1;
  return n;
}

/** What every city stores on top, from the eras reached. */
export const eraStorage = (c: CastleContent, s: CastleState): number =>
  c.pack.eras.slice(0, s.era).reduce((n, e) => n + e.storage, 0);

/** The era of the castles around: ours, `eraDelay` turns later. */
export const foeEra = (c: CastleContent, s: CastleState): number =>
  s.eraTurns.filter((t) => s.turn >= t + c.pack.balance.eraDelay).length;

/** How likely a tile is drawn: tiles of a new era come more often the bigger the land is. */
export function tileChance(c: CastleContent, s: CastleState, t: TileType): number {
  if (t.era === 0) return t.weight;
  if (t.era > s.era) return 0;
  return t.weight * Math.min(1, Object.keys(s.tiles).length / c.pack.balance.eraTilesFull);
}
