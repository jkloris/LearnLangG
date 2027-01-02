import { addGood, dirBetween, groupsAt, keepCityId, moveCost, soldiers } from './army.js';
import type { CastleContent } from './content.js';
import { fail, type CastleDraft, type SaidAs } from './draft.js';
import { analysisOf, featureOfCity } from './map.js';
import type { Cart, CastleState, Group } from './state.js';
import { coords, neighbour } from './tiles.js';
import { isStanding, placeAt, squares } from './world.js';

/**
 * Carts on the map: food for an army away from home, wood and stone for a
 * ruin, goods for a city no road leads to. They are quick on roads, slow in
 * the wilderness, and raiders who come close take them.
 */

/** Where a cart is going. */
export type CartGoal =
  { readonly group: number } | { readonly place: string } | { readonly city: string };

/** The cheapest way for soldiers or carts, without the first square; undefined if there is none near. */
export function wayTo(
  c: CastleContent,
  s: CastleState,
  from: string,
  to: string,
): string[] | undefined {
  const shut = new Set(s.world.places.filter(isStanding).map((p) => p.at));
  const [fx, fy] = coords(from);
  const [tx, ty] = coords(to);
  const inBounds = (k: string): boolean => {
    const [x, y] = coords(k);
    const m = 6;
    return (
      x >= Math.min(fx, tx) - m &&
      x <= Math.max(fx, tx) + m &&
      y >= Math.min(fy, ty) - m &&
      y <= Math.max(fy, ty) + m
    );
  };
  const dist = new Map([[from, 0]]);
  const prev = new Map<string, string>();
  const open = new Set([from]);
  while (open.size > 0) {
    let u = from;
    let du = Infinity;
    for (const k of open) {
      const dk = dist.get(k) ?? Infinity;
      if (dk < du) [u, du] = [k, dk];
    }
    open.delete(u);
    if (u === to) {
      const path: string[] = [];
      for (let k = to; k !== from; k = prev.get(k) ?? from) path.unshift(k);
      return path;
    }
    for (let d = 0; d < 4; d++) {
      const v = neighbour(u, d);
      if (shut.has(v) || !inBounds(v)) continue;
      const dv = du + moveCost(c, s, u, v, d);
      if (dv >= (dist.get(v) ?? Infinity)) continue;
      dist.set(v, dv);
      prev.set(v, u);
      open.add(v);
    }
  }
  return undefined;
}

/** The squares a cart passes this turn. */
function stepsOf(c: CastleContent, s: CastleState, from: string, path: readonly string[]) {
  let mp = c.pack.balance.cartMovement;
  let at = from;
  const out: string[] = [];
  for (const next of path) {
    mp -= moveCost(c, s, at, next, dirBetween(at, next));
    if (mp < 0) break;
    at = next;
    out.push(at);
  }
  return out;
}

const goalSquare = (s: CastleState, goal: CartGoal): string | undefined => {
  if ('group' in goal) return s.groups.find((g) => g.id === goal.group)?.at;
  if ('place' in goal)
    return s.world.places.find((p) => p.id === goal.place && p.kind === 'ruin')?.at;
  return undefined;
};

/** The tile of a city closest to a square. */
function cityTile(c: CastleContent, s: CastleState, city: string, to: string): string | undefined {
  const a = analysisOf(c, s);
  const f = featureOfCity(s, a, city);
  const tiles = f === undefined ? [] : [...(a.features[f]?.tiles ?? [])].sort();
  return tiles.sort((x, y) => squares(x, to) - squares(y, to))[0];
}

/** Where a cart from a city would start and end. */
function endsOf(
  c: CastleContent,
  s: CastleState,
  from: string,
  goal: CartGoal,
): { at: string; to: string } | undefined {
  if ('city' in goal) {
    const at = cityTile(c, s, from, cityTile(c, s, goal.city, '0,0') ?? '0,0');
    const to = at === undefined ? undefined : cityTile(c, s, goal.city, at);
    return at === undefined || to === undefined ? undefined : { at, to };
  }
  const to = goalSquare(s, goal);
  const at = to === undefined ? undefined : cityTile(c, s, from, to);
  return at === undefined || to === undefined ? undefined : { at, to };
}

/** End turns until a cart from this city arrives, or undefined if it can't get there. */
export function cartTurns(
  c: CastleContent,
  s: CastleState,
  from: string,
  goal: CartGoal,
): number | undefined {
  const ends = endsOf(c, s, from, goal);
  if (!ends) return undefined;
  let path = wayTo(c, s, ends.at, ends.to);
  let at = ends.at;
  let turns = 0;
  while (path && path.length > 0 && turns < 40) {
    const steps = stepsOf(c, s, at, path);
    if (steps.length === 0) return undefined;
    at = steps[steps.length - 1] ?? at;
    path = path.slice(steps.length);
    turns++;
  }
  return path ? Math.max(1, turns) : undefined;
}

/** Loads a cart in a city. The rules have checked the action and the sentence. */
export function sendCart(
  d: CastleDraft,
  from: string,
  good: string,
  amount: number,
  goal: CartGoal,
  said: SaidAs,
): void {
  const { c, s } = d;
  const store = s.cities[from]?.goods;
  const ends = endsOf(c, s, from, goal);
  if (!store || !ends || !wayTo(c, s, ends.at, ends.to)) fail('noWay');
  store[good] = (store[good] ?? 0) - amount;
  s.carts.push({
    id: s.nextId++,
    from,
    at: ends.at,
    to: ends.to,
    good,
    amount,
    ...('group' in goal ? { group: goal.group } : {}),
    ...('city' in goal ? { city: goal.city } : {}),
    ...(said === 'minor' ? { wait: true } : {}),
  });
  d.events.push({ type: 'cartSent', good, amount });
}

/** Raiders, or a castle or camp, right beside a cart nobody guards. */
function robbedAt(s: CastleState, k: string): boolean {
  if (s.groups.some((g) => squares(g.at, k) <= 1)) return false;
  return (
    s.enemies.some((e) => squares(e.at, k) <= 1) ||
    s.world.places.some((p) => isStanding(p) && squares(p.at, k) <= 1)
  );
}

/** Food for a group away from home, counted in turns it lasts. */
function feedGroup(d: CastleDraft, g: Group, amount: number): void {
  const bal = d.c.pack.balance;
  const perTurn = Math.ceil(soldiers(g.units) / bal.soldiersPerFood);
  const turns = Math.floor(amount / perTurn);
  const now = Math.min(bal.armyFood, (g.food ?? bal.armyFood) + Math.max(1, turns));
  if (now >= bal.armyFood) delete g.food;
  else g.food = now;
  delete g.hungry;
}

function arrive(d: CastleDraft, x: Cart): void {
  const { c, s } = d;
  const isFood = c.pack.food.includes(x.good);
  const ruin = placeAt(s, x.to);
  const group = x.group === undefined ? undefined : s.groups.find((g) => g.id === x.group);
  if (x.city !== undefined) {
    addGood(c, s, s.cities[x.city] ? x.city : keepCityId(c, s), x.good, x.amount);
  } else if (ruin?.kind === 'ruin' && (!group || !isFood)) {
    ruin.store = { ...ruin.store, [x.good]: (ruin.store?.[x.good] ?? 0) + x.amount };
  } else if (group && isFood) feedGroup(d, group, x.amount);
  d.events.push({ type: 'cartArrived', good: x.good, amount: x.amount });
}

/** Every cart drives on (at End turn). */
export function cartsStep(d: CastleDraft): void {
  const { c, s } = d;
  const left: Cart[] = [];
  for (const x of s.carts) {
    if (x.wait) {
      delete x.wait;
      left.push(x);
      continue;
    }
    if (x.group !== undefined) {
      const g = s.groups.find((y) => y.id === x.group);
      // Nobody left to feed: it turns round and its goods are home again.
      if (!g || s.tiles[g.at]) {
        addGood(c, s, s.cities[x.from] ? x.from : keepCityId(c, s), x.good, x.amount);
        d.events.push({ type: 'cartBack', good: x.good, amount: x.amount });
        continue;
      }
      x.to = g.at;
    }
    let robbed = robbedAt(s, x.at);
    for (const k of stepsOf(c, s, x.at, wayTo(c, s, x.at, x.to) ?? [])) {
      if (robbed) break;
      x.at = k;
      robbed = robbedAt(s, k);
    }
    if (robbed) d.events.push({ type: 'cartRobbed', good: x.good, amount: x.amount });
    else if (x.at === x.to) arrive(d, x);
    else left.push(x);
  }
  s.carts = left;
}

/** Whether our soldiers hold a ruin. */
export const isHeld = (s: CastleState, at: string): boolean =>
  placeAt(s, at)?.kind === 'ruin' && groupsAt(s, at).length > 0;
