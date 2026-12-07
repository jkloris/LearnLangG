import type { LoadedTheme } from '../theme/loaded-theme.js';
import { conditionStatus } from '../theme/unlocks.js';
import { balanceOf } from './balance.js';
import { residents } from './events.js';
import { habitatScore, zooRating } from './habitat.js';
import { lifeStage } from './lifecycle.js';
import type { Sim } from './sim.js';
import type { GameState } from './state.js';

/**
 * Long-term progress: metrics about the zoo, achievements reached by them,
 * research bought with knowledge, and skins.
 */

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * A number about the zoo, by name (for achievements):
 * `species`, `residents`, `young`, `stars`, `structures`, `structures.<category>`,
 * `paths`, `habitat` (best habitat score, 0–100), `sponsored`, `researched`,
 * `achievements`, `day`, `resource.<id>`, `counter.<name>` (running totals:
 * births, deaths, sold, visitors, earned, upgrades, sponsors, goals, orders,
 * questions, academy, research). Unknown names are 0.
 */
export function metricValue(state: GameState, theme: LoadedTheme, key: string): number {
  const [head = '', rest] = key.split('.');
  const living = residents(state, theme);
  const category = (id: string): string | undefined => theme.structure(id)?.category;
  switch (head) {
    case 'species':
      return new Set(living.map((a) => a.defId)).size;
    case 'residents':
      return living.length;
    case 'young':
      return living.filter((a) => lifeStage(theme, a) === 'young').length;
    case 'stars':
      return state.bestStars;
    case 'structures':
      return state.structures.filter((s) =>
        rest === undefined ? category(s.defId) !== 'path' : category(s.defId) === rest,
      ).length;
    case 'paths':
      return state.structures.filter((s) => category(s.defId) === 'path').length;
    case 'habitat':
      return Math.round(
        100 *
          Math.max(0, ...state.structures.map((s) => habitatScore(state, theme, s)?.score ?? 0)),
      );
    case 'sponsored':
      return state.sponsored.length;
    case 'researched':
      return state.researched.length;
    case 'achievements':
      return state.achievements.length;
    case 'day':
      return Math.floor(state.tick / balanceOf(theme.pack).dayTicks);
    case 'resource':
      return state.resources[rest ?? ''] ?? 0;
    case 'counter':
      return state.counters[rest ?? ''] ?? 0;
    default:
      return 0;
  }
}

/** The zoo at a glance (0–100 scales where it says so), for the statistics view. */
export interface ZooMetrics {
  /** Mean happiness of the residents (0–100). */
  readonly welfare: number;
  /** Mean health (0–100). */
  readonly health: number;
  /** Mean condition of the homes (0–100). */
  readonly cleanliness: number;
  /** Mean habitat score of homes with residents (0–100). */
  readonly habitats: number;
  readonly species: number;
  readonly residents: number;
  readonly young: number;
  readonly sponsored: number;
  readonly ratingPoints: number;
  readonly totals: Readonly<Record<string, number>>;
}

export function zooMetrics(state: GameState, theme: LoadedTheme): ZooMetrics {
  const living = residents(state, theme);
  const homes = state.structures.filter((s) => living.some((a) => a.homeUid === s.uid));
  return {
    welfare: Math.round(mean(living.map((a) => a.stats.happiness ?? 0))),
    health: Math.round(mean(living.map((a) => a.stats.health ?? 0))),
    cleanliness: Math.round(mean(homes.map((s) => s.condition))),
    habitats: Math.round(
      100 * mean(homes.flatMap((s) => habitatScore(state, theme, s)?.score ?? [])),
    ),
    species: new Set(living.map((a) => a.defId)).size,
    residents: living.length,
    young: living.filter((a) => lifeStage(theme, a) === 'young').length,
    sponsored: state.sponsored.length,
    ratingPoints: zooRating(state, theme).points,
    totals: state.counters,
  };
}

/** Pays out achievements whose metric reached its target (each once). */
export function checkAchievements(sim: Sim): void {
  const { state, theme } = sim;
  for (const a of theme.pack.achievements) {
    if (state.achievements.includes(a.id)) continue;
    if (metricValue(state, theme, a.metric) < a.min) continue;
    state.achievements.push(a.id);
    for (const [id, n] of Object.entries(a.reward)) sim.add(id, n);
    sim.events.push({ type: 'achieved', id: a.id, reward: a.reward });
  }
}

/** Whether a research project can be started now (not done, requirements met). */
export function researchOpen(
  state: GameState,
  theme: LoadedTheme,
  id: string,
  unlockState: Parameters<typeof conditionStatus>[1],
): boolean {
  const r = theme.pack.research.find((x) => x.id === id);
  if (!r || state.researched.includes(id)) return false;
  return r.requires.every((c) => conditionStatus(c, unlockState).met);
}

export function research(sim: Sim, id: string): 'unknown' | 'locked' | 'cannotAfford' | null {
  const r = sim.theme.pack.research.find((x) => x.id === id);
  if (!r || sim.state.researched.includes(id)) return 'unknown';
  if (!researchOpen(sim.state, sim.theme, id, sim.unlockState())) return 'locked';
  if (!sim.canAfford(r.cost)) return 'cannotAfford';
  sim.pay(r.cost);
  sim.state.researched.push(id);
  sim.count('research');
  sim.events.push({ type: 'researched', id });
  return null;
}

export function setSkin(
  sim: Sim,
  uid: string,
  skinId: string | null,
): 'unknown' | 'locked' | 'cannotAfford' | null {
  const s = sim.state.structures.find((x) => x.uid === uid);
  if (!s) return 'unknown';
  if (skinId === null) {
    delete s.skin;
    return null;
  }
  const skin = sim.theme.pack.skins.find((x) => x.id === skinId);
  if (!skin?.appliesTo.includes(s.defId)) return 'unknown';
  if (!sim.unlocked('skin', skin.id)) return 'locked';
  if (!sim.canAfford(skin.cost)) return 'cannotAfford';
  sim.pay(skin.cost);
  s.skin = skin.id;
  return null;
}
