import { breed, updateOffers } from '../breeding/rules.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { AgentDef } from '../theme/theme-pack.js';
import { balanceOf } from './balance.js';
import { residents } from './events.js';
import { capacityOf } from './layout.js';
import { clamp, INITIAL_AGENT_STATS, type Sim } from './sim.js';
import type { AgentInstance, GameState } from './state.js';

/**
 * Residents grow up, have young, grow old and die, read from their
 * definition's stats (all in days, all optional):
 * - `adultAge`: from then on an animal can have young (default 0)
 * - `lifespan`: after it, each day may be the last (absent: no old age)
 * - `breedChance`: daily chance of young for a home with two grown-ups in good shape
 */

export type LifeStage = 'young' | 'adult' | 'old';

const stat = (def: AgentDef | undefined, key: string): number | undefined => def?.stats[key];

/** Age in days; older saves without one count as just grown up. */
export function ageOf(theme: LoadedTheme, a: AgentInstance): number {
  return a.age ?? stat(theme.agent(a.defId), 'adultAge') ?? 0;
}

export function lifeStage(theme: LoadedTheme, a: AgentInstance): LifeStage {
  const def = theme.agent(a.defId);
  const age = ageOf(theme, a);
  if (age < (stat(def, 'adultAge') ?? 0)) return 'young';
  const lifespan = stat(def, 'lifespan');
  return lifespan !== undefined && age >= lifespan * 0.8 ? 'old' : 'adult';
}

/** What another zoo pays for a resident: a share of its price by life stage, times its health. */
export function saleValue(
  state: GameState,
  theme: LoadedTheme,
  a: AgentInstance,
): Record<string, number> {
  const def = theme.agent(a.defId);
  if (!def || def.housedIn.length === 0) return {};
  const bal = balanceOf(theme.pack);
  const stage = lifeStage(theme, a);
  const share = stage === 'young' ? bal.saleYoung : stage === 'old' ? bal.saleOld : bal.saleAdult;
  const health = (a.stats.health ?? 100) / 100;
  return Object.fromEntries(
    Object.entries(def.cost).map(([id, n]) => [id, Math.round(n * share * health)]),
  );
}

export function sell(sim: Sim, uid: string): 'unknown' | null {
  const a = sim.state.agents.find((x) => x.uid === uid);
  const def = a ? sim.agentDef(a) : undefined;
  if (!a || !def || def.housedIn.length === 0) return 'unknown';
  const price = saleValue(sim.state, sim.theme, a);
  for (const [id, n] of Object.entries(price)) sim.add(id, n);
  sim.state.agents = sim.state.agents.filter((x) => x !== a);
  sim.count('sold');
  sim.events.push({ type: 'agentSold', uid, defId: a.defId, price, homeUid: a.homeUid });
  return null;
}

/** Evening: everyone a day older; deaths from illness or old age; maybe young. */
export function lifeCycle(sim: Sim): void {
  const { state, theme, bal } = sim;
  const living = residents(state, theme);
  for (const a of living) {
    const def = sim.agentDef(a);
    a.age = ageOf(theme, a) + 1;
    const lifespan = stat(def, 'lifespan');
    const cause =
      (a.stats.health ?? 100) <= 0
        ? (a.stats.hunger ?? 0) >= 80
          ? 'hunger'
          : 'illness'
        : lifespan !== undefined && a.age > lifespan && sim.rng.next() < bal.oldAgeDeathChance
          ? 'age'
          : undefined;
    if (cause === undefined) continue;
    state.agents = state.agents.filter((x) => x !== a);
    sim.addRole('satisfaction', -bal.deathPenalty);
    sim.count('deaths');
    sim.events.push({ type: 'agentDied', uid: a.uid, defId: a.defId, cause, homeUid: a.homeUid });
  }

  // Young: per home, one at most per day.
  for (const home of state.structures) {
    const family = sim.occupants(home.uid);
    const first = family[0];
    const def = first ? sim.agentDef(first) : undefined;
    const pack = first ? sim.ctx.breeding?.find((p) => p.species === first.defId) : undefined;
    if (pack) {
      breed(sim, home, pack);
      continue;
    }
    const chance = stat(def, 'breedChance') ?? 0;
    if (!first || !def || chance <= 0) continue;
    if (family.length >= capacityOf(theme, home)) continue;
    const parents = family.filter((a) => lifeStage(theme, a) !== 'young');
    if (parents.length < 2) continue;
    const mean = (key: string): number =>
      parents.reduce((sum, a) => sum + (a.stats[key] ?? 0), 0) / parents.length;
    if (mean('happiness') < bal.breedMinHappiness || mean('health') < bal.breedMinHealth) continue;
    if (sim.rng.next() >= chance) continue;
    const uid = sim.uid('a');
    state.agents.push({
      uid,
      defId: first.defId,
      homeUid: home.uid,
      stats: { ...INITIAL_AGENT_STATS, happiness: clamp(mean('happiness')) },
      age: 0,
    });
    sim.count('births');
    sim.events.push({ type: 'agentBorn', uid, defId: first.defId, homeUid: home.uid });
  }
  updateOffers(sim);
}
