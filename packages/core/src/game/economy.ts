import type { LoadedTheme } from '../theme/loaded-theme.js';
import { balanceOf, type Balance } from './balance.js';
import { habitatScore } from './habitat.js';
import { costAt, sizeOf } from './layout.js';
import { round2, type Sim } from './sim.js';
import type { GameState, LanguageOutcome, PriceLevel, StructureInstance } from './state.js';

/**
 * Money beyond tickets: shop prices, building levels, donations and sponsors.
 * Structure stats read here: `incomePerVisitor` (shops, scaled by price and
 * level), `donation` (money per visitor, the more so the happier they are).
 */

/** How much better a structure works at its level (1 at level 1). */
export function levelFactor(s: StructureInstance, bal: Balance): number {
  return 1 + bal.levelBonus * ((s.level ?? 1) - 1);
}

/** Shops: what a price level does to income and to visitors' mood. */
export const PRICE_EFFECT: Readonly<Record<PriceLevel, { income: number; satisfaction: number }>> =
  {
    low: { income: 0.7, satisfaction: 1 },
    normal: { income: 1, satisfaction: 0 },
    high: { income: 1.35, satisfaction: -1.5 },
  };

/** Cost of the next level, or undefined at the top level. */
export function upgradeCost(
  theme: LoadedTheme,
  s: StructureInstance,
): Record<string, number> | undefined {
  const def = theme.structure(s.defId);
  const bal = balanceOf(theme.pack);
  const level = s.level ?? 1;
  if (!def || level >= bal.maxLevel || def.category === 'path') return undefined;
  return Object.fromEntries(
    Object.entries(costAt(def, sizeOf(theme, s))).map(([id, n]) => [
      id,
      Math.round(n * bal.upgradeCost * level),
    ]),
  );
}

export function upgrade(
  sim: Sim,
  uid: string,
  language: LanguageOutcome | undefined,
): 'unknown' | 'cannotAfford' | 'misunderstood' | 'maxLevel' | null {
  const s = sim.state.structures.find((x) => x.uid === uid);
  if (!s || !sim.structureDef(s)) return 'unknown';
  const cost = upgradeCost(sim.theme, s);
  if (!cost) return 'maxLevel';
  if (language?.severity === 'major') return 'misunderstood';
  if (!sim.canAfford(cost)) return 'cannotAfford';
  sim.pay(cost);
  s.level = (s.level ?? 1) + 1;
  s.condition = 100;
  sim.count('upgrades');
  sim.events.push({ type: 'upgraded', uid, defId: s.defId, level: s.level });
  return null;
}

export function setPrice(sim: Sim, uid: string, price: PriceLevel): 'unknown' | null {
  const s = sim.state.structures.find((x) => x.uid === uid);
  if (!s || (sim.structureDef(s)?.stats.incomePerVisitor ?? 0) <= 0) return 'unknown';
  if (price === 'normal') delete s.price;
  else s.price = price;
  return null;
}

/** Species whose residents are well kept enough for sponsors (good home, happy). */
export function sponsorable(state: GameState, theme: LoadedTheme): Map<string, number> {
  const bal = balanceOf(theme.pack);
  const appeal = new Map<string, number>();
  for (const home of state.structures) {
    const family = state.agents.filter((a) => a.homeUid === home.uid);
    const first = family[0];
    const def = first ? theme.agent(first.defId) : undefined;
    const score = habitatScore(state, theme, home)?.score;
    if (!first || !def || score === undefined || score < bal.sponsorHabitat) continue;
    const happy = family.reduce((sum, a) => sum + (a.stats.happiness ?? 0), 0) / family.length;
    if (happy < bal.sponsorHappiness) continue;
    appeal.set(def.id, (appeal.get(def.id) ?? 0) + (def.stats.appeal ?? 0) * family.length);
  }
  return appeal;
}

/** Evening: sponsors pay for the species they support; new ones are announced, lapsed ones leave. */
export function sponsorIncome(sim: Sim): number {
  const { state, theme, bal } = sim;
  const now = sponsorable(state, theme);
  for (const id of state.sponsored) {
    if (!now.has(id)) sim.events.push({ type: 'sponsorLost', defId: id });
  }
  for (const id of now.keys()) {
    if (!state.sponsored.includes(id)) {
      sim.events.push({ type: 'sponsorGained', defId: id });
      sim.count('sponsors');
    }
  }
  state.sponsored = [...now.keys()].sort();
  let total = 0;
  for (const appeal of now.values()) total += appeal * bal.sponsorPerAppeal;
  return round2(total);
}
