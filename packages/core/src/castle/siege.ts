import { cityGroups, hurtGroups, loot, soldiers, towerBonus, unitsOf } from './army.js';
import type { CastleContent } from './content.js';
import { fail, type CastleDraft, type SaidAs } from './draft.js';
import { analysisOf, citiesAt, isWalled, wallState } from './map.js';
import type { DefenceTactic, SiegePlan } from './schema.js';
import type { CastleState, Enemy, Siege } from './state.js';

/**
 * Sieges: a raid that reaches a defended city fights over several turns, in
 * three phases. On the approach archers shoot at full strength; at the wall
 * the raiders follow a plan (axes, ladders, a ram, a camp) and each plan has
 * an answer that works best; at a breach swordsmen must hold the gap. The
 * player gives one tactic per turn, as a German order.
 */

export type { DefenceTactic, SiegePlan } from './schema.js';

/** The defenders by what they can do: shoot from the wall, or fight hand to hand. */
export interface Garrison {
  readonly shooters: number;
  readonly fighters: number;
  readonly total: number;
}

/** Soldiers counted by what they can do, each weighed by its strength in a city. */
export function garrisonOf(c: CastleContent, units: Readonly<Record<string, number>>): Garrison {
  let shooters = 0;
  let fighters = 0;
  for (const [id, n] of Object.entries(units)) {
    const u = c.unit(id);
    if (!u) continue;
    if (u.holdsGaps) fighters += n * u.power.city;
    else shooters += n * u.power.city;
  }
  return { shooters, fighters, total: soldiers(units) };
}

export const siegeOf = (s: CastleState, enemy: number): Siege | undefined =>
  s.sieges.find((x) => x.enemy === enemy);

/** The city tile the siege is about (behind the gap, or the wall tile itself). */
const cityTile = (x: Siege): string => x.into ?? x.at;

/** Who defends a besieged city now. */
export function defenders(c: CastleContent, s: CastleState, x: Siege): Garrison {
  return garrisonOf(c, unitsOf(cityGroups(c, s, cityTile(x), analysisOf(c, s))));
}

/** The tactics that make sense in this phase with these soldiers. */
export function tacticsFor(c: CastleContent, s: CastleState, x: Siege): DefenceTactic[] {
  const g = defenders(c, s, x);
  const out: DefenceTactic[] = [];
  if (g.shooters > 0) out.push('shoot');
  if (x.phase === 'wall') {
    out.push('push');
    if (canMend(c, s, x)) out.push('mend');
  }
  if (x.phase === 'breach' && g.fighters > 0) out.push('hold');
  if (g.fighters > 0) out.push('sally');
  return out;
}

function canMend(c: CastleContent, s: CastleState, x: Siege): boolean {
  const city = citiesAt(c, s, cityTile(x), analysisOf(c, s))[0];
  return Object.entries(c.pack.balance.wallRepair).every(
    ([good, n]) => ((c.isTreasury(good) ? s.treasury[good] : city?.goods[good]) ?? 0) >= n,
  );
}

/** A raid reaches a defended city. */
export function startSiege(d: CastleDraft, enemy: Enemy, at: string, into?: string): void {
  const { s, c } = d;
  s.sieges.push({
    enemy: enemy.id,
    at,
    ...(into !== undefined ? { into } : {}),
    phase: 'approach',
    plan: choosePlan(d, enemy, into ?? at),
    turns: 0,
    start: Math.max(1, enemy.strength),
    log: [],
  });
  const city = citiesAt(c, s, into ?? at, analysisOf(c, s))[0]?.id ?? '';
  d.events.push({ type: 'siegeStarted', enemy: enemy.id, city });
}

/** The raiders' way at the wall: a ram takes many hands, a camp suits the weaker side. */
function choosePlan(d: CastleDraft, enemy: Enemy, tile: string): SiegePlan {
  const { c, s, rng } = d;
  const ours = soldiers(unitsOf(cityGroups(c, s, tile, analysisOf(c, s))));
  const plans: SiegePlan[] = ['axes', 'ladders'];
  if (enemy.strength >= c.pack.balance.siege.ramFrom) plans.push('ram', 'ram');
  if (enemy.strength <= ours) plans.push('camp');
  return rng.pick(plans);
}

/** Gives this turn's order. A wrong sentence: the soldiers hold their position. */
export function orderTactic(
  d: CastleDraft,
  enemyId: number,
  tactic: DefenceTactic,
  said: SaidAs,
): void {
  const { c, s } = d;
  const x = siegeOf(s, enemyId);
  if (!x) fail('unknown');
  if (x.order) fail('busy');
  if (!tacticsFor(c, s, x).includes(tactic)) fail('illegal');
  x.order = said === 'major' ? { tactic: 'stand', said } : { tactic, said };
  if (said === 'major') d.events.push({ type: 'misunderstood', order: tactic });
  else d.events.push({ type: 'tacticOrdered', tactic });
}

/** A siege is still on: the raid stands where it began, and the city is there and defended. */
function stillOn(d: CastleDraft, x: Siege, enemy: Enemy): boolean {
  const { c, s } = d;
  if (enemy.at !== x.at) return false;
  if (x.into !== undefined && s.tiles[x.at]) return false; // the gap was closed
  return (
    isWalled(c, s.tiles[cityTile(x)]) && cityGroups(c, s, cityTile(x), analysisOf(c, s)).length > 0
  );
}

/** One turn of every siege (at End turn, before the other raids move). */
export function siegeStep(d: CastleDraft): void {
  const { s } = d;
  for (const x of [...s.sieges]) {
    const enemy = s.enemies.find((e) => e.id === x.enemy);
    if (enemy && stillOn(d, x, enemy)) fightTurn(d, x, enemy);
    else s.sieges = s.sieges.filter((y) => y !== x);
  }
}

function fightTurn(d: CastleDraft, x: Siege, enemy: Enemy): void {
  const { c, s, rng } = d;
  const bal = c.pack.balance.siege;
  const a = analysisOf(c, s);
  const tile = cityTile(x);
  const groups = cityGroups(c, s, tile, a);
  const g = garrisonOf(c, unitsOf(groups));
  const city = citiesAt(c, s, tile, a)[0];
  const tactic = x.order?.tactic ?? 'stand';
  const well =
    x.order?.said === 'ok' ? 1 + bal.right : x.order?.said === 'minor' ? 1 + bal.slip : 1;
  const tower = 1 + towerBonus(c, s, tile, a);
  const luck = (): number => 0.85 + rng.next() * 0.3;
  const phase = x.phase;
  const plan = x.plan;
  const foe = enemy.strength;
  const wallBefore = wallState(c, s, x.at, a);
  let hitFoe = 0;
  let hitOurs = 0;
  let wall = 0;

  const shoot = (rate: number): number =>
    g.shooters * rate * tower * (tactic === 'shoot' ? bal.tactic * well : 1);

  if (phase === 'approach') {
    hitFoe += shoot(bal.shootApproach);
    hitOurs += foe * bal.foeApproach;
    if (tactic === 'sally') {
      hitFoe += g.fighters * bal.sally * well;
      hitOurs += foe * bal.sallyCost;
    }
  } else if (phase === 'wall') {
    hitFoe += shoot(bal.shootWall);
    const spread = plan === 'ram' || plan === 'camp';
    if (tactic === 'sally') {
      hitFoe += g.fighters * bal.sally * (spread ? bal.tactic : 1) * well;
      hitOurs +=
        foe * bal.sallyCost * (spread ? 1 / bal.tactic : plan === 'ladders' ? bal.tactic : 1);
    }
    switch (plan) {
      case 'axes':
        // Who mends the wall also throws stones at the men below it.
        wall = 1;
        hitFoe += g.fighters * bal.fightWall * (tactic === 'mend' ? bal.tactic * well : 1);
        hitOurs += foe * bal.foeWall * (tactic === 'mend' ? 1 / bal.tactic : 1);
        break;
      case 'ram':
        // The first turn builds it; a sally burns it and they start again.
        wall = tactic === 'sally' || x.turns === 0 ? 0 : 2;
        hitOurs += foe * bal.foeWall;
        break;
      case 'ladders':
        hitFoe += foe * bal.climbCost + g.fighters * bal.fightWall;
        hitOurs += foe * bal.foeClimb * (tactic === 'push' ? 1 / (bal.tactic * well) : 1);
        if (tactic === 'push') hitFoe += foe * bal.pushed * well;
        break;
      case 'camp': {
        const need = Math.ceil(foe / 3);
        let missing = need;
        for (const good of city ? c.pack.food : []) {
          const have = city?.goods[good] ?? 0;
          const take = Math.min(have, missing);
          if (city && take > 0) city.goods[good] = have - take;
          missing -= take;
        }
        if (missing > 0) hitOurs += g.total * bal.hunger * (missing / need);
        break;
      }
    }
  } else {
    hitFoe += shoot(bal.shootBreach);
    hitFoe +=
      g.fighters *
      bal.fightBreach *
      (tactic === 'hold' || tactic === 'sally' ? bal.tactic * well : 1);
    hitOurs += foe * bal.foeBreach * (tactic === 'hold' ? 1 / well : tactic === 'sally' ? 1.4 : 1);
  }

  const lostFoe = Math.min(foe, Math.round(hitFoe * luck()));
  const lostOurs = Math.min(g.total, Math.round(hitOurs * luck()));
  enemy.strength = foe - lostFoe;
  hurtGroups(
    s,
    groups.map((y) => y.id),
    g.total - lostOurs,
  );

  const t = s.tiles[x.at];
  if (phase === 'wall' && tactic === 'mend' && t && city && canMend(c, s, x)) {
    for (const [good, n] of Object.entries(c.pack.balance.wallRepair)) {
      if (c.isTreasury(good)) s.treasury[good] = (s.treasury[good] ?? 0) - n;
      else city.goods[good] = (city.goods[good] ?? 0) - n;
    }
    wall -= well > 1 + bal.slip ? 2 : 1;
  }
  if (t && x.into === undefined && wall !== 0) t.wall = Math.max(0, Math.min(3, t.wall + wall));
  const wallNow = wallState(c, s, x.at, a);

  x.log.unshift({ phase, plan, tactic, lostOurs, lostFoe });
  x.log = x.log.slice(0, 12);
  delete x.order;
  x.turns = plan === 'ram' && tactic === 'sally' ? 0 : x.turns + 1;
  d.events.push({ type: 'siegeTurn', enemy: enemy.id, phase, plan, tactic, lostOurs, lostFoe });
  if (wallNow > wallBefore) d.events.push({ type: 'wallBattered', at: x.at, state: wallNow });

  if (enemy.strength <= x.start * bal.flee || (plan === 'camp' && x.turns > bal.campTurns)) {
    endSiege(d, x, enemy, true);
    return;
  }
  const left = garrisonOf(c, unitsOf(cityGroups(c, s, tile, a)));
  const open = phase === 'breach' || (phase === 'wall' && wallNow >= 2 && x.into === undefined);
  // Archers alone can't hold a gap: once it is open, the raiders walk past them.
  if (left.total === 0 || (phase === 'breach' && left.fighters === 0)) {
    endSiege(d, x, enemy, false);
    return;
  }
  const next =
    phase === 'approach' ? (x.into !== undefined || wallNow >= 2 ? 'breach' : 'wall') : phase;
  const now = open ? 'breach' : next;
  if (now !== phase) {
    x.phase = now;
    x.turns = 0;
    d.events.push({ type: 'siegePhase', enemy: enemy.id, phase: now });
  }
}

function endSiege(d: CastleDraft, x: Siege, enemy: Enemy, won: boolean): void {
  const { s } = d;
  s.sieges = s.sieges.filter((y) => y !== x);
  d.events.push({ type: 'battleOver', kind: 'city', won });
  if (!won) {
    loot(d, enemy, cityTile(x));
    return;
  }
  s.enemies = s.enemies.filter((e) => e.id !== enemy.id);
  s.rewards++;
  s.notes.won++;
}
