import { addGood } from './army.js';
import type { CastleContent } from './content.js';
import { fail, type CastleDraft } from './draft.js';
import { analysisOf, connections } from './map.js';
import type { Talk, VillageOffer } from './schema.js';
import type { CastleState, Place } from './state.js';
import { edgeOf, neighbour } from './tiles.js';
import { placeById } from './world.js';

/**
 * Villages are neutral. Once a road joins one to a city of ours, a short
 * conversation in German opens its trade: one swap of goods each turn.
 */

/** The city a road joins to a village, if any: the one its goods come from and go to. */
export function villageCity(c: CastleContent, s: CastleState, p: Place): string | undefined {
  const a = analysisOf(c, s);
  for (let d = 0; d < 4; d++) {
    const k = neighbour(p.at, d);
    if (edgeOf(c.tileTypes, p.face, d) !== 'R' || !s.tiles[k]) continue;
    const city = connections(c, s, k, a)[0]?.city;
    if (city !== undefined) return city;
  }
  return undefined;
}

/** The conversation a village has with us: always the same one, at its level. */
export function talkOf(c: CastleContent, p: Place): Talk | undefined {
  const at = c.pack.world.talks.filter((t) => t.level === p.level);
  return at[Number(p.id.slice(1)) % at.length];
}

export const offerOf = (c: CastleContent, p: Place): VillageOffer | undefined =>
  c.pack.world.offers.find((o) => o.id === p.offer);

function village(d: CastleDraft, id: string): { p: Place; city: string } {
  const p = placeById(d.s, id);
  if (p?.kind !== 'village') fail('unknown');
  const city = villageCity(d.c, d.s, p);
  if (city === undefined) fail('noRoad');
  return { p, city };
}

/** The conversation is over: understood well enough, the village trades from now on. */
export function talk(d: CastleDraft, id: string, score: number): void {
  const { c, s, rng } = d;
  const { p } = village(d, id);
  if (p.offer !== undefined || p.misread === s.turn) fail('busy');
  const ok = score >= c.pack.balance.talkPass;
  if (ok) p.offer = rng.pick(c.pack.world.offers).id;
  else p.misread = s.turn;
  d.events.push({ type: 'talked', place: p.id, ok });
}

/** One swap with a village, once a turn. */
export function barter(d: CastleDraft, id: string): void {
  const { c, s } = d;
  const { p, city } = village(d, id);
  const offer = offerOf(c, p);
  if (!offer) fail('unknown');
  if (p.traded === s.turn) fail('busy');
  const goods = s.cities[city]?.goods;
  const { wants, gives } = offer;
  if (!goods || (goods[wants.good] ?? 0) < wants.amount) fail('notEnough');
  goods[wants.good] = (goods[wants.good] ?? 0) - wants.amount;
  addGood(c, s, city, gives.good, gives.amount);
  p.traded = s.turn;
  d.events.push({ type: 'bartered', place: p.id, gave: wants, got: gives });
}
