import type { CastleContent } from './content.js';
import { dropKey } from './draft.js';
import { cityBuildings, levelOf, running } from './map.js';
import type { CastleState } from './state.js';
import type { Analysis } from './tiles.js';

/**
 * The market: goods are sold and bought in lots for gold. Every lot sold
 * lowers the good's price, every lot bought raises it, and prices drift back
 * over the turns. Prices are the same everywhere; a better market or a trade
 * town gets more out of them.
 */

/** The level of a city's best market at work (a trade town always has one), or 0. */
export function marketLevel(c: CastleContent, s: CastleState, cityId: string, a: Analysis): number {
  const town = c.role(s.cities[cityId]?.role ?? '')?.effect === 'trade' ? 1 : 0;
  return Math.max(
    town,
    ...cityBuildings(c, s, cityId, a)
      .filter((x) => c.building(x.building.id)?.market && running(s, cityId, x))
      .map((x) => levelOf(x.building)),
  );
}

/** Gold for one lot of a good, sold or bought in this city (undefined: not traded). */
export function lotPrice(
  c: CastleContent,
  s: CastleState,
  cityId: string,
  good: string,
  sell: boolean,
  a: Analysis,
): number | undefined {
  const bal = c.pack.balance;
  const worth = bal.prices[good];
  const level = marketLevel(c, s, cityId, a);
  if (worth === undefined || level === 0) return undefined;
  const trade = c.role(s.cities[cityId]?.role ?? '')?.effect === 'trade' ? bal.tradeBonus : 0;
  const skill = 1 + bal.marketLevelBonus * (level - 1) + trade;
  const step = 1 - bal.priceFall;
  const fresh = worth * bal.marketLot;
  const moved = s.market[good] ?? 0;
  if (sell) return Math.floor(fresh * step ** moved * skill);
  // Never less than selling the lot back would bring.
  const back = Math.floor(fresh * step ** (moved - 1) * skill);
  return Math.max(back + 1, Math.ceil((fresh * bal.buyMarkup * step ** moved) / skill));
}

/** Prices move one lot back towards normal every `priceRecovers` turns. */
export function recoverPrices(c: CastleContent, s: CastleState): void {
  if (s.turn % c.pack.balance.priceRecovers !== 0) return;
  for (const [good, n] of Object.entries(s.market)) {
    if (Math.abs(n) <= 1) dropKey(s.market, good);
    else s.market[good] = n - Math.sign(n);
  }
}
