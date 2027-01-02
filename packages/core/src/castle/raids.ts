import { cityGroups, dirBetween, etaOf, fieldGroupsAt, loot, moveCost, raidPlan } from './army.js';
import type { CastleDraft } from './draft.js';
import { analysisOf, wallState } from './map.js';
import { siegeOf, startSiege } from './siege.js';
import type { Enemy } from './state.js';
import { raidTexts } from './texts.js';
import { coords, featuresAt, key, KEEP_KEY } from './tiles.js';
import { placeAt } from './world.js';

/** Raids: where they set out, how they walk, and what they do on arrival. */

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
      continue;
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
    if (s.tiles[k] || placeAt(s, k) || s.enemies.some((e) => e.at === k)) continue;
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
