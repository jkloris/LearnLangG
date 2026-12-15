import type { Rng } from '../shared/rng.js';
import type { BreedingPack, Gene, Look } from './schema.js';

/** Two alleles per gene, by gene id. */
export type Genome = Readonly<Record<string, readonly [string, string]>>;
/** A genome as the game state stores it. */
export function storedGenes(g: Genome): Record<string, [string, string]> {
  return Object.fromEntries(Object.entries(g).map(([k, [x, y]]) => [k, [x, y]]));
}

/** What shows, by region. */
export type Phenotype = Readonly<Record<string, Look>>;

const rank = (gene: Gene, allele: string): number => {
  const i = gene.alleles.findIndex((a) => a.id === allele);
  return i < 0 ? gene.alleles.length : i;
};

/** The key a gene's look is listed under: the dominant allele, or the pair if codominant. */
export function expressed(gene: Gene, pair: readonly [string, string]): string {
  const [x, y] = rank(gene, pair[0]) <= rank(gene, pair[1]) ? pair : [pair[1], pair[0]];
  return gene.codominant ? `${x}${y}` : x;
}

function pickAllele(gene: Gene, weight: (freq: number) => number, rng: Rng): string {
  const weights = gene.alleles.map((a) => weight(a.freq));
  let r = rng.next() * weights.reduce((s, w) => s + w, 0);
  for (const [i, a] of gene.alleles.entries()) {
    r -= weights[i] ?? 0;
    if (r < 0) return a.id;
  }
  return gene.alleles[0]?.id ?? '';
}

/** A bought animal: alleles drawn by their frequency in the wild. */
export function randomGenome(pack: BreedingPack, rng: Rng): Genome {
  return Object.fromEntries(
    pack.genes.map((g) => [g.id, [pickAllele(g, (f) => f, rng), pickAllele(g, (f) => f, rng)]]),
  );
}

/** A look other zoos might ask for: rare alleles more often than in the wild. */
export function wantedGenome(pack: BreedingPack, rng: Rng): Genome {
  const weight = (f: number): number => (f > 0 ? 1 : 0.15);
  return Object.fromEntries(
    pack.genes.map((g) => [g.id, [pickAllele(g, weight, rng), pickAllele(g, weight, rng)]]),
  );
}

/** One allele from each parent per gene; now and then a mutation. */
export function inherit(pack: BreedingPack, mother: Genome, father: Genome, rng: Rng): Genome {
  const out: Record<string, readonly [string, string]> = {};
  for (const gene of pack.genes) {
    const m = mother[gene.id] ?? [gene.alleles[0]?.id ?? '', gene.alleles[0]?.id ?? ''];
    const f = father[gene.id] ?? m;
    const pair: [string, string] = [m[rng.int(0, 2)] ?? m[0], f[rng.int(0, 2)] ?? f[0]];
    if (gene.mutation && rng.next() < gene.mutation.chance)
      pair[rng.int(0, 2)] = gene.mutation.allele;
    out[gene.id] = pair;
  }
  return out;
}

export function phenotype(pack: BreedingPack, genome: Genome): Phenotype {
  const out: Record<string, Look> = {};
  for (const gene of pack.genes) {
    const pair = genome[gene.id];
    const look = pair ? gene.looks[expressed(gene, pair)] : undefined;
    if (look) out[look.region] = look;
  }
  return out;
}

/** A stable id of a look ("body:blau|head:rot"), for the collection and offers. */
export function lookKey(look: Phenotype): string {
  return Object.keys(look)
    .sort()
    .map((r) => `${r}:${look[r]?.word ?? ''}`)
    .join('|');
}

/** Region → colour word, as offers store a wanted look. */
export function lookWords(look: Phenotype): Record<string, string> {
  return Object.fromEntries(Object.entries(look).map(([r, l]) => [r, l.word]));
}

/** Whether a look has every wanted word (regions not named may look any way). */
export function matchesWords(look: Phenotype, want: Readonly<Record<string, string>>): boolean {
  return Object.entries(want).every(([region, word]) => look[region]?.word === word);
}

/** Carrier phrases (genes with a named hidden allele) an animal has at least once. */
export function carried(pack: BreedingPack, genome: Genome): Gene[] {
  return pack.genes.filter((g) => g.carrier && genome[g.id]?.includes(g.carrier.allele));
}

/** Carrier genes both animals have: true "weil beide … tragen" facts. */
export function sharedCarriers(pack: BreedingPack, a: Genome, b: Genome): Gene[] {
  const bs = new Set(carried(pack, b).map((g) => g.id));
  return carried(pack, a).filter((g) => bs.has(g.id));
}

export interface TraitOdds {
  readonly region: string;
  readonly word: string;
  /** Chance a young of the pair shows it (mutations left out). */
  readonly p: number;
}

/** Every look a young of these parents can show, with its chance (all combinations counted). */
export function odds(pack: BreedingPack, a: Genome, b: Genome): TraitOdds[] {
  // Per gene the four equally likely allele pairs; then every combination of genes.
  let combos: { genome: Record<string, readonly [string, string]>; p: number }[] = [
    { genome: {}, p: 1 },
  ];
  for (const gene of pack.genes) {
    const x = a[gene.id];
    const y = b[gene.id];
    if (!x || !y) continue;
    const pairs: [string, string][] = [
      [x[0], y[0]],
      [x[0], y[1]],
      [x[1], y[0]],
      [x[1], y[1]],
    ];
    combos = combos.flatMap((c) =>
      pairs.map((pair) => ({ genome: { ...c.genome, [gene.id]: pair }, p: c.p / 4 })),
    );
  }
  const total = new Map<string, TraitOdds>();
  for (const c of combos) {
    for (const [region, look] of Object.entries(phenotype(pack, c.genome))) {
      const key = `${region}:${look.word}`;
      const before = total.get(key)?.p ?? 0;
      total.set(key, { region, word: look.word, p: before + c.p });
    }
  }
  return [...total.values()];
}

/** Chance of a look among animals bought in the wild (0 for a mutation's look). */
export function wildChance(pack: BreedingPack, look: Phenotype): number {
  let combos: { genome: Record<string, readonly [string, string]>; p: number }[] = [
    { genome: {}, p: 1 },
  ];
  for (const gene of pack.genes) {
    const sum = gene.alleles.reduce((s, x) => s + x.freq, 0) || 1;
    const next: typeof combos = [];
    for (const c of combos) {
      for (const x of gene.alleles) {
        for (const y of gene.alleles) {
          const p = (c.p * x.freq * y.freq) / (sum * sum);
          if (p > 0) next.push({ genome: { ...c.genome, [gene.id]: [x.id, y.id] }, p });
        }
      }
    }
    combos = next;
  }
  const key = lookKey(look);
  return combos.reduce((s, c) => s + (lookKey(phenotype(pack, c.genome)) === key ? c.p : 0), 0);
}

/** A name not in use yet (or one with a number when all are). */
export function freshName(pack: BreedingPack, taken: ReadonlySet<string>, rng: Rng): string {
  const free = pack.names.filter((n) => !taken.has(n));
  if (free.length > 0) return rng.pick(free);
  for (let i = 2; ; i++) {
    const n = `${rng.pick(pack.names)} ${i}`;
    if (!taken.has(n)) return n;
  }
}
