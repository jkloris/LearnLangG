import { addGood, groupsAt, keepCityId } from './army.js';
import { assaultOn } from './assault.js';
import type { CastleContent } from './content.js';
import { dropKey, fail, type CastleDraft, type SaidAs } from './draft.js';
import type { Scroll } from './schema.js';
import type { CastleState, Place } from './state.js';
import { coords, key } from './tiles.js';
import { fullGarrison, isStanding, levelAt, placeById, squares } from './world.js';

/**
 * Places change whether anyone sees it or not: castles mend their walls and
 * recruit, empty ruins are taken by bandits or a new lord. A ruin our army
 * holds can be rebuilt, and is then a city like any other.
 */

/** Own land this close keeps strangers out of a ruin. */
const OUR_REACH = 2;

const ourLandNear = (s: CastleState, k: string): boolean =>
  Object.keys(s.tiles).some((t) => squares(t, k) <= OUR_REACH);

/** One turn in the life of every place. */
export function livePlaces(d: CastleDraft): void {
  const { c, s, rng } = d;
  const bal = c.pack.balance;
  for (const p of s.world.places) {
    if (isStanding(p)) {
      if (assaultOn(s, p.id) || (s.turn + Number(p.id.slice(1))) % bal.castleEvery !== 0) continue;
      if (p.wall > 0) p.wall--;
      if (p.garrison < fullGarrison(c, s, p)) p.garrison++;
      continue;
    }
    if (p.kind !== 'ruin') continue;
    if (groupsAt(s, p.at).length > 0 || ourLandNear(s, p.at)) {
      p.since = s.turn;
      continue;
    }
    p.since ??= s.turn;
    if (s.turn - p.since < bal.ruinSafe || rng.next() >= bal.ruinTaken) continue;
    settle(d, p, rng.next() < 0.5 ? 'camp' : 'castle');
  }
}

/** Strangers move into a ruin. The player learns of it only by seeing it. */
export function settle(d: CastleDraft, p: Place, kind: 'camp' | 'castle', garrison?: number): void {
  const { c, s, rng } = d;
  p.kind = kind;
  p.level = levelAt(p.at);
  p.wall = 0;
  p.garrison = garrison ?? Math.max(3, Math.round(fullGarrison(c, s, p) * 0.6));
  for (const k of ['since', 'store', 'work', 'scouted', 'misread', 'report']) dropKey(p, k);
  if (kind === 'castle')
    p.report = rng.pick(c.pack.world.reports.filter((r) => r.level === p.level)).id;
}

/** Whether raiders may settle in a ruin they find empty. */
export const maySettle = (s: CastleState, p: Place): boolean =>
  p.kind === 'ruin' && groupsAt(s, p.at).length === 0 && !ourLandNear(s, p.at);

/** The old text in a ruin: always the same one, at the place's level. */
export function scrollOf(c: CastleContent, p: Place): Scroll | undefined {
  const at = c.pack.world.scrolls.filter((x) => x.level === p.level);
  return at[Number(p.id.slice(1)) % at.length];
}

/** Soldiers in a ruin read the text they found there: goods, knowledge, or word of another place. */
export function search(d: CastleDraft, id: string, ok: boolean): void {
  const { c, s } = d;
  const p = placeById(s, id);
  const scroll = p && scrollOf(c, p);
  if (p?.kind !== 'ruin' || !scroll) fail('unknown');
  if (groupsAt(s, p.at).length === 0) fail('notHeld');
  if (p.searched || p.misread === s.turn) fail('busy');
  if (!ok) {
    p.misread = s.turn;
    d.events.push({ type: 'searched', place: p.id, ok, gives: {} });
    return;
  }
  p.searched = true;
  const clue = scroll.clue ? unseenNear(s, p.at) : undefined;
  if (clue) {
    clue.known = { turn: s.turn, kind: clue.kind, garrison: clue.garrison, wall: clue.wall };
    const [x, y] = coords(clue.at);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = key(x + dx, y + dy);
        if (!s.world.explored.includes(k)) s.world.explored.push(k);
      }
  }
  // Word of a place we know already is worth a little knowledge.
  const gives = scroll.clue && !clue ? { [c.pack.knowledge]: 3 } : scroll.gives;
  for (const [g, n] of Object.entries(gives)) addGood(c, s, keepCityId(c, s), g, n);
  d.events.push({
    type: 'searched',
    place: p.id,
    ok,
    gives,
    ...(clue ? { clue: clue.id } : {}),
  });
}

/** The nearest place nobody has seen, castles first. */
function unseenNear(s: CastleState, k: string): Place | undefined {
  const unseen = s.world.places
    .filter((p) => !p.known)
    .sort((a, b) => squares(a.at, k) - squares(b.at, k));
  return unseen.find((p) => p.kind === 'castle') ?? unseen[0];
}

/** What a ruin still lacks before it can be rebuilt. */
export function rebuildLacks(c: CastleContent, p: Place): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [g, n] of Object.entries(c.pack.balance.rebuildCost)) {
    const missing = n - (p.store?.[g] ?? 0);
    if (missing > 0) out[g] = missing;
  }
  return out;
}

/** The order to rebuild: paid from what carts brought to the ruin. */
export function checkRebuild(d: CastleDraft, id: string): Place {
  const { c, s } = d;
  const p = placeById(s, id);
  if (p?.kind !== 'ruin') fail('unknown');
  if (p.work !== undefined) fail('busy');
  if (groupsAt(s, p.at).length === 0) fail('notHeld');
  if (Object.keys(rebuildLacks(c, p)).length > 0) fail('cannotAfford');
  return p;
}

export function startRebuild(d: CastleDraft, p: Place, said: SaidAs): void {
  const bal = d.c.pack.balance;
  for (const [g, n] of Object.entries(bal.rebuildCost)) {
    const store = { ...p.store };
    store[g] = (store[g] ?? 0) - n;
    p.store = store;
  }
  p.work = bal.rebuildTurns + (said === 'minor' ? 1 : 0);
  d.events.push({ type: 'rebuildStarted', place: p.id, turns: p.work });
}

/** Work goes on while soldiers stay; returns the ruins that are ready. */
export function rebuildStep(d: CastleDraft): Place[] {
  const { s } = d;
  const ready: Place[] = [];
  for (const p of s.world.places) {
    if (p.work === undefined) continue;
    if (groupsAt(s, p.at).length === 0) {
      delete p.work;
      d.events.push({ type: 'rebuildLost', place: p.id });
      continue;
    }
    p.work--;
    if (p.work <= 0) ready.push(p);
  }
  return ready;
}
