import type { SentenceBuilderExercise } from '../exercises/sentence-builder.js';
import { levelWeight } from '../game/commands.js';
import { renderBase, renderTarget, tileExercise } from '../game/sentences.js';
import type { AgentInstance, GameAction, GameState, Offer } from '../game/state.js';
import { itemId, type ConceptId, type ItemId } from '../language/ids.js';
import type { Cefr } from '../language/items.js';
import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import { sentenceWords } from '../theme/sentence.js';
import { slotsUsed } from '../theme/template.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import { odds, phenotype, sharedCarriers, type Phenotype } from './genetics.js';
import { genomeOf, partnerOf } from './rules.js';
import type { BreedingPack, HusbandryTask, Phrasing } from './schema.js';

/** What the player wants done; each becomes a target-language sentence. */
export type HusbandryRequest =
  | { readonly task: 'pair'; readonly a: string; readonly b: string }
  | { readonly task: 'unpair'; readonly uid: string }
  | { readonly task: 'move'; readonly uid: string; readonly to: string }
  | { readonly task: 'record'; readonly uid: string }
  | { readonly task: 'send'; readonly uid: string; readonly offer?: string }
  | { readonly task: 'odds'; readonly uid: string };

/** The actions husbandry orders turn into. */
export type HusbandryAction = Extract<
  GameAction,
  { type: 'pair' | 'unpair' | 'moveAnimal' | 'record' | 'sendAway' | 'luckyEgg' }
>;

/** A request as a sentence to build: phrasing, filled template, tiles' extras and the action. */
export interface HusbandryOrder {
  readonly request: HusbandryRequest;
  readonly species: string;
  readonly phrasing: Phrasing;
  /** Target template with names etc. filled in; region slots left for the tiles. */
  readonly target: string;
  /** The full target-language sentence. */
  readonly sentence: string;
  readonly instruction: string;
  readonly slips: readonly string[];
  readonly wrongWords: readonly string[];
  readonly bindings: Readonly<Record<string, ItemId>>;
  readonly alternatives: Readonly<Record<string, readonly ItemId[]>>;
  readonly action: HusbandryAction;
}

export interface HusbandryWorld {
  readonly state: GameState;
  readonly theme: LoadedTheme;
  readonly pack: BreedingPack;
  readonly level: Cefr;
  readonly rng: Rng;
}

/** Fills `{key}` placeholders that are plain text (names, places), leaving slots alone. */
export function fillLiterals(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{([a-zA-Z]+)\}/gu, (whole, key: string) => values[key] ?? whole);
}

/** Ordinal stem of a home among the homes of its kind (`erst`, `zweit`, …), by building order. */
export function ordinalOf(state: GameState, pack: BreedingPack, homeUid: string | null): string {
  const home = state.structures.find((s) => s.uid === homeUid);
  const same = state.structures.filter((s) => s.defId === home?.defId);
  const i = home ? same.indexOf(home) : -1;
  return pack.ordinals[i] ?? pack.ordinals.at(-1) ?? '';
}

/** Words per region a slot can name (for wrong-colour tiles). */
function regionWords(pack: BreedingPack): Record<string, ItemId[]> {
  const out: Record<string, ItemId[]> = {};
  for (const gene of pack.genes) {
    for (const look of Object.values(gene.looks)) {
      const list = (out[look.region] ??= []);
      if (!list.includes(itemId(look.word))) list.push(itemId(look.word));
    }
  }
  return out;
}

const nounBindings = (pack: BreedingPack): Record<string, ItemId> =>
  Object.fromEntries(Object.entries(pack.nouns).map(([s, id]) => [s, itemId(id)]));

/** Name and sex placeholders of an animal. */
function animalLiterals(pack: BreedingPack, a: AgentInstance): Record<string, string> {
  const sex = pack.sexes[a.sex ?? 'f'];
  return { a: a.name ?? '', sex: sex.word, sexEn: sex.en, ...sex.literals };
}

const otherSex = (pack: BreedingPack, a: AgentInstance): string =>
  pack.sexes[a.sex === 'm' ? 'f' : 'm'].word;

const bindLook = (look: Phenotype): Record<string, ItemId> =>
  Object.fromEntries(Object.entries(look).map(([r, l]) => [r, itemId(l.word)]));

interface Setting {
  readonly literals: Record<string, string>;
  /** Other values a literal could have had: a wrong tile each. */
  readonly others: Record<string, readonly string[]>;
  readonly bindings: Record<string, ItemId>;
  readonly action: HusbandryAction;
  /** Phrasings that fit at all. */
  readonly fits: (p: Phrasing) => boolean;
}

/**
 * The sentence for a request, in a phrasing chosen by level: unlearnt
 * phrasings first, not one used lately (while there are others).
 */
export function husbandryOrder(
  world: HusbandryWorld,
  request: HusbandryRequest,
): HusbandryOrder | undefined {
  const setting = settingFor(world, request);
  if (!setting) return undefined;
  const { state, pack, theme, rng } = world;
  const candidates = pack.phrasings.filter(
    (p) =>
      p.task === taskOf(request) &&
      setting.fits(p) &&
      [...slotsUsed(fillLiterals(p.text, setting.literals))].every(
        (s) => setting.bindings[s] !== undefined || pack.nouns[s] !== undefined,
      ),
  );
  if (candidates.length === 0) return undefined;
  const unlearnt = candidates.filter((p) => (state.breeding.phrasings[p.id] ?? 0) < pack.master);
  let pool = unlearnt.length > 0 ? unlearnt : candidates;
  const fresh = pool.filter((p) => !state.breeding.recent.includes(p.id));
  if (fresh.length > 0) pool = fresh;
  const phrasing = weightedPick(pool, (p) => levelWeight(p.level, world.level), rng);

  const target = fillLiterals(phrasing.text, setting.literals);
  const used = slotsUsed(target);
  const bindings = Object.fromEntries(
    Object.entries({ ...nounBindings(pack), ...setting.bindings }).filter(([s]) => used.has(s)),
  );
  const sentence = renderTarget(theme, target, bindings);
  const words = new Set(sentenceWords(sentence));
  const wrong = new Set<string>();
  for (const [key, values] of Object.entries(setting.others)) {
    if (!phrasing.text.includes(`{${key}}`) || values.length === 0) continue;
    const swapped = renderTarget(
      theme,
      fillLiterals(phrasing.text, { ...setting.literals, [key]: rng.pick(values) }),
      bindings,
    );
    for (const w of sentenceWords(swapped)) if (!words.has(w)) wrong.add(w);
  }
  for (const w of phrasing.wrong) {
    for (const x of sentenceWords(fillLiterals(w, setting.literals))) {
      if (!words.has(x)) wrong.add(x);
    }
  }
  const alternatives = Object.fromEntries(
    Object.entries(regionWords(pack)).filter(([r]) => used.has(r)),
  );
  return {
    request,
    species: pack.species,
    phrasing,
    target,
    sentence,
    instruction: renderBase(theme, fillLiterals(phrasing.en, setting.literals), bindings),
    slips: phrasing.slips
      .map((s) => fillLiterals(s, setting.literals))
      .filter((s) => !words.has(s)),
    wrongWords: [...wrong],
    bindings,
    alternatives,
    action: { ...setting.action, phrasing: phrasing.id },
  };
}

/** The word-tile exercise for an order. */
export function husbandryExercise(
  theme: LoadedTheme,
  order: HusbandryOrder,
  rng: Rng,
  newId: IdGenerator,
  difficulty: number,
): SentenceBuilderExercise {
  return tileExercise(
    theme,
    {
      target: order.target,
      instruction: order.instruction,
      extraDistractors: order.slips,
      wrongWords: order.wrongWords,
      concepts: order.phrasing.concepts as ConceptId[],
      alternatives: order.alternatives,
    },
    order.bindings,
    rng,
    newId,
    difficulty,
  );
}

function taskOf(request: HusbandryRequest): HusbandryTask {
  return request.task;
}

function weightedPick<T>(items: readonly T[], weight: (t: T) => number, rng: Rng): T {
  const ws = items.map(weight);
  let r = rng.next() * ws.reduce((s, w) => s + w, 0);
  for (const [i, item] of items.entries()) {
    r -= ws[i] ?? 0;
    if (r < 0) return item;
  }
  return items[0] as T;
}

const nameOf = (a: AgentInstance | undefined): string => a?.name ?? '';

function settingFor(world: HusbandryWorld, request: HusbandryRequest): Setting | undefined {
  const { state, pack } = world;
  const find = (uid: string): AgentInstance | undefined =>
    state.agents.find((a) => a.uid === uid && a.defId === pack.species && a.name !== undefined);
  const neighbours = (a: AgentInstance, ...not: AgentInstance[]): string[] =>
    state.agents
      .filter((x) => x.defId === pack.species && x.homeUid === a.homeUid && !not.includes(x))
      .map(nameOf)
      .filter((n) => n !== '');
  const any = (): boolean => true;

  switch (request.task) {
    case 'pair': {
      const a = find(request.a);
      const b = find(request.b);
      if (!a || !b) return undefined;
      const shared = sharedCarriers(pack, genomeOf(a), genomeOf(b));
      const notShared = pack.genes.filter((g) => g.carrier && !shared.includes(g));
      const fact = shared.length > 0 ? world.rng.pick(shared).carrier : undefined;
      return {
        literals: {
          ...animalLiterals(pack, a),
          b: nameOf(b),
          ...(fact ? { fact: fact.phrase } : {}),
        },
        others: {
          a: neighbours(a, a, b),
          b: neighbours(a, a, b),
          fact: notShared.flatMap((g) => (g.carrier ? [g.carrier.phrase] : [])),
        },
        bindings: {},
        action: { type: 'pair', a: a.uid, b: b.uid },
        fits: (p) => !p.fact || fact !== undefined,
      };
    }
    case 'unpair': {
      const a = find(request.uid);
      if (!a) return undefined;
      const partner = partnerOf(state, pack, a);
      return {
        literals: { ...animalLiterals(pack, a), ...(partner ? { b: nameOf(partner) } : {}) },
        others: { a: neighbours(a, a, ...(partner ? [partner] : [])) },
        bindings: {},
        action: { type: 'unpair', uid: a.uid },
        fits: any,
      };
    }
    case 'move': {
      const a = find(request.uid);
      if (!a) return undefined;
      const to = ordinalOf(state, pack, request.to);
      const from = ordinalOf(state, pack, a.homeUid);
      const num = String(pack.ordinals.indexOf(to) + 1);
      const fromNum = String(pack.ordinals.indexOf(from) + 1);
      return {
        literals: { ...animalLiterals(pack, a), to, from, num, fromNum },
        others: {
          a: neighbours(a, a),
          to: pack.ordinals.slice(0, 4).filter((o) => o !== to && o !== from),
        },
        bindings: {},
        action: { type: 'moveAnimal', uid: a.uid, to: request.to },
        fits: any,
      };
    }
    case 'record': {
      const a = find(request.uid);
      if (!a) return undefined;
      const look = phenotype(pack, genomeOf(a));
      const [mother, father] = a.parents ?? [];
      return {
        literals: {
          ...animalLiterals(pack, a),
          ...(mother && father ? { mother, father } : {}),
        },
        others: {
          a: neighbours(a, a),
          mother: neighbours(a, a).filter((n) => n !== mother && n !== father),
          sex: [otherSex(pack, a)],
        },
        bindings: bindLook(look),
        action: { type: 'record', uid: a.uid },
        fits: (p) => p.region === undefined || look[p.region] !== undefined,
      };
    }
    case 'send': {
      const a = find(request.uid);
      if (!a) return undefined;
      const offer = state.breeding.offers.find((o) => o.uid === request.offer);
      const zooIndex = offer?.zoo ?? hashIndex(a.uid, pack.zoos.length);
      const zoo = pack.zoos[zooIndex];
      if (!zoo) return undefined;
      return {
        literals: { ...animalLiterals(pack, a), zoo: zoo.name, city: zoo.city },
        others: {
          a: neighbours(a, a),
          city: pack.zoos.filter((z) => z !== zoo).map((z) => z.city),
          sex: [otherSex(pack, a)],
        },
        bindings: bindLook(phenotype(pack, genomeOf(a))),
        action: {
          type: 'sendAway',
          uid: a.uid,
          ...(offer ? { offer: offer.uid } : {}),
        },
        fits: any,
      };
    }
    case 'odds': {
      const a = find(request.uid);
      const b = a ? partnerOf(state, pack, a) : undefined;
      if (!a || !b?.name) return undefined;
      const questions = oddsQuestions(pack, a, b);
      if (questions.length === 0) return undefined;
      const trait = world.rng.pick(questions);
      return {
        literals: { ...animalLiterals(pack, a), b: nameOf(b) },
        others: {},
        bindings: { trait: itemId(trait.word) },
        action: { type: 'luckyEgg', uid: a.uid },
        fits: (p) =>
          p.quarters === trait.quarters &&
          (p.regions === undefined || p.regions.includes(trait.region)),
      };
    }
  }
}

/** Looks a young of this pair shows in one, two or three of four cases. */
export function oddsQuestions(
  pack: BreedingPack,
  a: AgentInstance,
  b: AgentInstance,
): { readonly region: string; readonly word: string; readonly quarters: number }[] {
  return odds(pack, genomeOf(a), genomeOf(b))
    .map((t) => ({ ...t, quarters: Math.round(t.p * 4) }))
    .filter((t) => t.quarters >= 1 && t.quarters <= 3 && Math.abs(t.p * 4 - t.quarters) < 1e-6)
    .sort((x, y) => (x.region + x.word).localeCompare(y.region + y.word));
}

function hashIndex(key: string, n: number): number {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return n === 0 ? 0 : Math.abs(h) % n;
}

/** A letter's text in the target language, with the wanted look and the zoo filled in. */
export function letterText(theme: LoadedTheme, pack: BreedingPack, offer: Offer): string {
  const letter = pack.letters[offer.letter] ?? pack.letters[0];
  const zoo = pack.zoos[offer.zoo];
  if (!letter || !zoo) return '';
  const literals = { zoo: zoo.name, city: zoo.city, reward: String(offer.reward) };
  const bindings = Object.fromEntries(Object.entries(offer.want).map(([r, w]) => [r, itemId(w)]));
  return renderTarget(theme, fillLiterals(letter.text, literals), bindings);
}

/** The letter in the learner's language (for help). */
export function letterBase(theme: LoadedTheme, pack: BreedingPack, offer: Offer): string {
  const letter = pack.letters[offer.letter] ?? pack.letters[0];
  const zoo = pack.zoos[offer.zoo];
  if (!letter || !zoo) return '';
  const literals = { zoo: zoo.name, city: zoo.city, reward: String(offer.reward) };
  const bindings = Object.fromEntries(Object.entries(offer.want).map(([r, w]) => [r, itemId(w)]));
  return renderBase(theme, fillLiterals(letter.en, literals), bindings);
}
