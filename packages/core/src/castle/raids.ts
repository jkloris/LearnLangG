import {
  addGood,
  cityGroups,
  dirBetween,
  etaOf,
  fieldGroupsAt,
  loot,
  moveCost,
  raidPlan,
} from './army.js';
import { assaultOn } from './assault.js';
import { isHeld } from './carts.js';
import type { CastleDraft } from './draft.js';
import { foeEra } from './eras.js';
import {
  analysisOf,
  deliveryCity,
  featureOfCity,
  isWalled,
  plotsAt,
  wallState,
  working,
} from './map.js';
import { maySettle, settle } from './ruins.js';
import { siegeOf, startSiege } from './siege.js';
import type { CastleState, Enemy, Place } from './state.js';
import { raidTexts, vagueText } from './texts.js';
import { coords, featuresAt, key, KEEP_KEY } from './tiles.js';
import { isStanding, placeAt, squares } from './world.js';

/**
 * Raids: they set out from castles and camps, up to three groups at once.
 * While they are far away only their rough direction is known; on the way
 * they may split or turn towards another city, and they wreck producers they
 * pass outside the walls.
 */

/** Raiders further than this from own land and soldiers are only a rumour. */
const SEEN_FROM = 4;
const MAX_GROUPS = 3;
/** Producers one group wrecks on its way, at most. */
const MAX_WRECKED = 2;

/** Raiders the player knows more of than a rough direction. */
export const sighted = (s: CastleState): Enemy[] => s.enemies.filter((e) => !e.vague);

// ---------------------------------------------------------------- on the way

/** A raid walks; a defended city is besieged, an undefended one battered and looted. */
export function moveEnemy(d: CastleDraft, enemy: Enemy): void {
  const { c, s } = d;
  if (siegeOf(s, enemy.id)) return;
  const getIn = (at: string, viaGap: boolean): void => {
    d.events.push({ type: 'raidBrokeIn', enemy: enemy.id, at, viaGap, defended: false });
    loot(d, enemy, at);
  };
  let mp = c.pack.balance.enemyMovement;
  for (let g = 0; mp >= 0 && g < 10; g++) {
    const plan = raidPlan(c, s, enemy.at, enemy.target);
    if (!plan) {
      s.enemies = s.enemies.filter((e) => e.id !== enemy.id);
      d.events.push({ type: 'raidTurnedBack', enemy: enemy.id });
      return;
    }
    const next = plan.path[0];
    if (next !== undefined) {
      const cost = moveCost(c, s, enemy.at, next, dirBetween(enemy.at, next));
      if (cost > mp) break;
      enemy.at = next;
      mp -= cost;
      if (fieldGroupsAt(c, s, next).length > 0) {
        s.pending.push({ kind: 'field', enemy: enemy.id, at: next });
        d.events.push({ type: 'battleQueued', kind: 'field' });
        return;
      }
      plunder(d, enemy);
      continue;
    }
    if (plan.type === 'field') {
      const ruin = placeAt(s, enemy.target);
      if (ruin && maySettle(s, ruin)) {
        // The soldiers are gone: the raiders move in.
        settle(d, ruin, 'camp', Math.max(3, enemy.strength));
        s.enemies = s.enemies.filter((e) => e.id !== enemy.id);
      } else enemy.target = pickTarget(d, enemy.target) ?? enemy.target;
      return;
    }
    if (cityGroups(c, s, plan.into ?? plan.at, analysisOf(c, s)).length > 0) {
      startSiege(d, enemy, plan.at, plan.into);
      return;
    }
    if (plan.type === 'gap') {
      if (mp < 1) break;
      getIn(plan.into ?? plan.at, true);
      return;
    }
    const t = s.tiles[plan.at];
    if (!t || mp < 2) break;
    mp -= 2;
    const a = analysisOf(c, s);
    if (wallState(c, s, plan.at, a) < 2) {
      t.wall++;
      d.events.push({ type: 'wallBattered', at: plan.at, state: wallState(c, s, plan.at, a) });
    } else {
      getIn(plan.at, false);
      return;
    }
  }
}

/** A producer outside the walls on the raiders' way is wrecked, and some of its goods are gone. */
function plunder(d: CastleDraft, enemy: Enemy): void {
  const { c, s } = d;
  const t = s.tiles[enemy.at];
  if (!t || isWalled(c, t) || (enemy.wrecked ?? 0) >= MAX_WRECKED) return;
  const a = analysisOf(c, s);
  for (const plot of plotsAt(c, s, enemy.at, a)) {
    const b = t.buildings[plot.id];
    if (plot.kind !== 'land' || !b || !working(b)) continue;
    const good = c.building(b.id)?.make?.good;
    const city = deliveryCity(c, s, enemy.at, b, a);
    const store = city === undefined ? undefined : s.cities[city]?.goods;
    const stolen = good === undefined ? 0 : Math.min(c.pack.balance.plunder, store?.[good] ?? 0);
    b.damaged = true;
    enemy.wrecked = (enemy.wrecked ?? 0) + 1;
    if (good !== undefined && stolen > 0) addGood(c, s, city, good, -stolen);
    d.events.push({
      type: 'plundered',
      at: enemy.at,
      building: b.id,
      ...(good !== undefined && stolen > 0 ? { good, amount: stolen } : {}),
    });
    return;
  }
}

/** On the way a group may split in two or turn towards another city (once each). */
export function raidWhims(d: CastleDraft): void {
  const { c, s, rng } = d;
  const bal = c.pack.balance;
  if (s.turn < bal.whimsFrom) return;
  for (const e of [...s.enemies]) {
    if (e.turned || siegeOf(s, e.id) || rng.next() >= bal.whims) continue;
    if ((etaOf(c, s, e) ?? 0) < 2) continue;
    const target = pickTarget(d, e.target);
    if (target === undefined) continue;
    e.turned = true;
    if (s.enemies.length < MAX_GROUPS && e.strength >= 10 && rng.next() < 0.5) {
      const half = Math.floor(e.strength / 2);
      e.strength -= half;
      const id = s.nextId++;
      const twin: Enemy = { ...e, id, strength: half, initial: half, target };
      s.enemies.push(twin);
      describe(d, twin);
      if (!e.vague) d.events.push({ type: 'raidSplit', enemy: e.id, strength: half });
    } else {
      e.target = target;
      if (!e.vague) d.events.push({ type: 'raidTurned', enemy: e.id });
    }
    describe(d, e);
  }
}

// ---------------------------------------------------------------- what is known of them

/** The side a raid comes from, seen from its target: the main direction, then the other one. */
function sidesOf(at: string, target: string): [number, number] {
  const [ex, ey] = coords(at);
  const [tx, ty] = coords(target);
  const dx = ex - tx;
  const dy = ey - ty;
  const ew = dx > 0 ? 1 : 3;
  const ns = dy > 0 ? 2 : 0;
  return Math.abs(dx) > Math.abs(dy) ? [ew, ns] : [ns, ew];
}

/** Writes the watch's report: exact once the raiders are close, else only two directions. */
function describe(d: CastleDraft, e: Enemy): void {
  const { c, s } = d;
  const sides = sidesOf(e.at, e.target);
  if (e.vague && !e.vague.includes(sides[0])) e.vague = sides;
  if (e.vague) e.text = vagueText(c, d.ctx, e.vague);
  else
    e.text = raidTexts(
      c,
      d.ctx,
      e.strength,
      sides[0],
      etaOf(c, s, e) ?? 1,
      isHeld(s, e.target),
    ).text;
}

/** Raiders who came close are seen for what they are. */
export function sightRaids(d: CastleDraft): void {
  const { c, s } = d;
  const ours = [...Object.keys(s.tiles), ...s.groups.map((g) => g.at)];
  for (const e of s.enemies) {
    if (!e.vague || !ours.some((k) => squares(k, e.at) <= SEEN_FROM)) continue;
    delete e.vague;
    describe(d, e);
    const eta = etaOf(c, s, e);
    d.events.push({ type: 'raidSighted', enemy: e.id, strength: e.strength, eta });
  }
}

// ---------------------------------------------------------------- setting out

/** A city tile to attack: the keep's city most often. */
function pickTarget(d: CastleDraft, not?: string): string | undefined {
  const { c, s, rng } = d;
  const a = analysisOf(c, s);
  const skip = not === undefined ? undefined : featuresAt(c.tileTypes, s.tiles, not, 'C', a)[0];
  const keep = featuresAt(c.tileTypes, s.tiles, KEEP_KEY, 'C', a)[0];
  const cities = Object.keys(s.cities)
    .map((id) => featureOfCity(s, a, id))
    .filter((f): f is number => f !== undefined && f !== skip);
  if (cities.length === 0) return undefined;
  const f = keep !== undefined && keep !== skip && rng.next() < 0.6 ? keep : rng.pick(cities);
  return rng.pick([...(a.features[f]?.tiles ?? [])].sort());
}

/** How many raiders come, all groups together: more with the turns and with the land. */
export function raidSize(d: CastleDraft): number {
  const bal = d.c.pack.balance;
  const n =
    bal.raidBase +
    Math.floor(Object.keys(d.s.tiles).length * bal.raidPerTile + d.s.turn * bal.raidPerTurn) +
    d.rng.int(0, bal.raidSpread);
  return Math.round(n * (1 + foeEra(d.c, d.s) * bal.eraRaids));
}

/** One to three groups set out, each from another castle or camp. */
export function spawnRaids(d: CastleDraft): void {
  const { c, s, rng } = d;
  const bal = c.pack.balance;
  const land = Object.keys(s.tiles);
  const far = (p: Place): number => Math.min(...land.map((k) => squares(k, p.at)));
  const homes = s.world.places
    .filter((p) => isStanding(p) && !assaultOn(s, p.id))
    .map((p) => ({ p, far: far(p) }))
    .filter((x) => x.far <= bal.raidFrom)
    .sort((x, y) => x.far - y.far)
    .slice(0, 5);
  let groups = 1;
  while (groups < MAX_GROUPS && rng.next() < Math.min(0.5, (s.turn - bal.whimsFrom) / 60)) groups++;
  const all = raidSize(d) * (1 + 0.15 * (groups - 1));
  for (let i = 0; i < groups; i++) {
    const home = homes.length > 0 ? homes.splice(rng.int(0, homes.length), 1)[0]?.p : undefined;
    const share = (all / groups) * (home?.kind === 'camp' ? bal.campRaid : 1);
    spawnRaid(d, Math.max(3, Math.round(share)), home);
  }
}

/** A raid on a city (or on soldiers in a ruin), first heard of about `raidEta` turns away. */
function spawnRaid(d: CastleDraft, strength: number, home: Place | undefined): void {
  const { c, s, rng } = d;
  const bal = c.pack.balance;
  const held = s.world.places.filter((p) => isHeld(s, p.at));
  const target = held.length > 0 && rng.next() < bal.raidRuin ? rng.pick(held).at : pickTarget(d);
  if (target === undefined) return;
  const [tx, ty] = coords(target);
  const land = Object.keys(s.tiles);
  const way = home ? Math.max(2, squares(home.at, target)) : Infinity;
  const towards = home
    ? Math.atan2(coords(home.at)[1] - ty, coords(home.at)[0] - tx)
    : rng.next() * Math.PI * 2;
  let best: { k: string; eta: number; score: number } | undefined;
  for (let i = 0; i < 30; i++) {
    const wide = home ? 0.3 + i * 0.05 : Math.PI;
    const angle = towards + (rng.next() * 2 - 1) * wide;
    const dd = Math.min(way, 5 + rng.int(0, 7));
    const k = key(tx + Math.round(Math.cos(angle) * dd), ty + Math.round(Math.sin(angle) * dd));
    if (s.tiles[k] || placeAt(s, k) || s.enemies.some((e) => e.at === k)) continue;
    const eta = etaOf(c, s, { at: k, target });
    if (eta === undefined) continue;
    const near = Math.min(...land.map((t) => squares(t, k)));
    const score = Math.abs(eta - bal.raidEta) + Math.max(0, SEEN_FROM + 1 - near) * 0.7;
    if (!best || score < best.score) best = { k, eta, score };
    if (score === 0) break;
  }
  if (!best) return;
  const sides = sidesOf(best.k, target);
  const id = s.nextId++;
  const e: Enemy = {
    id,
    at: best.k,
    strength,
    initial: strength,
    target,
    text: {},
    // Camps have nobody who writes letters.
    letter:
      home?.kind === 'camp' ? {} : raidTexts(c, d.ctx, strength, sides[0], best.eta, false).letter,
    vague: rng.next() < 0.5 ? sides : [sides[1], sides[0]],
  };
  describe(d, e);
  s.enemies.push(e);
  s.notes.raid = sides[0];
  d.events.push({ type: 'raidSpawned', enemy: id });
}
