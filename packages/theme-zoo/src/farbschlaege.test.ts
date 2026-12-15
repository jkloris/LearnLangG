import {
  BreedingPackSchema,
  Game,
  InMemoryAnswerLog,
  ManualClock,
  cloneState,
  createRng,
  husbandryExercise,
  husbandryOrder,
  inherit,
  odds,
  phenotype,
  sentenceWords,
  sequentialIds,
  wildChance,
  type AgentInstance,
  type GameState,
  type HusbandryRequest,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { farbschlaege } from './content/farbschlaege.js';
import { zooBreeding } from './index.js';
import { loadSmallZooTheme } from './test-theme.js';

const pack = BreedingPackSchema.parse(farbschlaege);
const theme = loadSmallZooTheme();

type Genes = Record<string, [string, string]>;
const genes = (farbe: string, kopf: string, scheck: string, ino = 'NN'): Genes => ({
  farbe: [farbe[0] ?? '', farbe[1] ?? ''],
  kopf: [kopf[0] ?? '', kopf[1] ?? ''],
  scheckung: [scheck[0] ?? '', scheck[1] ?? ''],
  ino: [ino[0] ?? '', ino[1] ?? ''],
});

async function newGame(state?: GameState): Promise<Game> {
  return Game.create({
    theme,
    clock: new ManualClock(Date.UTC(2026, 0, 1)),
    log: new InMemoryAnswerLog(),
    seed: 11,
    breeding: zooBreeding,
    ...(state ? { state } : {}),
  });
}

/** Two enclosures, two breeding cages in the first, six parrots with known genes. */
async function aviary(): Promise<Game> {
  const first = await newGame();
  const s = cloneState(first.state);
  s.resources.geld = 1_000_000;
  s.unlocked.agents.push('papagei');
  let game = await newGame(s);
  const act = (a: Parameters<Game['dispatch']>[0]): void => {
    const r = game.dispatch(a);
    if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  };
  act({ type: 'build', structure: 'gehege', x: 0, y: 0, w: 8, h: 6 });
  act({ type: 'build', structure: 'gehege', x: 10, y: 0, w: 8, h: 6 });
  for (let i = 0; i < 6; i++) act({ type: 'addAgent', agent: 'papagei', homeUid: 's1' });
  act({ type: 'furnish', uid: 's1', item: 'zuchtkaefig', x: 1, y: 1 });
  act({ type: 'furnish', uid: 's1', item: 'zuchtkaefig', x: 3, y: 1 });
  const t = cloneState(game.state);
  const birds: Partial<AgentInstance>[] = [
    { name: 'Kiwi', sex: 'f', genes: genes('Gb', 'RY', 'Ns') },
    { name: 'Mango', sex: 'm', genes: genes('Gb', 'RY', 'Ns') },
    { name: 'Lola', sex: 'f', genes: genes('bb', 'YY', 'ss'), cage: 0 },
    { name: 'Pepe', sex: 'm', genes: genes('Gb', 'RY', 'NN'), cage: 0 },
    {
      name: 'Rio',
      sex: 'm',
      genes: genes('Gb', 'RY', 'ss'),
      age: 0,
      parents: ['Lola', 'Pepe'],
      unrecorded: true,
    },
    { name: 'Coco', sex: 'f', genes: genes('GG', 'RR', 'NN'), age: 0, parents: ['Lola', 'Pepe'] },
  ];
  t.agents.forEach((a, i) => {
    Object.assign(a, birds[i]);
    a.stats.happiness = 100;
    a.stats.health = 100;
  });
  t.breeding.offers.push({
    uid: 'o1',
    species: 'papagei',
    zoo: 1,
    letter: 0,
    want: { body: 'gruen' },
    reward: 1200,
    expiresDay: 30,
  });
  game = await newGame(t);
  return game;
}

const byName = (game: Game, name: string): AgentInstance => {
  const a = game.state.agents.find((x) => x.name === name);
  if (!a) throw new Error(`no ${name}`);
  return a;
};

describe('Farbschläge: genetics', () => {
  it('blue is recessive: two carriers have one blue young in four', () => {
    const p = odds(pack, genes('Gb', 'RR', 'NN'), genes('Gb', 'RR', 'NN'));
    expect(p.find((t) => t.word === 'blau')?.p).toBeCloseTo(0.25);
    expect(p.find((t) => t.word === 'rot')?.p).toBeCloseTo(1);
  });

  it('heads are codominant: red × yellow is always orange', () => {
    const rng = createRng(3);
    for (let i = 0; i < 20; i++) {
      const young = inherit(pack, genes('GG', 'RR', 'NN'), genes('GG', 'YY', 'NN'), rng);
      expect(phenotype(pack, young).head?.word).toBe('orange');
    }
  });

  it('lutino only comes from a mutation (rare in the wild: never)', () => {
    expect(wildChance(pack, phenotype(pack, genes('GG', 'RR', 'NN', 'll')))).toBe(0);
    expect(wildChance(pack, phenotype(pack, genes('GG', 'RR', 'NN')))).toBeGreaterThan(0.2);
  });
});

describe('Farbschläge: sentences', () => {
  it('uses every phrasing, each rendering fully and solvable from its tiles', async () => {
    const game = await aviary();
    const state = cloneState(game.state);
    const id = (name: string): string => state.agents.find((a) => a.name === name)?.uid ?? '';
    // A second pair in a cage, with one-, two- and three-in-four looks.
    for (const a of state.agents) if (a.name === 'Kiwi' || a.name === 'Mango') a.cage = 1;
    const requests: HusbandryRequest[] = [
      { task: 'pair', a: id('Kiwi'), b: id('Mango') },
      { task: 'unpair', uid: id('Lola') },
      { task: 'move', uid: id('Kiwi'), to: 's2' },
      { task: 'record', uid: id('Rio') },
      { task: 'record', uid: id('Coco') },
      { task: 'send', uid: id('Coco'), offer: 'o1' },
      { task: 'odds', uid: id('Lola') },
      { task: 'odds', uid: id('Kiwi') },
      { task: 'odds', uid: id('Kiwi') },
    ];
    const used = new Set<string>();
    const ids = sequentialIds('t');
    const rng = createRng(4);
    for (const request of requests) {
      for (let i = 0; i < 20; i++) {
        const order = husbandryOrder({ state, theme, pack, level: 'B2', rng }, request);
        if (!order) throw new Error(`no order for ${request.task}`);
        used.add(order.phrasing.id);
        state.breeding.phrasings[order.phrasing.id] = pack.master;
        expect(order.sentence, order.phrasing.id).not.toMatch(/[{}]/u);
        expect(order.instruction, order.phrasing.id).not.toMatch(/[{}]/u);
        const ex = husbandryExercise(theme, order, rng, ids, 1);
        expect(ex.solution.tokens.map((t) => t.text)).toEqual(sentenceWords(order.sentence));
        const words = new Set(sentenceWords(order.sentence));
        for (const w of order.wrongWords)
          expect(words.has(w), `${order.phrasing.id}: ${w}`).toBe(false);
      }
    }
    expect([...used].sort()).toEqual(pack.phrasings.map((p) => p.id).sort());
  });

  it('only the true gene is the reason, the other one is a wrong tile', async () => {
    const game = await aviary();
    const kiwi = byName(game, 'Kiwi').uid;
    const mango = byName(game, 'Mango').uid;
    const state = cloneState(game.state);
    for (const p of pack.phrasings) if (!p.fact) state.breeding.phrasings[p.id] = pack.master;
    const order = husbandryOrder(
      { state, theme, pack, level: 'B2', rng: createRng(1) },
      { task: 'pair', a: kiwi, b: mango },
    );
    expect(order?.phrasing.fact).toBe(true);
    // Both carry blue and pied: either is true; lutino is not.
    expect(order?.sentence).toMatch(/Blau-Gen|Schecken-Gen/u);
    expect(order?.wrongWords).toContain('Lutino-Gen');
  });
});

describe('Farbschläge: in the game', () => {
  it('pairs, works out the odds, breeds, records and sends a young bird away', async () => {
    const game = await aviary();
    const say = async (request: HusbandryRequest) => {
      const order = game.husbandryOrder('papagei', request);
      if (!order) throw new Error(`no order for ${request.task}`);
      const { exercise } = game.planHusbandry(order);
      const tiles = exercise.solution.tokens.map((t) => t.text);
      const result = await game.giveHusbandry(order, exercise, tiles, 5000);
      expect(result.submission.grade.severity, order.sentence).toBe('none');
      if (!result.action.ok) throw new Error(result.action.error);
      return result.action;
    };

    const kiwi = byName(game, 'Kiwi');
    const mango = byName(game, 'Mango');
    await say({ task: 'pair', a: kiwi.uid, b: mango.uid });
    expect(byName(game, 'Kiwi').cage).toBe(1);
    expect(byName(game, 'Mango').cage).toBe(1);

    // Kiwi × Mango: blue or pied one in four, orange head one in two…
    const before = game.state.agents.length;
    await say({ task: 'odds', uid: kiwi.uid });
    expect(byName(game, 'Kiwi').lucky).toBe(true);
    game.dispatch({ type: 'advance', ticks: game.balance.dayTicks });
    const young = game.state.agents.filter((a) => a.age === 0 || a.age === 1);
    expect(game.state.agents.length).toBeGreaterThan(before);
    const chick = young.find((a) => a.parents?.[0] === 'Kiwi');
    expect(chick?.parents).toEqual(['Kiwi', 'Mango']);
    expect(chick?.unrecorded).toBe(true);
    expect(byName(game, 'Kiwi').lucky).toBeUndefined();
    if (!chick) return;

    expect(game.dispatch({ type: 'sendAway', uid: chick.uid }).ok).toBe(false);
    await say({ task: 'record', uid: chick.uid });
    expect(game.state.agents.find((a) => a.uid === chick.uid)?.unrecorded).toBeUndefined();

    const money = game.state.resources.geld ?? 0;
    const coco = byName(game, 'Coco');
    await say({ task: 'send', uid: coco.uid, offer: 'o1' });
    expect(game.state.resources.geld).toBe(money + 1200);
    expect(game.state.breeding.offers.some((o) => o.uid === 'o1')).toBe(false);
  });

  it('moves one bird to any enclosure with room, leaving its cage', async () => {
    const game = await aviary();
    const lola = byName(game, 'Lola');
    const order = game.husbandryOrder('papagei', { task: 'move', uid: lola.uid, to: 's2' });
    expect(order?.sentence).toMatch(/zweite/u);
    expect(game.dispatch({ type: 'moveAnimal', uid: lola.uid, to: 's2' }).ok).toBe(true);
    expect(byName(game, 'Lola').homeUid).toBe('s2');
    expect(byName(game, 'Lola').cage).toBeUndefined();
    expect(byName(game, 'Pepe').cage).toBeUndefined();
  });

  it('refuses same-sex pairs, young birds and full cages', async () => {
    const game = await aviary();
    const [kiwi, mango, lola, , rio] = ['Kiwi', 'Mango', 'Lola', 'Pepe', 'Rio'].map((n) =>
      byName(game, n),
    );
    if (!kiwi || !mango || !lola || !rio) throw new Error('birds');
    const pair = (a: AgentInstance, b: AgentInstance) =>
      game.dispatch({ type: 'pair', a: a.uid, b: b.uid });
    expect(pair(kiwi, lola)).toEqual({ ok: false, error: 'sameSex' });
    expect(pair(kiwi, rio)).toEqual({ ok: false, error: 'tooYoung' });
    expect(pair(kiwi, mango).ok).toBe(true);
    expect(game.dispatch({ type: 'unpair', uid: lola.uid }).ok).toBe(true);
    expect(game.dispatch({ type: 'unpair', uid: lola.uid })).toEqual({
      ok: false,
      error: 'notPaired',
    });
  });

  it('gives bought parrots and those of older saves genes, a sex and a name', async () => {
    const game = await aviary();
    const s = cloneState(game.state);
    for (const a of s.agents) {
      delete a.genes;
      delete a.sex;
      delete a.name;
    }
    const old = await newGame(s);
    old.dispatch({ type: 'advance', ticks: 1 });
    const birds = old.state.agents.filter((a) => a.defId === 'papagei');
    expect(birds.every((a) => a.genes && a.name && a.sex)).toBe(true);
    expect(new Set(birds.map((a) => a.name)).size).toBe(birds.length);
    expect(birds.filter((a) => a.sex === 'f')).toHaveLength(3);
  });

  it('breeds rarely without a cage', async () => {
    const game = await aviary();
    const s = cloneState(game.state);
    for (const a of s.agents) delete a.cage;
    let g = await newGame(s);
    const start = g.state.agents.length;
    let days = 0;
    for (; days < 40 && g.state.agents.length === start; days++) {
      g.dispatch({ type: 'advance', ticks: g.balance.dayTicks });
    }
    // 3 % a day: usually weeks.
    expect(days).toBeGreaterThan(3);
    g = await newGame(s);
    expect(g.state.agents.length).toBe(start);
  });
});
