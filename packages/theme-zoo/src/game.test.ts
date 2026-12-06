import {
  applyAction,
  bindTemplate,
  createInitialState,
  createRng,
  createSave,
  InMemorySaveRepository,
  parseSave,
  findFreeSpot,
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
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();
const ctx: SimContext = {
  theme,
  vocabMastery: () => 0,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function startedZoo(): GameState {
  let s = initializeUnlocks(createInitialState(theme, 11), ctx);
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
