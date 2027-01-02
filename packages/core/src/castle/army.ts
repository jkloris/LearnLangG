import type { CastleContent } from './content.js';
import { dropKey, type CastleDraft } from './draft.js';
import {
  analysisOf,
  cityBuildings,
  citiesAt,
  featureOfCity,
  isFortress,
  isWalled,
  keepCity,
  levelOf,
  running,
  wallState,
  working,
} from './map.js';
import type { BattleMode } from './schema.js';
import type { Battle, CastleState, Enemy, Group } from './state.js';
import { raidTexts } from './texts.js';
import {
  coords,
  edgeOf,
  featuresAt,
  hasOpenLand,
  key,
  KEEP_KEY,
  neighbour,
  opposite,
  type Analysis,
} from './tiles.js';

/**
 * Soldiers, raiders and battles: movement on whole tiles, the raiders' way
 * into a city, battle rounds, raids and the expedition to the rival's map.
 */

export type Units = Record<string, number>;

export const soldiers = (units: Readonly<Units>): number =>
  Object.values(units).reduce((sum, n) => sum + n, 0);

// ---------------------------------------------------------------- movement

/** Movement cost from tile u to its neighbour v on side d: road ½, land 1, forest 2, wilderness 1½. */
export function moveCost(
  c: CastleContent,
  s: CastleState,
  u: string,
  v: string,
  d: number,
): number {
  const tv = s.tiles[v];
  if (!tv) return 1.5;
  const tu = s.tiles[u];
  if (tu && edgeOf(c.tileTypes, tu, d) === 'R' && edgeOf(c.tileTypes, tv, opposite(d)) === 'R')
    return 0.5;
  if (c.land(tv.land)?.cover && hasOpenLand(c.tileTypes, tv)) return 2;
  return 1;
}

const dirBetween = (a: string, b: string): number =>
  [0, 1, 2, 3].find((d) => neighbour(a, d) === b) ?? 0;

/** Tiles a group can reach with `mp` movement points (raiders stop a march). */
export function reach(
  c: CastleContent,
  s: CastleState,
  from: string,
  mp: number,
): Map<string, number> {
  const dist = new Map<string, number>([[from, 0]]);
  const done = new Set<string>();
  const open = [from];
  const foe = new Set(s.enemies.map((e) => e.at));
  const out = new Map<string, number>();
  while (open.length > 0) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) {
      if ((dist.get(open[i] ?? '') ?? 0) < (dist.get(open[bi] ?? '') ?? 0)) bi = i;
    }
    const u = open.splice(bi, 1)[0] ?? from;
    if (done.has(u)) continue;
    done.add(u);
    const du = dist.get(u) ?? 0;
    if (u !== from) out.set(u, du);
    if (foe.has(u) && u !== from) continue;
    for (let d = 0; d < 4; d++) {
      const v = neighbour(u, d);
      const cost = du + moveCost(c, s, u, v, d);
      const dv = dist.get(v);
      if (cost <= mp && (dv === undefined || cost < dv)) {
        dist.set(v, cost);
        open.push(v);
      }
    }
  }
  return out;
}

/** The raiders' way into a city: through a gap, or by battering the weakest wall. */
export interface RaidPlan {
  readonly cost: number;
  readonly type: 'wall' | 'gap';
  /** Where it ends: the wall tile, or the spot before the gap. */
  readonly at: string;
  /** The city tile behind the gap. */
  readonly into?: string;
  /** Tiles to walk, not counting the start. */
  readonly path: readonly string[];
}

/** What battering a wall costs in movement, by its state (intact, damaged, broken). */
const WALL_COST = [6, 4, 2] as const;

export function raidPlan(
  c: CastleContent,
  s: CastleState,
  from: string,
  target: string,
): RaidPlan | undefined {
  const a = analysisOf(c, s);
  const ci = featuresAt(c.tileTypes, s.tiles, target, 'C', a)[0];
  if (ci === undefined) return undefined;
  const city = a.features[ci];
  if (!city) return undefined;
  const inCity = (k: string): boolean => city.tiles.has(k);
  const [fx, fy] = coords(from);
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const done = new Set<string>();
  const open = [from];
  let best: Omit<RaidPlan, 'path'> | undefined;
  while (open.length > 0) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) {
      if ((dist.get(open[i] ?? '') ?? 0) < (dist.get(open[bi] ?? '') ?? 0)) bi = i;
    }
    const u = open.splice(bi, 1)[0] ?? from;
    if (done.has(u)) continue;
    done.add(u);
    const du = dist.get(u) ?? 0;
    if (best && du >= best.cost) break;
    const tu = s.tiles[u];
    if (tu && inCity(u)) {
      const cost = du + (WALL_COST[wallState(c, s, u, a)] ?? 2);
      if (!best || cost < best.cost) best = { cost, type: 'wall', at: u };
    }
    for (let d = 0; d < 4; d++) {
      const v = neighbour(u, d);
      const [vx, vy] = coords(v);
      if (Math.abs(vx - fx) + Math.abs(vy - fy) > 16) continue;
      const tv = s.tiles[v];
      if (tu && edgeOf(c.tileTypes, tu, d) === 'C') continue;
      if (tv && edgeOf(c.tileTypes, tv, opposite(d)) === 'C') {
        if (!tu && inCity(v)) {
          const cost = du + 1;
          if (!best || cost < best.cost) best = { cost, type: 'gap', at: u, into: v };
        }
        continue;
      }
      const cost = du + moveCost(c, s, u, v, d);
      const dv = dist.get(v);
      if (dv === undefined || cost < dv) {
        dist.set(v, cost);
        prev.set(v, u);
        open.push(v);
      }
    }
  }
  if (!best) return undefined;
  const path: string[] = [];
  let k = best.at;
  while (k !== from) {
    path.unshift(k);
    k = prev.get(k) ?? from;
  }
  return { ...best, path };
}

/**
 * End turns until a raid gets into its city (1 = this End turn), walking
 * its way turn by turn as the raiders do: movement left over at the end of
 * a turn is lost, and each blow at the wall costs 2.
 */
export function etaOf(
  c: CastleContent,
  s: CastleState,
  e: Pick<Enemy, 'at' | 'target'>,
): number | undefined {
  const plan = raidPlan(c, s, e.at, e.target);
  if (!plan) return undefined;
  const a = analysisOf(c, s);
  const fortress = plan.type === 'wall' && isFortress(c, s, plan.at, a);
  let raw = plan.type === 'wall' ? (s.tiles[plan.at]?.wall ?? 0) : 0;
  const state = (): number => (fortress ? Math.max(0, raw - 1) : Math.min(2, raw));
  let pos = e.at;
  let i = 0;
  for (let turn = 1; turn <= 40; turn++) {
    let mp = c.pack.balance.enemyMovement;
    while (mp > 0) {
      const next = plan.path[i];
      if (next !== undefined) {
        const cost = moveCost(c, s, pos, next, dirBetween(pos, next));
        if (cost > mp) break;
        mp -= cost;
        pos = next;
        i++;
        continue;
      }
      if (plan.type === 'gap') {
        if (mp < 1) break;
        return turn;
      }
      if (mp < 2) break;
      mp -= 2;
      if (state() < 2) raw++;
      else return turn;
    }
  }
  return undefined;
}

/** Where a raid will walk next turn (for the arrow on the map), starting with where it stands. */
export function nextSteps(c: CastleContent, s: CastleState, e: Enemy): string[] {
  const pts = [e.at];
  let pos = e.at;
  let mp = c.pack.balance.enemyMovement;
  for (let g = 0; mp > 0 && g < 8; g++) {
    const plan = raidPlan(c, s, pos, e.target);
    if (!plan) break;
    const next = plan.path[0];
    if (next !== undefined) {
      const cost = moveCost(c, s, pos, next, dirBetween(pos, next));
      if (cost > mp) break;
      pos = next;
      mp -= cost;
      pts.push(pos);
      continue;
    }
    pts.push(plan.type === 'gap' ? (plan.into ?? plan.at) : plan.at);
    break;
  }
  return pts;
}

// ---------------------------------------------------------------- groups

export const groupsAt = (s: CastleState, k: string): Group[] => s.groups.filter((g) => g.at === k);

/** Groups in the open on a tile (not inside walls): they meet raiders walking by. */
export const fieldGroupsAt = (c: CastleContent, s: CastleState, k: string): Group[] =>
  isWalled(c, s.tiles[k]) ? [] : groupsAt(s, k);

/** Groups standing in a city (on any tile with part of it). */
export function cityGroups(c: CastleContent, s: CastleState, k: string, a: Analysis): Group[] {
  const city = citiesAt(c, s, k, a)[0];
  if (!city) return [];
  const f = featureOfCity(s, a, city.id);
  const tiles = f === undefined ? new Set<string>() : (a.features[f]?.tiles ?? new Set<string>());
  return s.groups.filter((g) => tiles.has(g.at));
}

/** Units of several groups added up. */
export function unitsOf(groups: readonly { units: Readonly<Units> }[]): Units {
  const out: Units = {};
  for (const g of groups) for (const [u, n] of Object.entries(g.units)) out[u] = (out[u] ?? 0) + n;
  return out;
}

/** Mean strength per soldier in a situation. */
export function powerOf(c: CastleContent, units: Readonly<Units>, mode: BattleMode): number {
  const n = soldiers(units);
  if (n === 0) return 1;
  let sum = 0;
  for (const [id, k] of Object.entries(units)) sum += k * (c.unit(id)?.power[mode] ?? 1);
  return sum / n;
}

/** Removes `lose` soldiers spread over the unit kinds in proportion. */
export function removeSoldiers(units: Units, lose: number): void {
  let left = Math.min(lose, soldiers(units));
  const total = soldiers(units);
  if (left <= 0 || total === 0) return;
  const ids = Object.keys(units).sort();
  const share = ids.map((id) => ({ id, cut: Math.floor(((units[id] ?? 0) * left) / total) }));
  for (const x of share) {
    units[x.id] = (units[x.id] ?? 0) - x.cut;
    left -= x.cut;
  }
  for (const id of ids.sort((a, b) => (units[b] ?? 0) - (units[a] ?? 0))) {
    if (left <= 0) break;
    if ((units[id] ?? 0) > 0) {
      units[id] = (units[id] ?? 0) - 1;
      left--;
    }
  }
  for (const id of ids) if ((units[id] ?? 0) <= 0) dropKey(units, id);
}

/** Leaves `left` soldiers in these groups, losses taken group by group; empty groups go. */
function hurtGroups(s: CastleState, ids: readonly number[], left: number): void {
  const gs = s.groups.filter((g) => ids.includes(g.id));
  let lose = soldiers(unitsOf(gs)) - left;
  for (const g of gs) {
    const l = Math.min(soldiers(g.units), lose);
    removeSoldiers(g.units, l);
    lose -= l;
  }
  s.groups = s.groups.filter((g) => soldiers(g.units) > 0);
}

// ---------------------------------------------------------------- battles

interface BattleSpec {
  readonly kind: Battle['kind'];
  readonly units: Readonly<Units>;
  readonly groups: readonly number[];
  readonly foe: number;
  readonly ourPower: number;
  readonly foePower: number;
  readonly bonus: number;
  readonly enemy?: number;
  readonly at?: string;
  readonly viaGap?: boolean;
  readonly castle?: string;
  /** Raiders walk through a gap no swordsman holds. */
  readonly gapOpen?: boolean;
}

/** Opens a battle: the archers' volley first, then rounds. */
function openBattle(d: CastleDraft, spec: BattleSpec): void {
  const ours = soldiers(spec.units);
  const b: Battle = {
    kind: spec.kind,
    groups: [...spec.groups],
    ours,
    foe: spec.foe,
    oursStart: ours,
    foeStart: spec.foe,
    ourPower: spec.ourPower,
    foePower: spec.foePower,
    bonus: spec.bonus,
    rounds: [],
    round: 0,
    ...(spec.enemy !== undefined ? { enemy: spec.enemy } : {}),
    ...(spec.at !== undefined ? { at: spec.at } : {}),
    ...(spec.viaGap !== undefined ? { viaGap: spec.viaGap } : {}),
    ...(spec.castle !== undefined ? { castle: spec.castle } : {}),
  };
  let shots = 0;
  for (const [id, n] of Object.entries(spec.units)) shots += n * (d.c.unit(id)?.volley ?? 0);
  const hit = Math.min(b.foe, Math.round(shots));
  if (hit > 0) {
    b.foe -= hit;
    b.rounds.push({ multiplier: 1, lostOurs: 0, lostFoe: hit, volley: true });
  }
  d.s.battle = b;
  if (b.foe === 0) {
    endBattle(d, 'won');
  } else if (spec.gapOpen) {
    b.gapLost = true;
    endBattle(d, 'lost');
  }
}

/** One round; `multiplier` is how much harder our side hits (answers count a little). */
export function battleRound(d: CastleDraft, multiplier: number): void {
  const b = d.s.battle;
  if (!b || b.result) return;
  const a = b.ours;
  const f = b.foe;
  const ka = Math.max(1, Math.round(a * b.ourPower * multiplier * (0.22 + d.rng.next() * 0.2)));
  const kb = Math.max(1, Math.round(f * b.foePower * (0.22 + d.rng.next() * 0.2)));
  b.ours = Math.max(0, a - kb);
  b.foe = Math.max(0, f - ka);
  if (b.ours === 0 && b.foe === 0) {
    if (a * b.ourPower * multiplier >= f * b.foePower) b.ours = 1;
    else b.foe = 1;
  }
  b.rounds.push({ multiplier, lostOurs: a - b.ours, lostFoe: f - b.foe });
  b.round++;
  if (b.ours === 0) endBattle(d, 'lost');
  else if (b.foe === 0) endBattle(d, 'won');
}

/** Fights the rest without questions, summed into one line. */
export function fightOut(d: CastleDraft): void {
  const b = d.s.battle;
  if (!b || b.result) return;
  const n0 = b.rounds.length;
  for (let g = 0; g < 60 && !d.s.battle?.result; g++) battleRound(d, 1);
  const rest = b.rounds.slice(n0);
  b.rounds = b.rounds.slice(0, n0);
  const lostOurs = rest.reduce((sum, r) => sum + r.lostOurs, 0);
  const lostFoe = rest.reduce((sum, r) => sum + r.lostFoe, 0);
  if (lostOurs > 0 || lostFoe > 0) b.rounds.push({ multiplier: 1, lostOurs, lostFoe, rest: true });
}

/** Applies a finished battle to the world. */
function endBattle(d: CastleDraft, result: 'won' | 'lost'): void {
  const { s, c } = d;
  const b = s.battle;
  if (!b) return;
  b.result = result;
  const enemy = s.enemies.find((e) => e.id === b.enemy);
  const won = result === 'won';
  if (b.kind === 'siege') {
    const ex = s.rival.expedition;
    const castle = c.castle(b.castle ?? '');
    const st = s.rival.castles[b.castle ?? ''];
    if (ex) removeSoldiers(ex.units, soldiers(ex.units) - b.ours);
    if (won && castle && st && ex) {
      st.taken = true;
      st.garrison = 0;
      s.rewards++;
      for (const [g, n] of Object.entries(castle.spoils)) addGood(c, s, keepCityId(c, s), g, n);
      s.notes.taken = castle.id;
      ex.back = Math.max(1, c.pack.balance.homeTurns);
      d.events.push({ type: 'castleTaken', castle: castle.id });
    } else if (st && castle) {
      st.garrison = Math.max(1, b.foe);
      delete s.rival.expedition;
      d.events.push({ type: 'siegeFailed', castle: castle.id });
    }
  } else {
    hurtGroups(s, b.groups, b.ours);
    if (enemy) enemy.strength = b.foe;
    if (won) {
      s.enemies = s.enemies.filter((e) => e.id !== b.enemy);
      s.rewards++;
      s.notes.won++;
    } else if (b.kind === 'city' && enemy) {
      loot(d, enemy, b.at ?? enemy.target);
    }
  }
  d.events.push({ type: 'battleOver', kind: b.kind, won });
}

/** Cover land (forest, hills) makes whoever stands on it 25 % harder to beat. */
export function coverOf(c: CastleContent, s: CastleState, k: string): number {
  const t = s.tiles[k];
  return t && c.land(t.land)?.cover && hasOpenLand(c.tileTypes, t) ? 0.25 : 0;
}

/** Defenders' bonus in a city: +10 % behind the wall (not through a gap), plus its best tower. */
export function cityDefenceBonus(
  c: CastleContent,
  s: CastleState,
  at: string,
  a: Analysis,
  viaGap: boolean,
): number {
  const city = citiesAt(c, s, at, a)[0];
  const tower = city
    ? Math.max(
        0,
        ...cityBuildings(c, s, city.id, a)
          .filter((x) => running(s, city.id, x))
          .map(
            (x) =>
              (c.building(x.building.id)?.defence ?? 0) * (1 + 0.5 * (levelOf(x.building) - 1)),
          ),
      )
    : 0;
  return (viaGap ? 0 : 0.1) + tower;
}

/** The player's group attacks raiders on its tile (or where it just moved). */
export function attack(d: CastleDraft, group: Group, enemy: Enemy): void {
  const { c, s } = d;
  const cover = coverOf(c, s, enemy.at);
  openBattle(d, {
    kind: 'attack',
    units: group.units,
    groups: [group.id],
    foe: enemy.strength,
    ourPower: powerOf(c, group.units, 'attack'),
    foePower: 1 + cover,
    bonus: -cover,
    enemy: enemy.id,
    at: enemy.at,
  });
}

/** Starts the next waiting battle; city battles with nobody left to defend become loot. */
export function nextBattle(d: CastleDraft): void {
  const { c, s } = d;
  if (s.battle) return;
  while (s.pending.length > 0) {
    const p = s.pending.shift();
    if (!p) break;
    if (p.kind === 'siege') {
      const ex = s.rival.expedition;
      const castle = c.castle(ex?.castle ?? '');
      const st = s.rival.castles[ex?.castle ?? ''];
      if (!ex || !castle || !st || st.taken) continue;
      const wall = castle.wall * (st.scouted ? 0.5 : 1);
      openBattle(d, {
        kind: 'siege',
        units: ex.units,
        groups: [0],
        foe: st.garrison,
        ourPower: powerOf(c, ex.units, 'siege'),
        foePower: 1 + wall,
        bonus: -wall,
        castle: castle.id,
      });
      return;
    }
    const enemy = s.enemies.find((e) => e.id === p.enemy);
    if (!enemy) continue;
    const a = analysisOf(c, s);
    if (p.kind === 'field') {
      const gs = fieldGroupsAt(c, s, p.at ?? enemy.at);
      if (gs.length === 0) continue;
      const units = unitsOf(gs);
      const cover = coverOf(c, s, p.at ?? enemy.at);
      openBattle(d, {
        kind: 'field',
        units,
        groups: gs.map((g) => g.id),
        foe: enemy.strength,
        ourPower: powerOf(c, units, 'field') * (1 + cover),
        foePower: 1,
        bonus: cover,
        enemy: enemy.id,
        ...(p.at !== undefined ? { at: p.at } : {}),
      });
      return;
    }
    if (p.kind === 'city') {
      const at = p.at ?? enemy.target;
      const gs = cityGroups(c, s, at, a);
      if (gs.length === 0) {
        loot(d, enemy, at);
        continue;
      }
      const units = unitsOf(gs);
      const bonus = cityDefenceBonus(c, s, at, a, p.viaGap ?? false);
      const holds = Object.entries(units).some(([id, n]) => n > 0 && c.unit(id)?.holdsGaps);
      openBattle(d, {
        kind: 'city',
        units,
        groups: gs.map((g) => g.id),
        foe: enemy.strength,
        ourPower: powerOf(c, units, 'city') * (1 + bonus),
        foePower: 1,
        bonus,
        enemy: enemy.id,
        at,
        viaGap: p.viaGap ?? false,
        gapOpen: (p.viaGap ?? false) && !holds,
      });
      return;
    }
  }
}

/** Clears a finished battle and opens the next. */
export function closeBattle(d: CastleDraft): void {
  const b = d.s.battle;
  if (!b?.result) return;
  delete d.s.battle;
  nextBattle(d);
}

// ---------------------------------------------------------------- goods

/** The keep's city, else the oldest. */
export function keepCityId(c: CastleContent, s: CastleState): string | undefined {
  return keepCity(c, s)?.id ?? Object.values(s.cities).sort((x, y) => x.founded - y.founded)[0]?.id;
}

/** Adds goods: treasury goods to the treasury, others to a city (no storage limit here). */
export function addGood(
  c: CastleContent,
  s: CastleState,
  cityId: string | undefined,
  good: string,
  n: number,
): void {
  if (c.isTreasury(good)) {
    s.treasury[good] = (s.treasury[good] ?? 0) + n;
    return;
  }
  const city = cityId === undefined ? undefined : s.cities[cityId];
  if (city) city.goods[good] = (city.goods[good] ?? 0) + n;
}

// ---------------------------------------------------------------- raids

/** Raiders get into a city with nobody to stop them: they take a share of its goods and damage a building. */
export function loot(d: CastleDraft, enemy: Enemy, at: string): void {
  const { c, s } = d;
  const a = analysisOf(c, s);
  const city = citiesAt(c, s, at, a)[0];
  const stolen: Record<string, number> = {};
  let damaged: string | undefined;
  if (city) {
    for (const [g, n] of Object.entries(city.goods)) {
      const v = Math.floor(n * c.pack.balance.steal);
      if (v > 0) {
        city.goods[g] = n - v;
        stolen[g] = v;
      }
    }
    const standing = cityBuildings(c, s, city.id, a).filter(
      (x) => working(x.building) && !c.building(x.building.id)?.keep,
    );
    if (standing.length > 0) {
      const x = d.rng.pick(standing);
      x.building.damaged = true;
      damaged = x.building.id;
    }
  }
  s.enemies = s.enemies.filter((e) => e.id !== enemy.id);
  s.quietUntil = s.turn + c.pack.balance.quiet;
  s.notes.lost++;
  d.events.push({
    type: 'looted',
    city: city?.id ?? '',
    stolen,
    ...(damaged !== undefined ? { damaged } : {}),
  });
}

function enterCity(d: CastleDraft, enemy: Enemy, at: string, viaGap: boolean): void {
  const { c, s } = d;
  const defended = cityGroups(c, s, at, analysisOf(c, s)).length > 0;
  d.events.push({ type: 'raidBrokeIn', enemy: enemy.id, at, viaGap, defended });
  if (defended) s.pending.push({ kind: 'city', enemy: enemy.id, at, viaGap });
  else loot(d, enemy, at);
}

/** A raid walks, batters a wall or gets in. */
export function moveEnemy(d: CastleDraft, enemy: Enemy): void {
  const { c, s } = d;
  let mp = c.pack.balance.enemyMovement;
  for (let g = 0; mp > 0 && g < 10; g++) {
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
      continue;
    }
    if (plan.type === 'gap') {
      if (mp < 1) break;
      enterCity(d, enemy, plan.into ?? plan.at, true);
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
      enterCity(d, enemy, plan.at, false);
      return;
    }
  }
}

/** A new raid on a city, set out about `raidEta` turns away. */
export function spawnRaid(d: CastleDraft): void {
  const { c, s, rng } = d;
  const a = analysisOf(c, s);
  const cities = a.features.flatMap((f, i) => (f.kind === 'C' ? [i] : []));
  if (cities.length === 0) return;
  const keepF = featuresAt(c.tileTypes, s.tiles, KEEP_KEY, 'C', a)[0];
  const ci = keepF !== undefined && rng.next() < 0.6 ? keepF : rng.pick(cities);
  const target = rng.pick([...(a.features[ci]?.tiles ?? [])].sort());
  const [tx, ty] = coords(target);
  const bal = c.pack.balance;
  let best: { k: string; eta: number; score: number } | undefined;
  for (let i = 0; i < 50; i++) {
    const angle = rng.next() * Math.PI * 2;
    const dd = 6 + rng.int(0, 3);
    const k = key(tx + Math.round(Math.cos(angle) * dd), ty + Math.round(Math.sin(angle) * dd));
    if (s.tiles[k] || s.enemies.some((e) => e.at === k)) continue;
    const eta = etaOf(c, s, { at: k, target });
    if (eta === undefined) continue;
    const score = Math.abs(eta - bal.raidEta);
    if (!best || score < best.score) best = { k, eta, score };
  }
  if (!best) return;
  const n =
    bal.raidBase +
    Math.floor(Object.keys(s.tiles).length * bal.raidPerTile) +
    rng.int(0, bal.raidSpread);
  const [sx, sy] = coords(best.k);
  const dx = sx - tx;
  const dy = sy - ty;
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  const { text, letter } = raidTexts(c, d.ctx, n, dir, best.eta);
  const id = s.nextId++;
  s.enemies.push({ id, at: best.k, strength: n, initial: n, target, text, letter });
  s.notes.raid = dir;
  d.events.push({ type: 'raidSpawned', enemy: id, strength: n, eta: best.eta });
}

// ---------------------------------------------------------------- rival map

/** The expedition marches on, reaches the walls (a siege) or comes home. */
export function expeditionStep(d: CastleDraft): void {
  const { c, s } = d;
  const ex = s.rival.expedition;
  if (!ex) return;
  if (ex.back !== undefined) {
    ex.back--;
    if (ex.back <= 0) {
      const n = soldiers(ex.units);
      if (n > 0)
        s.groups.push({ id: s.nextId++, at: KEEP_KEY, units: { ...ex.units }, moved: false });
      delete s.rival.expedition;
      d.events.push({ type: 'armyHome', soldiers: n });
    }
    return;
  }
  if (ex.atWalls) return;
  const castle = c.castle(ex.castle);
  if (!castle) return;
  ex.step += c.pack.balance.march;
  if (ex.step >= castle.path.length) {
    ex.step = castle.path.length;
    ex.atWalls = true;
    s.pending.push({ kind: 'siege' });
    d.events.push({ type: 'armyArrived', castle: castle.id });
  }
}
