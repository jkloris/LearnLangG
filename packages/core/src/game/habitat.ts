import type { LoadedTheme } from '../theme/loaded-theme.js';
import { balanceOf } from './balance.js';
import { parcelGrid } from './land.js';
import { areaOf, groundShares } from './layout.js';
import type { GameState, StructureInstance } from './state.js';

/** How well a habitat suits its residents, by the species' needs (0..1 each). */
export interface HabitatScore {
  readonly score: number;
  readonly space: number;
  readonly ground: number;
  readonly furnishings: number;
  /** Cells per animal: what there is and what they need. */
  readonly spacePerAnimal: { readonly have: number; readonly want: number };
  /** Ground and furnishings still short of the need. */
  readonly missingGround: readonly {
    readonly id: string;
    readonly have: number;
    readonly want: number;
  }[];
  readonly missingItems: readonly {
    readonly id: string;
    readonly have: number;
    readonly want: number;
  }[];
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 1 : xs.reduce((s, x) => s + x, 0) / xs.length;

/** The habitat score of a home, or undefined if nobody with needs lives there. */
export function habitatScore(
  state: GameState,
  theme: LoadedTheme,
  home: StructureInstance,
): HabitatScore | undefined {
  const residents = state.agents.filter((a) => a.homeUid === home.uid);
  // In a home for several species, every resident's needs count: the space of
  // all of them, and of ground and furnishings the most any species asks for.
  const needsOf = residents.flatMap((a) => theme.agent(a.defId)?.needs ?? []);
  if (residents.length === 0 || needsOf.length === 0) return undefined;
  const species = [...new Set(residents.map((a) => a.defId))].flatMap(
    (id) => theme.agent(id)?.needs ?? [],
  );
  const most = (pick: (n: (typeof species)[number]) => Readonly<Record<string, number>>) => {
    const out: Record<string, number> = {};
    for (const n of species) {
      for (const [id, want] of Object.entries(pick(n))) out[id] = Math.max(out[id] ?? 0, want);
    }
    return out;
  };
  const perAnimal = areaOf(theme, home) / residents.length;
  const wantPerAnimal = needsOf.reduce((sum, n) => sum + n.space, 0) / residents.length;
  const space = Math.min(1, perAnimal / wantPerAnimal);
  const shares = groundShares(theme, home);
  // Shares that add up to more than the whole home are scaled down to fit.
  const groundWants = most((n) => n.ground);
  const total = Object.values(groundWants).reduce((a, b) => a + b, 0);
  const fit = total > 1 ? 1 / total : 1;
  const groundParts = Object.entries(groundWants).map(([id, want]) => ({
    id,
    have: shares[id] ?? 0,
    want: want * fit,
  }));
  const counts: Record<string, number> = {};
  for (const i of home.items ?? []) counts[i.defId] = (counts[i.defId] ?? 0) + 1;
  const itemParts = Object.entries(most((n) => n.furnishings)).map(([id, want]) => ({
    id,
    have: counts[id] ?? 0,
    want,
  }));
  const ground = mean(groundParts.map((p) => Math.min(1, p.have / p.want)));
  const furnishings = mean(itemParts.map((p) => Math.min(1, p.have / p.want)));
  return {
    score: (space + ground + furnishings) / 3,
    space,
    ground,
    furnishings,
    spacePerAnimal: { have: perAnimal, want: wantPerAnimal },
    missingGround: groundParts.filter((p) => p.have < p.want),
    missingItems: itemParts.filter((p) => p.have < p.want),
  };
}

/** Parts of the zoo rating, in points. */
export interface ZooRating {
  readonly points: number;
  readonly stars: number;
  /** Points needed for the next star (undefined at five stars). */
  readonly next: number | undefined;
  readonly parts: {
    /** Different species living in the zoo. */
    readonly species: number;
    /** How good the habitats are on average. */
    readonly habitats: number;
    /** Visitor satisfaction. */
    readonly satisfaction: number;
    /** Different shops, attractions and amenities. */
    readonly facilities: number;
  };
}

/** Default points for each star: index 0 is one star (`rating.star2` … `rating.star5` override). */
export const STAR_POINTS = [0, 25, 50, 80, 115] as const;

/**
 * The zoo rating: points for species, habitat quality, visitor satisfaction
 * and the variety of places for visitors, turned into 1–5 stars.
 */
export function zooRating(state: GameState, theme: LoadedTheme): ZooRating {
  const species = new Set(state.agents.filter((a) => a.homeUid !== null).map((a) => a.defId)).size;
  const scores = state.structures
    .map((s) => habitatScore(state, theme, s)?.score)
    .filter((x): x is number => x !== undefined);
  const satisfactionId = theme.pack.resources.find((r) => r.role === 'satisfaction')?.id;
  const satisfaction = satisfactionId ? (state.resources[satisfactionId] ?? 0) : 50;
  const facilityKinds = new Set(
    state.structures
      .filter((s) => s.site === undefined)
      .map((s) => theme.structure(s.defId))
      .filter(
        (d) =>
          d !== undefined &&
          (d.capacity ?? 0) === 0 &&
          d.category !== 'path' &&
          ((d.stats.appeal ?? 0) > 0 ||
            (d.stats.incomePerVisitor ?? 0) > 0 ||
            (d.stats.satisfaction ?? 0) > 0),
      )
      .map((d) => d?.id),
  ).size;
  const parts = {
    species: 8 * species,
    habitats: scores.length === 0 ? 0 : Math.round(25 * mean(scores)),
    satisfaction: Math.round(0.25 * satisfaction),
    facilities: Math.min(30, 3 * facilityKinds),
  };
  const points = parts.species + parts.habitats + parts.satisfaction + parts.facilities;
  const thresholds = balanceOf(theme.pack).starPoints;
  const stars = thresholds.filter((p) => points >= p).length;
  return { points, stars, next: thresholds[stars], parts };
}

/** How much a habitat score changes what residents draw: 0.6 (bad) … 1.4 (perfect). */
export const appealOfScore = (score: number): number => 0.6 + 0.8 * score;

/** Whether the pack sells land in parcels (else everything is open from the start). */
export function landGrows(theme: LoadedTheme): boolean {
  return parcelGrid(theme) !== undefined;
}
