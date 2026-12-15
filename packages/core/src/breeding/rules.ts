import { houseProblem, capacityOf } from '../game/layout.js';
import { lifeStage, saleValue } from '../game/lifecycle.js';
import type { ActionError } from '../game/rules.js';
import { clamp, INITIAL_AGENT_STATS, type Sim } from '../game/sim.js';
import type {
  AgentInstance,
  GameAction,
  GameState,
  LanguageOutcome,
  StructureInstance,
} from '../game/state.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import { slotsUsed } from '../theme/template.js';
import {
  freshName,
  inherit,
  lookKey,
  lookWords,
  matchesWords,
  phenotype,
  randomGenome,
  storedGenes,
  wantedGenome,
  wildChance,
  type Genome,
} from './genetics.js';
import type { BreedingPack } from './schema.js';

/** The breeding cages standing in a home. */
export function cageCount(home: StructureInstance, pack: BreedingPack): number {
  return home.items?.filter((i) => i.defId === pack.cage).length ?? 0;
}

/** Pairs sitting together in a cage of a home (a lone animal in a cage is no pair). */
export function cagePairs(
  state: GameState,
  home: StructureInstance,
  pack: BreedingPack,
): [AgentInstance, AgentInstance][] {
  const cages = cageCount(home, pack);
  const out: [AgentInstance, AgentInstance][] = [];
  for (let i = 0; i < cages; i++) {
    const inside = state.agents.filter((a) => a.homeUid === home.uid && a.cage === i);
    const [x, y] = inside;
    if (inside.length === 2 && x && y) out.push([x, y]);
  }
  return out;
}

/** The cage an animal really sits in (its cage still stands), else undefined. */
export function cageOf(state: GameState, pack: BreedingPack, a: AgentInstance): number | undefined {
  const home = state.structures.find((s) => s.uid === a.homeUid);
  if (a.cage === undefined || !home || a.cage >= cageCount(home, pack)) return undefined;
  return a.cage;
}

export function partnerOf(
  state: GameState,
  pack: BreedingPack,
  a: AgentInstance,
): AgentInstance | undefined {
  const cage = cageOf(state, pack, a);
  if (cage === undefined) return undefined;
  return state.agents.find((x) => x !== a && x.homeUid === a.homeUid && x.cage === cage);
}

export function genomeOf(a: AgentInstance): Genome {
  return a.genes ?? {};
}

/** Bought animals (and those from older saves) get genes, a sex and a name. */
export function ensureGenomes(sim: Sim): void {
  for (const pack of sim.ctx.breeding ?? []) {
    const kin = sim.state.agents.filter((a) => a.defId === pack.species);
    const taken = new Set(kin.map((a) => a.name).filter((n) => n !== undefined));
    for (const a of kin) {
      a.genes ??= storedGenes(randomGenome(pack, sim.rng));
      if (a.sex === undefined) {
        const f = kin.filter((x) => x.sex === 'f').length;
        const m = kin.filter((x) => x.sex === 'm').length;
        a.sex = f < m ? 'f' : m < f ? 'm' : sim.rng.next() < 0.5 ? 'f' : 'm';
      }
      if (a.name === undefined) {
        a.name = freshName(pack, taken, sim.rng);
        taken.add(a.name);
      }
    }
  }
}

function packOf(sim: Sim, a: AgentInstance | undefined): BreedingPack | undefined {
  return a ? sim.ctx.breeding?.find((p) => p.species === a.defId) : undefined;
}

const agent = (sim: Sim, uid: string): AgentInstance | undefined =>
  sim.state.agents.find((a) => a.uid === uid);

function leaveCage(sim: Sim, pack: BreedingPack, a: AgentInstance): void {
  const partner = partnerOf(sim.state, pack, a);
  delete a.cage;
  delete a.lucky;
  if (partner) {
    delete partner.cage;
    delete partner.lucky;
  }
}

export function pair(
  sim: Sim,
  aUid: string,
  bUid: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const a = agent(sim, aUid);
  const b = agent(sim, bUid);
  const pack = packOf(sim, a);
  if (!a || !b || !pack || a === b || b.defId !== a.defId || a.homeUid !== b.homeUid) {
    return 'unknown';
  }
  const home = sim.state.structures.find((s) => s.uid === a.homeUid);
  if (!home) return 'unknown';
  if (lifeStage(sim.theme, a) === 'young' || lifeStage(sim.theme, b) === 'young') return 'tooYoung';
  if (a.sex === b.sex) return 'sameSex';
  const taken = new Set(
    cagePairs(sim.state, home, pack)
      .flat()
      .map((x) => x.cage),
  );
  let free: number | undefined;
  for (let i = 0; i < cageCount(home, pack) && free === undefined; i++) {
    if (!taken.has(i)) free = i;
  }
  if (cageOf(sim.state, pack, a) !== undefined && partnerOf(sim.state, pack, a) === b) {
    return 'alreadyPaired';
  }
  if (free === undefined) return 'noCage';
  if (language?.severity === 'major') return 'misunderstood';
  leaveCage(sim, pack, a);
  leaveCage(sim, pack, b);
  // Someone left alone in that cage goes back out.
  for (const x of sim.occupants(home.uid)) if (x.cage === free) delete x.cage;
  a.cage = free;
  b.cage = free;
  sim.events.push({ type: 'paired', a: a.uid, b: b.uid, homeUid: home.uid });
  return null;
}

export function unpair(
  sim: Sim,
  uid: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const a = agent(sim, uid);
  const pack = packOf(sim, a);
  if (!a || !pack) return 'unknown';
  if (a.cage === undefined) return 'notPaired';
  if (language?.severity === 'major') return 'misunderstood';
  leaveCage(sim, pack, a);
  sim.events.push({ type: 'unpaired', uid });
  return null;
}

/** One animal moves to any home of its kind with room (unlike `relocate`, which moves them all). */
export function moveAnimal(
  sim: Sim,
  uid: string,
  to: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const a = agent(sim, uid);
  const target = sim.state.structures.find((s) => s.uid === to);
  const pack = packOf(sim, a);
  if (!a || !target || !pack || a.homeUid === to) return 'unknown';
  const problem = houseProblem(sim.state, sim.theme, a.defId, target);
  if (problem) return problem;
  if (language?.severity === 'major') return 'misunderstood';
  leaveCage(sim, pack, a);
  const from = a.homeUid;
  a.homeUid = to;
  sim.events.push({ type: 'animalMoved', uid, from, to });
  return null;
}

export function record(
  sim: Sim,
  uid: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const a = agent(sim, uid);
  if (!a || !packOf(sim, a)) return 'unknown';
  if (!a.unrecorded) return 'alreadyRecorded';
  if (language?.severity === 'major') return 'misunderstood';
  delete a.unrecorded;
  sim.count('recorded');
  sim.events.push({ type: 'recorded', uid });
  return null;
}

export function sendAway(
  sim: Sim,
  uid: string,
  offerUid: string | undefined,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const a = agent(sim, uid);
  const pack = packOf(sim, a);
  if (!a || !pack) return 'unknown';
  if (a.unrecorded) return 'notRecorded';
  const offer =
    offerUid === undefined ? undefined : sim.state.breeding.offers.find((o) => o.uid === offerUid);
  if (offerUid !== undefined && !offer) return 'unknown';
  if (
    offer &&
    (offer.species !== a.defId || !matchesWords(phenotype(pack, genomeOf(a)), offer.want))
  ) {
    return 'noMatch';
  }
  if (language?.severity === 'major') return 'misunderstood';
  let reward = 0;
  if (offer) {
    reward = offer.reward;
    sim.addRole('money', reward);
    sim.state.breeding.offers = sim.state.breeding.offers.filter((o) => o !== offer);
  } else {
    const price = saleValue(sim.state, sim.theme, a);
    for (const [id, n] of Object.entries(price)) {
      sim.add(id, n);
      if (id === sim.resourceByRole('money')?.id) reward += n;
    }
  }
  leaveCage(sim, pack, a);
  sim.state.agents = sim.state.agents.filter((x) => x !== a);
  sim.count('sentAway');
  sim.events.push({
    type: 'sentAway',
    uid,
    defId: a.defId,
    name: a.name ?? '',
    reward,
    zoo: offer?.zoo,
  });
  return null;
}

export function luckyEgg(
  sim: Sim,
  uid: string,
  language: LanguageOutcome | undefined,
): ActionError | null {
  const a = agent(sim, uid);
  const pack = packOf(sim, a);
  if (!a || !pack) return 'unknown';
  const partner = partnerOf(sim.state, pack, a);
  if (!partner) return 'notPaired';
  if (a.lucky || partner.lucky) return 'alreadyToday';
  if (language?.severity === 'major') return 'misunderstood';
  a.lucky = true;
  sim.events.push({ type: 'luckyEgg', uid });
  return null;
}

/**
 * Evening, for a home of a bred species: maybe one young. A pair in a cage
 * (any one, if there are several) makes it likelier; otherwise a random
 * grown-up female and male of the home.
 */
export function breed(sim: Sim, home: StructureInstance, pack: BreedingPack): void {
  const { state, theme, bal } = sim;
  const family = sim.occupants(home.uid);
  if (family.length >= capacityOf(theme, home)) return;
  const adults = family.filter((a) => lifeStage(theme, a) !== 'young');
  if (adults.length < 2) return;
  const mean = (key: string): number =>
    adults.reduce((sum, a) => sum + (a.stats[key] ?? 0), 0) / adults.length;
  if (mean('happiness') < bal.breedMinHappiness || mean('health') < bal.breedMinHealth) return;
  const pairs = cagePairs(state, home, pack).filter(
    ([x, y]) => x.sex !== y.sex && adults.includes(x) && adults.includes(y),
  );
  let parents: readonly [AgentInstance, AgentInstance] | undefined;
  let chance = pack.naturalChance;
  if (pairs.length > 0) {
    parents = pairs.find(([x, y]) => x.lucky === true || y.lucky === true) ?? sim.rng.pick(pairs);
    chance = parents[0].lucky === true || parents[1].lucky === true ? 1 : pack.cageChance;
  } else {
    const f = adults.filter((a) => a.sex === 'f');
    const m = adults.filter((a) => a.sex === 'm');
    if (f.length === 0 || m.length === 0) return;
    parents = [sim.rng.pick(f), sim.rng.pick(m)];
  }
  if (sim.rng.next() >= chance) return;
  for (const p of parents) delete p.lucky;
  const mother = parents[0].sex === 'f' ? parents[0] : parents[1];
  const father = mother === parents[0] ? parents[1] : parents[0];
  const genes = inherit(pack, genomeOf(mother), genomeOf(father), sim.rng);
  const taken = new Set(
    state.agents.filter((a) => a.defId === pack.species).map((a) => a.name ?? ''),
  );
  const uid = sim.uid('a');
  const name = freshName(pack, taken, sim.rng);
  const routine = (state.practice.record ?? 0) >= pack.routine;
  state.agents.push({
    uid,
    defId: pack.species,
    homeUid: home.uid,
    stats: { ...INITIAL_AGENT_STATS, happiness: clamp(mean('happiness')) },
    age: 0,
    name,
    sex: sim.rng.next() < 0.5 ? 'f' : 'm',
    genes: storedGenes(genes),
    parents: [mother.name ?? '', father.name ?? ''],
    ...(routine ? {} : { unrecorded: true as const }),
  });
  const seen = `${pack.species}/${lookKey(phenotype(pack, genes))}`;
  const newLook = !state.breeding.seen.includes(seen);
  if (newLook) state.breeding.seen.push(seen);
  sim.count('births');
  sim.events.push({
    type: 'agentBorn',
    uid,
    defId: pack.species,
    homeUid: home.uid,
    name,
    newLook,
  });
}

/** Evening: letters expire, and now and then another zoo writes. */
export function updateOffers(sim: Sim): void {
  const day = Math.floor(sim.state.tick / sim.bal.dayTicks);
  const b = sim.state.breeding;
  for (const o of b.offers.filter((x) => x.expiresDay < day)) {
    sim.events.push({ type: 'offerExpired', uid: o.uid });
  }
  b.offers = b.offers.filter((x) => x.expiresDay >= day);
  for (const pack of sim.ctx.breeding ?? []) {
    if (!sim.state.agents.some((a) => a.defId === pack.species)) continue;
    const open = b.offers.filter((o) => o.species === pack.species).length;
    if (open >= pack.offers.max || sim.rng.next() >= pack.offers.chance) continue;
    const look = phenotype(pack, wantedGenome(pack, sim.rng));
    // A letter that names only regions this look shows; it asks for those.
    const letters = pack.letters
      .map((l, i) => ({ i, regions: [...slotsUsed(l.text)] }))
      .filter((l) => l.regions.every((r) => look[r] !== undefined));
    if (letters.length === 0) continue;
    const letter = sim.rng.pick(letters);
    const words = lookWords(look);
    const rarity = 1 - wildChance(pack, look);
    const uid = sim.uid('o');
    b.offers.push({
      uid,
      species: pack.species,
      zoo: sim.rng.int(0, pack.zoos.length),
      letter: letter.i,
      want: Object.fromEntries(letter.regions.map((r) => [r, words[r] ?? ''])),
      reward: Math.round((pack.offers.reward * (1 + 2 * rarity)) / 10) * 10,
      expiresDay: day + pack.offers.days,
    });
    sim.events.push({ type: 'offerReceived', uid });
  }
}

/**
 * After a command was given: phrasings said without a mistake count towards
 * learning them; stud-book entries towards the keepers' routine.
 */
export function noteHusbandry(sim: Sim, action: GameAction, language: LanguageOutcome): void {
  if (!('phrasing' in action) || action.phrasing === undefined) return;
  const b = sim.state.breeding;
  b.recent = [...b.recent.filter((p) => p !== action.phrasing), action.phrasing].slice(-6);
  if (language.severity !== 'none') return;
  b.phrasings[action.phrasing] = (b.phrasings[action.phrasing] ?? 0) + 1;
  if (action.type === 'record') sim.state.practice.record = (sim.state.practice.record ?? 0) + 1;
}

/** Whether the keepers already enter young in the stud book themselves. */
export function recordRoutine(state: GameState, pack: BreedingPack): boolean {
  return (state.practice.record ?? 0) >= pack.routine;
}

/** Homes an animal could move to now. */
export function moveTargets(
  state: GameState,
  theme: LoadedTheme,
  a: AgentInstance,
): StructureInstance[] {
  return state.structures.filter(
    (s) => s.uid !== a.homeUid && houseProblem(state, theme, a.defId, s) === null,
  );
}
