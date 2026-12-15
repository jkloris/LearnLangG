import type { Rng } from '../shared/rng.js';
import { judgeWish } from './judge.js';
import { instantiateTemplate, type Build, type LoadedActivity, type Order } from './order.js';
import type { OrderTemplate } from './schema.js';

/**
 * A build per role that satisfies the order, or undefined if there is none
 * that this simple search finds. Prefers parts nobody complains about. Used
 * to make sure a generated order can be served, and by tests.
 */
export function solveOrder(
  activity: LoadedActivity,
  order: Order,
): Record<string, Build> | undefined {
  const { pack } = activity;
  const usable = (slot: string): string[] =>
    pack.parts.filter((p) => p.slot === slot && !order.soldOut.includes(p.id)).map((p) => p.id);
  const out: Record<string, Build> = {};
  for (const { role } of order.roles) {
    const wish = order.wants[role];
    if (!wish) return undefined;
    const bad = new Set(wish.complaints.flatMap((c) => c.parts));
    const choose = (
      allowed: readonly string[],
      used: ReadonlySet<string> = new Set(),
    ): string | undefined =>
      allowed.find((id) => !bad.has(id) && !used.has(id)) ?? allowed.find((id) => !used.has(id));
    const build: Record<string, string[]> = {};
    for (const slot of pack.slots) {
      if (slot.kind === 'one') {
        const id = choose(wish.one[slot.id] ?? usable(slot.id));
        if (id === undefined) return undefined;
        build[slot.id] = [id];
      } else if (slot.kind === 'many') {
        const entries = wish.many[slot.id];
        const ids = entries
          ? entries.map((e) => choose(e))
          : Array.from({ length: slot.min }, () => choose(usable(slot.id)));
        const known = ids.filter((id) => id !== undefined);
        if (known.length !== ids.length) return undefined;
        build[slot.id] = known;
      } else {
        const used = new Set<string>();
        for (const entry of wish.set[slot.id] ?? []) {
          const id = choose(entry, used);
          if (id === undefined) return undefined;
          used.add(id);
        }
        build[slot.id] = [...used];
      }
    }
    if (judgeWish(activity, wish, build)) return undefined;
    out[role] = build;
  }
  return out;
}

/**
 * An order from a template that can be served with the available parts, or
 * undefined if a few tries find none (too few parts unlocked yet).
 */
export function generateOrder(
  activity: LoadedActivity,
  template: OrderTemplate,
  available: ReadonlySet<string>,
  rng: Rng,
  tries = 24,
): Order | undefined {
  for (let i = 0; i < tries; i++) {
    const order = instantiateTemplate(activity, template, available, rng);
    if (order && solveOrder(activity, order)) return order;
  }
  return undefined;
}
