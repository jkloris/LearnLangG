import {
  applyAction,
  bindTemplate,
  briefingLines,
  commandOption,
  commandOptions,
  createInitialState,
  goalView,
  questionView,
  renderTarget,
  createRng,
  createSave,
  InMemorySaveRepository,
  parseSave,
  findFreeSpot,
  habitatScore,
  zooRating,
  capacityOf,
  entranceCells,
  groundOf,
  groundShares,
  reachable,
  routeTo,
  sizeOf,
  Game,
  GameStateSchema,
  InMemoryAnswerLog,
  initializeUnlocks,
  ManualClock,
  type ActionResult,
  type GameAction,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadSmallZooTheme } from './test-theme.js';

const theme = loadSmallZooTheme();
// The player knows the words of the first buildings; stars and research still gate the rest.
const ctx: SimContext = {
  theme,
  vocabMastery: () => 0,
  wordMastery: () => 0.2,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function startedZoo(): GameState {
  let s = initializeUnlocks(createInitialState(theme, 11), ctx);
  // a zoo some days in: more money than at the start
  s = { ...s, resources: { ...s.resources, geld: 30000 } };
  const act = (a: GameAction): void => {
    s = ok(applyAction(s, a, ctx));
  };
  for (let i = 0; i < 2; i++) {
    const spot = findFreeSpot(s, theme, 'gehege');
    if (!spot) throw new Error('no room');
    act({ type: 'build', structure: 'gehege', ...spot });
  }
  const spot = findFreeSpot(s, theme, 'futterstand');
  if (!spot) throw new Error('no room');
  act({ type: 'build', structure: 'futterstand', ...spot });
  act({ type: 'addAgent', agent: 'loewe', homeUid: 's1' });
  act({ type: 'addAgent', agent: 'loewe', homeUid: 's1' });
  act({ type: 'addAgent', agent: 'affe', homeUid: 's2' });
  act({ type: 'addAgent', agent: 'tierpfleger' });
  return s;
}

describe('zoo simulation', () => {
  it('starts with the base animals and structures unlocked, gated ones locked', () => {
    const s = initializeUnlocks(createInitialState(theme, 1), ctx);
    expect(s.unlocked.agents).toContain('loewe');
    expect(s.unlocked.agents).not.toContain('elefant');
    expect(s.unlocked.structures).not.toContain('kiosk');
  });

  it('runs a month: events render in German, the economy stays sane, state stays valid', () => {
    let s = startedZoo();
    const rng = createRng(5);
    const templates = new Set<string>();
    for (let hour = 0; hour < 24 * 30; hour++) {
      // nothing happens by itself: every morning the player gives the orders
      if (hour % 24 === 0) {
        const orders: GameAction[] = ['s1', 's2'].flatMap((homeUid) => [
          { type: 'feed', homeUid },
          { type: 'care', homeUid, kind: 'water' },
          { type: 'care', homeUid, kind: 'clean' },
        ]);
        for (const order of orders) {
          const r = applyAction(s, order, ctx);
          if (r.ok) s = r.state;
        }
        s = ok(applyAction(s, { type: 'startDay' }, ctx));
      }
      for (const q of s.questions) {
        s = ok(
          applyAction(
            s,
            { type: 'answerQuestion', uid: q.uid, language: { score: 1, severity: 'none' } },
            ctx,
          ),
        );
      }
      const r = applyAction(s, { type: 'advance', ticks: 1 }, ctx);
      s = ok(r);
      if (!r.ok) continue;
      for (const e of r.events) {
        if (e.type !== 'eventRaised') continue;
        const active = s.events.find((x) => x.uid === e.uid);
        if (!active) continue;
        const instance = theme.instantiateEvent(active.templateId, active.bindings);
        expect(instance.text.length).toBeGreaterThan(0);
        templates.add(active.templateId);
        // a careful player picks a fitting reaction most of the time
        const fitting = instance.reactions.find((x) => x.appropriate) ?? instance.reactions[0];
        if (fitting && rng.next() < 0.8) {
          s = ok(applyAction(s, { type: 'react', eventUid: e.uid, reactionId: fitting.id }, ctx));
        }
      }
      if ((s.resources.futter ?? 0) < 30) {
        s = ok(applyAction(s, { type: 'buy', resource: 'futter', amount: 100 }, ctx));
      }
    }
    expect(GameStateSchema.safeParse(s).success).toBe(true);
    expect(s.history).toHaveLength(30);
    expect(s.history.every((d) => d.visitors > 0)).toBe(true);
    expect(templates.size).toBeGreaterThan(4);
    expect(s.resources.geld).toBeGreaterThan(0);
    for (const a of s.agents) {
      for (const v of Object.values(a.stats)) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it('only describes animals with moods that fit their stats', () => {
    const s = startedZoo();
    const hungry: GameState = {
      ...s,
      agents: s.agents.map((a) => ({
        ...a,
        stats: { hunger: 90, thirst: 10, happiness: 50, health: 100, stress: 10, energy: 70 },
      })),
    };
    const template = theme.eventTemplate('animal-is');
    if (!template) throw new Error('missing template');
    const moods = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const bindings = bindTemplate(template, hungry, theme, createRng(i), ctx.chooseItem);
      if (bindings?.mood !== undefined) moods.add(bindings.mood);
    }
    expect([...moods].sort()).toEqual(['gelangweilt', 'gesund', 'hungrig']);
  });
});
describe('saves', () => {
  it('round-trip through a repository and validate against the theme', async () => {
    const repo = new InMemorySaveRepository();
    const state = ok(applyAction(startedZoo(), { type: 'advance', ticks: 30 }, ctx));
    await repo.save('auto', createSave(state, theme, 123));
    const parsed = parseSave(await repo.load('auto'), theme);
    expect(parsed.ok && parsed.save.state).toEqual(state);
    // continuing from a loaded save is identical to never having saved
    const a = ok(applyAction(state, { type: 'advance', ticks: 50 }, ctx));
    const b = parsed.ok
      ? ok(applyAction(parsed.save.state, { type: 'advance', ticks: 50 }, ctx))
      : null;
    expect(b).toEqual(a);
  });

  it('rejects broken or foreign saves', () => {
    const state = startedZoo();
    expect(parseSave({ format: 1 }, theme).ok).toBe(false);
    expect(parseSave(undefined, theme).ok).toBe(false);
    const foreign = { ...createSave(state, theme, 1), themeId: 'castle' };
    expect(parseSave(foreign, theme)).toMatchObject({ ok: false });
    const unknownAnimal = createSave(
      {
        ...state,
        agents: [...state.agents, { uid: 'a99', defId: 'drache', homeUid: null, stats: {} }],
      },
      theme,
      1,
    );
    expect(parseSave(unknownAnimal, theme)).toEqual({
      ok: false,
      error: 'save refers to unknown content: drache',
    });
  });
});

describe('the zoo day', () => {
  it('reports what needs doing in German and offers matching care orders', () => {
    const s = startedZoo();
    const needy: GameState = {
      ...s,
      agents: s.agents.map((a) =>
        a.homeUid === 's1' ? { ...a, stats: { ...a.stats, hunger: 80, thirst: 70 } } : a,
      ),
      structures: s.structures.map((x) => (x.uid === 's2' ? { ...x, condition: 50 } : x)),
    };
    const lines = briefingLines(needy, theme).map((l) => l.text);
    expect(lines).toContain('Die Löwen sind hungrig.');
    expect(lines).toContain('Die Löwen haben Durst.');
    expect(lines).toContain('Das Gehege der Affen ist schmutzig.');
    const orders = commandOptions(needy, theme, 'B1').map((o) => `${o.action.type}:${o.homeUid}`);
    expect(orders).toContain('care:s1');
    expect(orders).toContain('feed:s1');
    expect(lines.every((l) => !l.includes('{'))).toBe(true);
    expect(briefingLines(startedZoo(), theme).length).toBeGreaterThan(0);
  });

  it('renders every care and hire order as a grammatical sentence', () => {
    // care orders are only offered when the animals need them
    const started = startedZoo();
    const s: GameState = {
      ...started,
      agents: started.agents.map((a) => ({
        ...a,
        stats: { ...a.stats, thirst: 70, health: 50, stress: 60 },
      })),
      structures: started.structures.map((x) => ({ ...x, condition: 50 })),
    };
    const say = (templateId: string, target: string): string => {
      const option = commandOption(s, theme, templateId, target);
      const template = theme.pack.commands.find((c) => c.id === templateId);
      if (!option || !template) throw new Error(`no ${templateId} for ${target}`);
      return renderTarget(theme, template.text.de ?? '', option.bindings);
    };
    expect(say('water-bring', 'loewe')).toBe('Bring den Löwen frisches Wasser!');
    expect(say('clean-tidy', 'affe')).toBe('Räum das Gehege der Affen auf!');
    expect(say('vet-call', 'loewe')).toBe('Ruf bitte den Tierarzt für die Löwen!');
    expect(say('calm-close', 'affe')).toBe('Schließ das Gehege, damit sich die Affen beruhigen!');
    expect(say('hire-keeper', 'tierpfleger')).toBe('Stell bitte einen Tierpfleger ein!');
    expect(commandOption(s, theme, 'hire-keeper', 'tierpfleger')?.action).toMatchObject({
      type: 'addAgent',
      agent: 'tierpfleger',
    });
  });

  it('sets a German goal letter for the day', () => {
    const s = ok(applyAction(startedZoo(), { type: 'planDay' }, ctx));
    const goal = goalView(s, theme);
    expect(goal?.text).toMatch(/^[A-ZÄÖÜ].*\.$/);
    expect(goal?.text).not.toContain('{');
  });

  it('asks the way and expects a dative preposition phrase that matches the map', () => {
    const question = { uid: 'q1', structureUid: 's2', askedTick: 0, expiresTick: 12 };
    const s: GameState = { ...startedZoo(), questions: [question] };
    const view = questionView(s, theme, question);
    if (!view) throw new Error('no question');
    expect(view.ask.text).toBe('Entschuldigung, wo sind die Affen?');
    const where = { left: 'links neben', right: 'rechts neben', behind: 'hinter', front: 'vor' }[
      view.relation
    ];
    const answer = renderTarget(theme, view.answerTemplate, view.bindings);
    // the nearest landmark: a home is named by its residents (genitive)
    const ref = view.refUid === 's1' ? 'dem Gehege der Löwen' : 'dem Futterstand';
    expect(answer).toBe(`Die Affen sind ${where} ${ref}.`);
    expect(view.wrongWords.length).toBeGreaterThan(0);
  });

  it('practises the words a locked thing needs, and says what still locks it', async () => {
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
      seed: 3,
    });
    const locks = game.locksOf('structure', 'kiosk');
    const words = locks[0]?.conditions.flatMap((c) =>
      c.condition.kind === 'words' ? c.condition.items : [],
    );
    expect(words).toContain('kiosk');
    expect(locks[0]?.conditions.map((c) => c.condition.kind)).toEqual(['words', 'rating']);
    const plans = game.academySession(10, words);
    expect(plans).toHaveLength(10);
    const asked = plans.slice(0, words?.length).map((p) => p.exercise.itemIds[0]);
    expect(new Set(asked)).toEqual(new Set(words));
    expect(game.locksOf('structure', 'gehege')).toEqual([]);
  });

  it('turns a fitting event reaction into a German reply to say', async () => {
    const s = startedZoo();
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
      state: {
        ...s,
        events: [
          {
            uid: 'e1',
            templateId: 'animals-want-food',
            bindings: { animal: 'loewe' as ItemId, food: 'fleisch' as ItemId },
            raisedTick: s.tick,
            expiresTick: s.tick + 12,
            status: 'open',
          },
        ],
      },
    });
    const open = game.openEvents()[0];
    expect(open?.instance.reactions.map((r) => r.targetLabel)).toContain(
      'Gib den Löwen mehr Fleisch',
    );
    const chosen = await game.chooseReaction('e1', 'give', 2000);
    expect(chosen.reply).toBeDefined();
    if (!chosen.reply) return;
    const words = chosen.reply.solution.tokens.map((t) => t.text);
    const done = await game.completeReaction('e1', 'give', chosen.reply, words, 3000);
    expect(done.submission.grade.severity).toBe('none');
    expect(done.action.ok).toBe(true);
  });
});

describe('Game with the zoo pack', () => {
  it('plans a minigame for every structure and animal', async () => {
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
    });
    for (const def of [...theme.pack.structures, ...theme.pack.agents]) {
      expect(game.planMinigame(def.itemId), def.id).toBeDefined();
    }
    expect(game.academySession(10)).toHaveLength(10);
  });
});

describe('building the zoo', () => {
  const fresh = (): GameState => initializeUnlocks(createInitialState(theme, 2), ctx);

  it('draws enclosures to size: cost and capacity follow the area', () => {
    const s0 = fresh();
    const big = ok(
      applyAction(s0, { type: 'build', structure: 'gehege', x: 0, y: 0, w: 8, h: 6 }, ctx),
    );
    expect((s0.resources.geld ?? 0) - (big.resources.geld ?? 0)).toBe(6000);
    const home = big.structures[0];
    if (!home) throw new Error('not built');
    expect(capacityOf(theme, home)).toBe(12);
    expect(sizeOf(theme, home)).toEqual({ w: 8, h: 6 });
    expect(
      applyAction(s0, { type: 'build', structure: 'gehege', x: 0, y: 0, w: 2, h: 9 }, ctx),
    ).toEqual({
      ok: false,
      error: 'badSize',
    });
    // fixed-size buildings keep their size
    expect(
      applyAction(s0, { type: 'build', structure: 'kiosk', x: 0, y: 0, w: 3, h: 3 }, ctx).ok,
    ).toBe(false);
  });

  it('paints ground cell by cell, paying only for changed cells', () => {
    let s = ok(
      applyAction(fresh(), { type: 'build', structure: 'gehege', x: 2, y: 2, w: 3, h: 3 }, ctx),
    );
    expect(groundShares(theme, s.structures[0] ?? never())).toEqual({ gras: 1 });
    const before = s.resources.geld ?? 0;
    s = ok(
      applyAction(
        s,
        {
          type: 'paint',
          uid: 's1',
          terrain: 'wasser',
          cells: [
            { x: 2, y: 2 },
            { x: 3, y: 2 },
            { x: 3, y: 2 },
          ],
        },
        ctx,
      ),
    );
    expect(before - (s.resources.geld ?? 0)).toBe(80);
    expect(groundShares(theme, s.structures[0] ?? never()).wasser).toBeCloseTo(2 / 9);
    expect(
      applyAction(s, { type: 'paint', uid: 's1', terrain: 'sand', cells: [{ x: 9, y: 9 }] }, ctx),
    ).toEqual({
      ok: false,
      error: 'blocked',
    });
  });

  it('puts furnishings into free cells of an enclosure and takes them out', () => {
    let s = ok(applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx));
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'baum', x: 1, y: 1 }, ctx));
    expect(s.structures[0]?.items).toEqual([{ defId: 'baum', x: 1, y: 1 }]);
    expect(applyAction(s, { type: 'furnish', uid: 's1', item: 'felsen', x: 1, y: 1 }, ctx).ok).toBe(
      false,
    );
    expect(applyAction(s, { type: 'furnish', uid: 's1', item: 'felsen', x: 5, y: 5 }, ctx).ok).toBe(
      false,
    );
    s = ok(applyAction(s, { type: 'unfurnish', uid: 's1', x: 1, y: 1 }, ctx));
    expect(s.structures[0]?.items).toEqual([]);
  });

  it('counts what a path connects to the entrance as reachable', () => {
    const { mapWidth, mapHeight } = { mapWidth: 30, mapHeight: 20 };
    const ex = mapWidth / 2;
    let s = ok(
      applyAction(
        fresh(),
        { type: 'build', structure: 'gehege', x: ex - 2, y: mapHeight - 8 },
        ctx,
      ),
    );
    expect(reachable(s, theme).has('s1')).toBe(false);
    // a path from the entrance up to the enclosure (which ends at y = mapHeight - 5)
    for (let y = mapHeight - 1; y >= mapHeight - 4; y--) {
      s = ok(applyAction(s, { type: 'build', structure: 'weg', x: ex, y }, ctx));
    }
    expect(reachable(s, theme).has('s1')).toBe(true);
    expect(entranceCells(theme)).toContainEqual({ x: ex, y: mapHeight - 1 });
  });

  it('builds nothing when the word was not understood', () => {
    const wrong = { score: 0, severity: 'major' } as const;
    const s0 = fresh();
    expect(
      applyAction(s0, { type: 'build', structure: 'gehege', x: 0, y: 0, language: wrong }, ctx),
    ).toEqual({ ok: false, error: 'misunderstood' });
    const s = ok(applyAction(s0, { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx));
    for (const a of [
      { type: 'addAgent', agent: 'affe', homeUid: 's1', language: wrong },
      { type: 'furnish', uid: 's1', item: 'baum', x: 1, y: 1, language: wrong },
      { type: 'paint', uid: 's1', terrain: 'sand', cells: [{ x: 1, y: 1 }], language: wrong },
    ] satisfies GameAction[]) {
      expect(applyAction(s, a, ctx)).toEqual({ ok: false, error: 'misunderstood' });
    }
    // a small slip still builds
    const minor = { score: 0.6, severity: 'minor' } as const;
    expect(
      applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: 's1', language: minor }, ctx).ok,
    ).toBe(true);
  });

  it('moves and resizes structures, keeping ground and furnishings in place', () => {
    const rich = fresh();
    rich.resources.geld = 1_000_000;
    let s = ok(
      applyAction(rich, { type: 'build', structure: 'gehege', x: 0, y: 0, w: 4, h: 4 }, ctx),
    );
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'baum', x: 3, y: 3 }, ctx));
    s = ok(
      applyAction(s, { type: 'paint', uid: 's1', terrain: 'sand', cells: [{ x: 0, y: 0 }] }, ctx),
    );
    // a plain move costs a share of the building cost and keeps the layout
    const before = s.resources.geld ?? 0;
    s = ok(applyAction(s, { type: 'move', uid: 's1', x: 5, y: 2 }, ctx));
    const moved = s.structures[0] ?? never();
    expect([moved.x, moved.y]).toEqual([5, 2]);
    expect(moved.items).toEqual([{ defId: 'baum', x: 3, y: 3 }]);
    expect(groundOf(theme, moved)[0]).toBe('sand');
    expect(before - (s.resources.geld ?? 0)).toBeGreaterThan(0);
    // growing to the left: the tree and the sand stay where they are on the map
    s = ok(applyAction(s, { type: 'move', uid: 's1', x: 4, y: 2, w: 5, h: 4 }, ctx));
    const grown = s.structures[0] ?? never();
    expect(grown.items).toEqual([{ defId: 'baum', x: 4, y: 3 }]);
    expect(groundOf(theme, grown)[1]).toBe('sand');
    // shrinking drops what falls outside
    s = ok(applyAction(s, { type: 'move', uid: 's1', x: 4, y: 2, w: 3, h: 3 }, ctx));
    expect(s.structures[0]?.items).toEqual([]);
    // can't overlap another structure, can't shrink below the residents
    s = ok(applyAction(s, { type: 'build', structure: 'futterstand', x: 0, y: 10 }, ctx));
    expect(applyAction(s, { type: 'move', uid: 's1', x: 0, y: 9 }, ctx)).toEqual({
      ok: false,
      error: 'blocked',
    });
    s = ok(applyAction(s, { type: 'move', uid: 's1', x: 4, y: 2, w: 8, h: 8 }, ctx));
    const full = capacityOf(theme, s.structures[0] ?? never());
    for (let i = 0; i < full; i++) {
      s = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: 's1' }, ctx));
    }
    expect(applyAction(s, { type: 'move', uid: 's1', x: 4, y: 2, w: 3, h: 3 }, ctx)).toEqual({
      ok: false,
      error: 'homeFull',
    });
  });

  it('moves a furnishing to another free cell', () => {
    let s = ok(applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx));
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'baum', x: 1, y: 1 }, ctx));
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'felsen', x: 2, y: 2 }, ctx));
    const to = (x: number, y: number): GameAction => ({
      type: 'moveItem',
      uid: 's1',
      from: { x: 1, y: 1 },
      to: { x, y },
    });
    expect(applyAction(s, to(2, 2), ctx).ok).toBe(false);
    expect(applyAction(s, to(9, 9), ctx).ok).toBe(false);
    s = ok(applyAction(s, to(0, 3), ctx));
    expect(s.structures[0]?.items).toContainEqual({ defId: 'baum', x: 0, y: 3 });
  });

  it('finds the walk from the entrance along the paths', () => {
    const ex = 15;
    let s = ok(applyAction(fresh(), { type: 'build', structure: 'gehege', x: ex - 2, y: 13 }, ctx));
    expect(routeTo(s, theme, 's1')).toBeUndefined();
    for (let y = 19; y >= 17; y--) {
      s = ok(applyAction(s, { type: 'build', structure: 'weg', x: ex, y }, ctx));
    }
    expect(routeTo(s, theme, 's1')).toEqual([
      { x: ex, y: 19 },
      { x: ex, y: 18 },
      { x: ex, y: 17 },
    ]);
  });

  it('asks a preposition question when furnishing with a new word', async () => {
    let s = ok(applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx));
    s = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: 's1' }, ctx));
    const game = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
      state: s,
    });
    const plan = game.planPlacement('baum', 's1');
    expect(plan?.exercise.typeId).toBe('gap-fill');
    const empty = await Game.create({
      theme,
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log: new InMemoryAnswerLog(),
      state: ok(applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx)),
    });
    for (let i = 0; i < 5; i++) {
      const p = empty.planPlacement('teich', 's1');
      const ex = p?.exercise as { solution?: { sentence?: string } } | undefined;
      expect(ex?.solution?.sentence).toMatch(/Gehege/);
      expect(ex?.solution?.sentence).not.toMatch(/Affen|Löwen/);
    }
  });
});

function never(): never {
  throw new Error('missing');
}

describe('needs and progress', () => {
  const fresh = (): GameState => {
    const s = initializeUnlocks(createInitialState(theme, 4), ctx);
    return { ...s, resources: { ...s.resources, geld: 30000 } };
  };
  const lions = (): GameState => {
    let s = ok(applyAction(fresh(), { type: 'build', structure: 'gehege', x: 0, y: 0 }, ctx));
    s = ok(applyAction(s, { type: 'addAgent', agent: 'loewe', homeUid: 's1' }, ctx));
    return ok(applyAction(s, { type: 'addAgent', agent: 'loewe', homeUid: 's1' }, ctx));
  };
  const home = (s: GameState) => s.structures[0] ?? never();

  it('scores a habitat by space, ground and furnishings', () => {
    let s = lions();
    const bare = habitatScore(s, theme, home(s));
    expect(bare).toMatchObject({ space: 1, ground: 0.5, furnishings: 0 });
    expect(bare?.missingGround.map((g) => g.id)).toEqual(['sand']);
    expect(bare?.missingItems.map((g) => g.id)).toEqual(['felsen', 'baum']);
    const row = (y: number) => [0, 1, 2, 3].map((x) => ({ x, y }));
    s = ok(
      applyAction(
        s,
        { type: 'paint', uid: 's1', terrain: 'sand', cells: [...row(0), ...row(1)] },
        ctx,
      ),
    );
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'felsen', x: 0, y: 0 }, ctx));
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'baum', x: 3, y: 3 }, ctx));
    expect(habitatScore(s, theme, home(s))?.score).toBe(1);
    // the animals end up happier in the good enclosure
    const day = (state: GameState) => ok(applyAction(state, { type: 'advance', ticks: 24 }, ctx));
    const happy = (state: GameState) => state.agents[0]?.stats.happiness ?? 0;
    expect(happy(day(s))).toBeGreaterThan(happy(day(lions())));
  });

  it('rates the zoo in stars; a new best and known words unlock buildings', () => {
    const s0 = fresh();
    expect(zooRating(s0, theme).stars).toBe(1);
    let s = lions();
    s = { ...s, resources: { ...s.resources, geld: 50000, zufriedenheit: 90 } };
    s = ok(applyAction(s, { type: 'build', structure: 'gehege', x: 5, y: 0 }, ctx));
    s = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: s.structures[1]?.uid }, ctx));
    s = ok(applyAction(s, { type: 'build', structure: 'gehege', x: 10, y: 0 }, ctx));
    s = ok(
      applyAction(s, { type: 'addAgent', agent: 'zebra', homeUid: s.structures[2]?.uid }, ctx),
    );
    // Two stars alone don't open the café: its words must be known too.
    const r = applyAction(s, { type: 'advance', ticks: 24 }, ctx);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.stars).toBeGreaterThanOrEqual(2);
    expect(r.events).toContainEqual({ type: 'rated', stars: r.state.stars, best: true });
    expect(r.state.unlocked.structures).not.toContain('cafe');
    const learned: SimContext = { ...ctx, wordMastery: () => 0.5 };
    const later = ok(applyAction(r.state, { type: 'advance', ticks: 1 }, learned));
    expect(later.unlocked.structures).toContain('cafe');
  });

  it('sets a habitat goal for a poor enclosure and completes it once improved', () => {
    let s = lions();
    s = ok(applyAction(s, { type: 'planDay' }, ctx));
    // force the habitat goal for the lions
    s = {
      ...s,
      goal: {
        templateId: 'better-home',
        bindings: { target: 'loewe' as ItemId },
        subject: 'loewe',
        day: 0,
        progress: 0,
        required: 1,
        done: false,
      },
    };
    expect(goalView(s, theme)?.text).toBe(
      'Die Löwen fühlen sich nicht wohl. Bitte machen Sie ihr Gehege schöner, damit sie glücklich sind.',
    );
    const row = (y: number) => [0, 1, 2, 3].map((x) => ({ x, y }));
    s = ok(
      applyAction(
        s,
        { type: 'paint', uid: 's1', terrain: 'sand', cells: [...row(0), ...row(1)] },
        ctx,
      ),
    );
    // sand fixes the ground (score 2/3); one of the two furnishings lifts it past 0.8
    expect(s.goal?.done).toBe(false);
    s = ok(applyAction(s, { type: 'furnish', uid: 's1', item: 'felsen', x: 0, y: 0 }, ctx));
    expect(s.goal?.done).toBe(true);
  });
});
