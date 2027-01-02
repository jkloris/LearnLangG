import { addGood, groupsAt, hurtGroups, keepCityId, soldiers, unitsOf, vigour } from './army.js';
import type { CastleContent } from './content.js';
import { dropKey, fail, type CastleDraft, type CastleLevel, type SaidAs } from './draft.js';
import type { AttackTactic, CastleStance } from './schema.js';
import { CASTLE_STANCES } from './schema.js';
import type { Assault, CastleState, Group, Place } from './state.js';
import { isStanding, placeById, squares } from './world.js';

/**
 * The player besieges a castle or camp: the mirror of `siege.ts`. The army
 * stands on a square beside it and gets one tactic per turn, said in German at
 * the castle's own level. What the garrison is doing (its stance) is told in
 * German, and decides which tactic fits; a scouted weak spot helps one of
 * them. Without an understood order the army only holds its position.
 */

/** Walls must be broken this many times before there is a breach. */
const TOUGHNESS: Readonly<Record<CastleLevel, number>> = { A2: 2, B1: 3, B2: 4 };
export const toughness = (p: Pick<Place, 'kind' | 'level'>): number =>
  p.kind === 'camp' ? 0 : TOUGHNESS[p.level];

const GUARD_POWER: Readonly<Record<CastleLevel, number>> = { A2: 1, B1: 1.1, B2: 1.2 };

export const assaultOn = (s: CastleState, place: string): Assault | undefined =>
  s.assaults.find((x) => x.place === place);

const armyOf = (s: CastleState, x: Assault): Group[] => groupsAt(s, x.from);

const hasKit = (groups: readonly Group[], kit: 'ladders' | 'ram'): boolean =>
  groups.some((g) => g.kit?.includes(kit));

/** The tactics open in this phase to the army standing there. */
export function attacksFor(c: CastleContent, s: CastleState, x: Assault): AttackTactic[] {
  const groups = armyOf(s, x);
  const archers = Object.entries(unitsOf(groups)).some(
    ([id, n]) => n > 0 && !c.unit(id)?.holdsGaps,
  );
  const out: AttackTactic[] = [];
  if (x.phase === 'approach') out.push('advance');
  if (x.phase === 'wall') {
    if (hasKit(groups, 'ram')) out.push('ram');
    if (hasKit(groups, 'ladders')) out.push('climb');
    out.push('batter', 'starve');
  }
  if (x.phase === 'breach') out.push('storm');
  if (archers) out.push('cover');
  return out;
}

/** The army settles down before the walls. */
export function startAssault(d: CastleDraft, g: Group, p: Place): void {
  const { s } = d;
  if (!isStanding(p)) fail('illegal');
  if (assaultOn(s, p.id)) fail('busy');
  if (s.assaults.some((x) => x.from === g.at)) fail('busy');
  if (squares(g.at, p.at) !== 1) fail('unreachable');
  s.assaults.push({
    place: p.id,
    from: g.at,
    phase: 'approach',
    stance: d.rng.pick(CASTLE_STANCES),
    turns: 0,
    start: Math.max(1, p.garrison),
    log: [],
  });
  d.events.push({ type: 'assaultStarted', place: p.id });
}

export function orderAttack(
  d: CastleDraft,
  place: string,
  tactic: AttackTactic,
  said: SaidAs,
): void {
  const { c, s } = d;
  const x = assaultOn(s, place);
  if (!x) fail('unknown');
  if (x.order) fail('busy');
  if (!attacksFor(c, s, x).includes(tactic)) fail('illegal');
  x.order = said === 'major' ? { tactic: 'stand', said } : { tactic, said };
  if (said === 'major') d.events.push({ type: 'misunderstood', order: tactic });
  else d.events.push({ type: 'tacticOrdered', tactic });
}

/** One turn of every assault, and arrows for those who stand too close without one. */
export function assaultStep(d: CastleDraft): void {
  const { s } = d;
  for (const x of [...s.assaults]) {
    const p = placeById(s, x.place);
    if (p && isStanding(p) && armyOf(s, x).length > 0) fightTurn(d, x, p);
    else s.assaults = s.assaults.filter((y) => y !== x);
  }
  for (const p of s.world.places) {
    if (p.kind !== 'castle' || assaultOn(s, p.id)) continue;
    for (const g of s.groups.filter((y) => squares(y.at, p.at) === 1)) {
      const lost = Math.min(soldiers(g.units), Math.max(1, Math.round(p.garrison * 0.08)));
      hurtGroups(s, [g.id], soldiers(g.units) - lost);
      d.events.push({ type: 'shotAt', place: p.id, lost });
    }
  }
}

function fightTurn(d: CastleDraft, x: Assault, p: Place): void {
  const { c, s, rng } = d;
  const bal = c.pack.balance.siege;
  const groups = armyOf(s, x);
  const units = unitsOf(groups);
  let archers = 0;
  let fighters = 0;
  for (const [id, n] of Object.entries(units)) {
    const u = c.unit(id);
    if (u?.holdsGaps) fighters += n * u.power.siege;
    else archers += n * (u?.power.siege ?? 1);
  }
  // Hungry soldiers fight worse.
  const strength = vigour(c, groups);
  fighters *= strength;
  archers *= strength;
  const ours = soldiers(units);
  const guard = p.garrison * GUARD_POWER[p.level];
  const tactic = x.order?.tactic ?? 'stand';
  const well =
    x.order?.said === 'ok' ? 1 + bal.right : x.order?.said === 'minor' ? 1 + bal.slip : 1;
  // The weak spot helps only an army that read its scout's report.
  const weak = p.scouted && c.report(p.report)?.weak === tactic ? bal.weakSpot : 1;
  const { phase, stance } = x;
  const fits = (good: readonly CastleStance[]): number => (good.includes(stance) ? bal.tactic : 1);
  const luck = (): number => 0.85 + rng.next() * 0.3;
  let hitFoe = 0;
  let hitOurs = 0;
  let wall = 0;

  if (phase === 'approach') {
    hitOurs += guard * bal.arrows * (tactic === 'advance' ? 1 / (bal.tactic * well) : 1);
    if (tactic === 'cover') hitFoe += archers * bal.shootBreach * bal.tactic * well;
  } else if (phase === 'wall') {
    hitOurs +=
      guard *
      bal.arrows *
      fits(['arrows']) *
      (tactic === 'starve' || tactic === 'stand' ? 0.3 : 1) *
      (tactic === 'cover' ? 1 / (bal.tactic * well) : 1);
    switch (tactic) {
      case 'cover':
        hitFoe += archers * bal.shootWall * fits(['arrows']) * well;
        break;
      case 'climb':
        hitFoe += (fighters + archers * 0.5) * bal.climb * fits(['mending', 'tired']) * weak * well;
        hitOurs += guard * bal.foeClimb * (stance === 'mending' || stance === 'tired' ? 1 : 1.8);
        break;
      case 'ram':
        wall = (x.turns === 0 ? 1 : 2) + (weak > 1 ? 1 : 0);
        break;
      case 'batter':
        wall = weak > 1 || stance === 'tired' ? 2 : 1;
        hitOurs += guard * bal.foeWall;
        break;
      case 'starve':
        hitFoe += p.garrison * bal.starve * fits(['hungry']) * weak * well;
        break;
    }
    if (stance === 'mending') wall -= 1;
  } else {
    hitOurs += guard * bal.foeBreach * (tactic === 'storm' ? 1 : tactic === 'cover' ? 0.8 : 0.5);
    hitFoe +=
      tactic === 'storm'
        ? (fighters + archers * 0.3) * bal.fightBreach * bal.tactic * well
        : tactic === 'cover'
          ? archers * bal.shootWall * bal.tactic * well + fighters * 0.06
          : ours * 0.05;
  }

  // Hunger always takes someone, however small the garrison.
  const least = phase === 'wall' && tactic === 'starve' ? 1 : 0;
  const lostFoe = Math.min(p.garrison, Math.max(least, Math.round(hitFoe * luck())));
  const lostOurs = Math.min(ours, Math.round(hitOurs * luck()));
  p.garrison -= lostFoe;
  p.wall = Math.max(0, Math.min(toughness(p), p.wall + wall));
  hurtGroups(
    s,
    groups.map((g) => g.id),
    ours - lostOurs,
  );
  x.log.unshift({ phase, stance, tactic, lostOurs, lostFoe });
  x.log = x.log.slice(0, 12);
  delete x.order;
  x.turns++;
  d.events.push({ type: 'assaultTurn', place: p.id, tactic, lostOurs, lostFoe });

  if (lostOurs >= ours) {
    s.assaults = s.assaults.filter((y) => y !== x);
    d.events.push({ type: 'assaultLost', place: p.id });
    return;
  }
  if (p.garrison <= Math.floor(x.start * bal.surrender)) {
    takePlace(d, p);
    return;
  }
  const open = p.wall >= toughness(p);
  // Holding their position, they don't come any closer.
  const next =
    phase === 'approach' && tactic !== 'stand'
      ? open
        ? 'breach'
        : 'wall'
      : phase === 'wall' && open
        ? 'breach'
        : phase;
  if (next !== phase) {
    x.phase = next;
    x.turns = 0;
  }
  x.stance = rng.pick(
    tactic === 'starve' ? ([...CASTLE_STANCES, 'hungry', 'hungry'] as const) : CASTLE_STANCES,
  );
}

/** The castle falls: spoils, a reward, and a ruin where it stood. A camp is gone for good. */
function takePlace(d: CastleDraft, p: Place): void {
  const { c, s } = d;
  const w = c.pack.world;
  s.assaults = s.assaults.filter((x) => x.place !== p.id);
  const spoils = p.kind === 'camp' ? w.campSpoils : w.spoils[p.level];
  for (const [g, n] of Object.entries(spoils)) addGood(c, s, keepCityId(c, s), g, n);
  d.events.push({ type: 'placeTaken', place: p.id, name: p.name, kind: p.kind, spoils });
  if (p.kind === 'camp') {
    s.notes.won++;
    s.world.places = s.world.places.filter((x) => x !== p);
    return;
  }
  s.rewards++;
  s.notes.taken = p.name;
  p.kind = 'ruin';
  p.garrison = 0;
  p.wall = 0;
  dropKey(p, 'scouted');
}
