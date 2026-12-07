import { describe, expect, it } from 'vitest';
import { itemId, type ItemId } from '../language/ids.js';
import { InMemoryAnswerLog } from '../learner/answer-log.js';
import { ManualClock } from '../shared/clock.js';
import { createRng } from '../shared/rng.js';
import { T0 } from '../testing/records.js';
import { TOY_ITEMS, toyProfile } from '../testing/toy-language.js';
import { loadTheme, type LoadedTheme } from '../theme/loaded-theme.js';
import type { ThemePackInput } from '../theme/theme-pack.js';
import { balanceOf } from './balance.js';
import { bindTemplate, raiseEvent, triggerEligible } from './events.js';
import { Game } from './game.js';
import { findFreeSpot } from './layout.js';
import { FAILED_OUTCOME, minigameDifficulty, minigameTimeLimit } from './minigame.js';
import {
  applyAction,
  applyCommand,
  initializeUnlocks,
  interruptionOpen,
  landmarks,
  workCapacity,
  type ActionResult,
  type SimContext,
} from './rules.js';
import { createInitialState, GameStateSchema, type GameAction, type GameState } from './state.js';

function pack(): ThemePackInput {
  return {
    id: 'toy',
    version: '1.0.0',
    name: { en: 'Toy' },
    languages: { target: 'xx', base: 'en' },
    items: [...TOY_ITEMS],
    vocabSets: [
      { id: 'animals', name: { en: 'Animals' }, itemIds: ['kato', 'hundo'] },
      { id: 'moods', name: { en: 'Moods' }, itemIds: ['rapida'] },
    ],
    resources: [
      { id: 'mono', itemId: 'mela', role: 'money', initial: 1000, min: 0 },
      { id: 'mangxo', itemId: 'burgo', role: 'food', initial: 50, min: 0 },
      { id: 'gxojo', itemId: 'kastelo', role: 'satisfaction', initial: 50, min: 0, max: 100 },
    ],
    structures: [
      {
        id: 'pordo',
        itemId: 'tor',
        category: 'habitat',
        size: { w: 2, h: 2 },
        cost: { mono: 100 },
        upkeep: { mono: 5 },
        capacity: 2,
        sprite: 'box',
        stats: {},
      },
      {
        id: 'butiko',
        itemId: 'katino',
        category: 'shop',
        size: { w: 1, h: 1 },
        cost: { mono: 50 },
        upkeep: {},
        sprite: 'box',
        stats: { incomePerVisitor: 2, satisfaction: 1, feedAssist: 1 },
      },
    ],
    agents: [
      {
        id: 'kato',
        itemId: 'kato',
        role: 'animal',
        cost: { mono: 50 },
        upkeep: { mangxo: 3 },
        housedIn: ['pordo'],
        consumes: ['mela'],
        sprite: 'dot',
        stats: { appeal: 8 },
      },
      {
        id: 'hundo',
        itemId: 'hundo',
        role: 'animal',
        cost: { mono: 50 },
        upkeep: { mangxo: 3 },
        housedIn: ['pordo'],
        consumes: [],
        sprite: 'dot',
        stats: { appeal: 8 },
      },
      {
        id: 'sxafo',
        itemId: 'sxafo',
        role: 'staff',
        cost: {},
        upkeep: { mono: 10 },
        housedIn: [],
        consumes: [],
        sprite: 'dot',
        stats: { carePerDay: 2 },
      },
    ],
    descriptors: [{ itemId: 'rapida', stat: 'hunger', min: 60 }],
    eventTemplates: [
      {
        id: 'fast',
        trigger: 'agent.mood',
        weight: 1,
        cefr: 'A1',
        text: { xx: '{^animal} estas {mood}!', en: 'The {animal} is {mood}!' },
        slots: { animal: { set: 'animals' }, mood: { set: 'moods' } },
        reactions: [
          {
            id: 'feed',
            label: { en: 'Feed the {animal}' },
            appropriate: { slot: 'mood', items: ['rapida'] },
            effects: [{ target: 'slot:animal.hunger', op: 'add', value: -50 }],
          },
          {
            id: 'sell',
            label: { en: 'Sell them' },
            appropriate: false,
            effects: [{ target: 'resource:mono', op: 'add', value: 50 }],
          },
        ],
      },
      {
        id: 'broke',
        trigger: 'resource.low.mono',
        weight: 1,
        cefr: 'A1',
        text: { xx: 'Mono!', en: 'Money!' },
        slots: {},
        reactions: [{ id: 'ok', label: { en: 'OK' }, appropriate: true, effects: [] }],
      },
    ],
    unlockRules: [
      {
        id: 'dogs',
        unlocks: [{ kind: 'agent', id: 'hundo' }],
        requires: [{ kind: 'structureCount', structure: 'pordo', min: 2 }],
      },
    ],
    assets: {
      box: { kind: 'shape', shape: 'square', color: '#336699' },
      dot: { kind: 'shape', shape: 'circle', color: '#aa0000' },
    },
    balancing: {
      'map.width': 6,
      'map.height': 4,
      'event.chancePerDay': 0,
      'resource.lowThreshold.mono': 100,
      'resource.price.mangxo': 2,
      'agent.sicknessChancePerDay': 0,
    },
  };
}

function theme(overrides: Partial<ThemePackInput> = {}): LoadedTheme {
  const r = loadTheme({ ...pack(), ...overrides }, toyProfile);
  if (!r.ok) throw new Error(r.issues.join('\n'));
  return r.theme;
}

const firstChoice = (candidates: readonly ItemId[]): ItemId => {
  const first = [...candidates].sort()[0];
  if (first === undefined) throw new Error('no candidates');
  return first;
};

function ctx(t = theme()): SimContext {
  return { theme: t, vocabMastery: () => 0, chooseItem: firstChoice };
}

function start(c = ctx()): GameState {
  return initializeUnlocks(createInitialState(c.theme, 42), c);
}

function ok(result: ActionResult): Extract<ActionResult, { ok: true }> {
  if (!result.ok) throw new Error(`action failed: ${result.error}`);
  return result;
}

function run(state: GameState, actions: GameAction[], c = ctx()): GameState {
  return actions.reduce((s, a) => ok(applyAction(s, a, c)).state, state);
}

const zoo = (c = ctx()): GameState =>
  run(start(c), [
    { type: 'build', structure: 'pordo', x: 0, y: 0 },
    { type: 'addAgent', agent: 'kato', homeUid: 's1' },
  ]);

describe('applyAction', () => {
  it('starts with pack resources and the ungated entities unlocked', () => {
    const s = start();
    expect(s.resources).toEqual({ mono: 1000, mangxo: 50, gxojo: 50 });
    expect(s.unlocked.agents).toEqual(['kato', 'sxafo']);
    expect(GameStateSchema.safeParse(s).success).toBe(true);
  });

  it('builds, charges the cost and scales quality by the minigame score', () => {
    const s0 = start();
    const r = ok(
      applyAction(
        s0,
        { type: 'build', structure: 'pordo', x: 1, y: 1, language: { score: 1, severity: 'none' } },
        ctx(),
      ),
    );
    expect(r.state.resources.mono).toBe(900);
    expect(r.state.structures[0]).toMatchObject({ defId: 'pordo', quality: 1.2, x: 1, y: 1 });
    expect(r.events).toContainEqual({ type: 'built', uid: 's1', defId: 'pordo', quality: 1.2 });
    expect(s0.structures).toHaveLength(0); // input untouched
  });

  it('rejects blocked, off-map, unknown and unaffordable builds', () => {
    const s = run(start(), [{ type: 'build', structure: 'pordo', x: 0, y: 0 }]);
    const c = ctx();
    expect(applyAction(s, { type: 'build', structure: 'pordo', x: 1, y: 1 }, c)).toEqual({
      ok: false,
      error: 'blocked',
    });
    expect(applyAction(s, { type: 'build', structure: 'pordo', x: 5, y: 0 }, c)).toMatchObject({
      error: 'blocked',
    });
    expect(applyAction(s, { type: 'build', structure: 'nope', x: 3, y: 0 }, c)).toMatchObject({
      error: 'unknown',
    });
    const poor = { ...s, resources: { ...s.resources, mono: 10 } };
    expect(applyAction(poor, { type: 'build', structure: 'pordo', x: 3, y: 0 }, c)).toMatchObject({
      error: 'cannotAfford',
    });
  });

  it('finds free spots', () => {
    const t = theme();
    const s = run(start(), [{ type: 'build', structure: 'pordo', x: 0, y: 0 }]);
    expect(findFreeSpot(s, t, 'pordo')).toEqual({ x: 2, y: 0 });
  });

  it('houses agents only in suitable, non-full, single-species homes', () => {
    const c = ctx();
    let s = zoo(c);
    expect(applyAction(s, { type: 'addAgent', agent: 'kato' }, c)).toMatchObject({
      error: 'noHome',
    });
    s = run(s, [{ type: 'addAgent', agent: 'kato', homeUid: 's1' }], c);
    expect(applyAction(s, { type: 'addAgent', agent: 'kato', homeUid: 's1' }, c)).toMatchObject({
      error: 'homeFull',
    });
    expect(applyAction(s, { type: 'demolish', uid: 's1' }, c)).toMatchObject({
      error: 'occupied',
    });
  });

  it('keeps gated agents locked until their rule is met, then reports the unlock once', () => {
    const c = ctx();
    const s = start(c);
    expect(applyAction(s, { type: 'addAgent', agent: 'hundo', homeUid: 's1' }, c)).toMatchObject({
      error: 'locked',
    });
    const one = ok(applyAction(s, { type: 'build', structure: 'pordo', x: 0, y: 0 }, c));
    expect(one.events.some((e) => e.type === 'unlocked')).toBe(false);
    const two = ok(applyAction(one.state, { type: 'build', structure: 'pordo', x: 2, y: 0 }, c));
    expect(two.events).toContainEqual({ type: 'unlocked', kind: 'agent', id: 'hundo' });
    // demolishing doesn't take the unlock away
    const three = ok(applyAction(two.state, { type: 'demolish', uid: 's2' }, c));
    expect(three.state.unlocked.agents).toContain('hundo');
    expect(
      applyAction(three.state, { type: 'addAgent', agent: 'hundo', homeUid: 's1' }, c).ok,
    ).toBe(true);
  });

  it('feeds residents from the food resource', () => {
    const c = ctx();
    const s = run(zoo(c), [{ type: 'advance', ticks: 12 }], c);
    expect(s.agents[0]?.stats.hunger).toBeGreaterThan(20);
    const fed = ok(applyAction(s, { type: 'feed', homeUid: 's1' }, c));
    expect(fed.state.agents[0]?.stats.hunger).toBe(0);
    expect(fed.state.resources.mangxo).toBe(47);
  });

  it('buys resources at the pack price', () => {
    const r = ok(applyAction(start(), { type: 'buy', resource: 'mangxo', amount: 10 }, ctx()));
    expect(r.state.resources).toMatchObject({ mono: 980, mangxo: 60 });
    expect(
      applyAction(start(), { type: 'buy', resource: 'gxojo', amount: 1 }, ctx()),
    ).toMatchObject({ error: 'unknown' });
  });
});

describe('time', () => {
  it('ends a day with visitors, income, upkeep and a report', () => {
    const c = ctx();
    const r = ok(applyAction(zoo(c), { type: 'advance', ticks: 24 }, c));
    const day = r.events.find((e) => e.type === 'dayEnded');
    expect(day).toMatchObject({ type: 'dayEnded', day: 1, expenses: 5 });
    expect(r.state.history[0]?.visitors).toBeGreaterThan(0);
    expect(r.state.history).toHaveLength(1);
    expect(r.state.tick).toBe(24);
  });

  it('has no visitors without animals', () => {
    const r = ok(applyAction(start(), { type: 'advance', ticks: 24 }, ctx()));
    expect(r.state.history[0]?.visitors).toBe(0);
  });

  it('is deterministic for the same state and actions', () => {
    const c = ctx(theme({ balancing: { ...pack().balancing, 'event.chancePerDay': 5 } }));
    const a = run(zoo(c), [{ type: 'advance', ticks: 100 }], c);
    const b = run(zoo(c), [{ type: 'advance', ticks: 100 }], c);
    expect(a).toEqual(b);
    expect(GameStateSchema.safeParse(a).success).toBe(true);
  });

  it('feeds nobody automatically; a feeding structure only slows hunger', () => {
    const c = ctx();
    let s = run(zoo(c), [{ type: 'addAgent', agent: 'sxafo' }], c);
    s = run(s, [{ type: 'advance', ticks: 48 }], c);
    const plain = s.agents[0]?.stats.hunger ?? 0;
    expect(plain).toBeGreaterThan(50);
    let t = run(
      zoo(c),
      [
        { type: 'addAgent', agent: 'sxafo' },
        { type: 'build', structure: 'butiko', x: 5, y: 3 },
      ],
      c,
    );
    t = run(t, [{ type: 'advance', ticks: 48 }], c);
    const assisted = t.agents[0]?.stats.hunger ?? 0;
    expect(assisted).toBeGreaterThan(0);
    expect(assisted).toBeLessThan(plain);
  });
});

describe('keepers and care', () => {
  it('limits the work per day to the base plus what staff can do', () => {
    const c = ctx();
    let s = zoo(c);
    expect(workCapacity(s, c.theme)).toBe(3);
    for (let i = 0; i < 3; i++) s = run(s, [{ type: 'feed', homeUid: 's1' }], c);
    expect(applyAction(s, { type: 'feed', homeUid: 's1' }, c)).toEqual({
      ok: false,
      error: 'noStaff',
    });
    s = run(s, [{ type: 'addAgent', agent: 'sxafo' }], c);
    expect(workCapacity(s, c.theme)).toBe(5);
    expect(applyAction(s, { type: 'feed', homeUid: 's1' }, c).ok).toBe(true);
    // a new day brings fresh working time
    s = run(s, [{ type: 'advance', ticks: 24 }], c);
    expect(s.workToday).toBe(0);
  });

  it('waters, cleans and calls the vet only when told to', () => {
    const c = ctx();
    let s = run(zoo(c), [{ type: 'advance', ticks: 30 }], c);
    const home = s.structures[0];
    expect(s.agents[0]?.stats.thirst).toBeGreaterThan(20);
    expect(home?.condition).toBeLessThan(100);
    s = run(
      s,
      [
        { type: 'care', homeUid: 's1', kind: 'water' },
        { type: 'care', homeUid: 's1', kind: 'clean' },
      ],
      c,
    );
    expect(s.agents[0]?.stats.thirst).toBe(0);
    expect(s.structures[0]?.condition).toBe(100);
    const before = s.resources.mono ?? 0;
    const vet = ok(applyAction(s, { type: 'care', homeUid: 's1', kind: 'vet' }, c));
    expect(vet.state.resources.mono).toBe(before - 300);
    expect(vet.events).toContainEqual({ type: 'cared', homeUid: 's1', kind: 'vet', agents: 1 });
  });

  it('turns a practised order into a morning routine', () => {
    const c = ctx();
    let s = run(zoo(c), [{ type: 'addAgent', agent: 'sxafo' }], c);
    const routine: GameAction = { type: 'setRoutine', homeUid: 's1', kind: 'feed' };
    expect(applyAction(s, routine, c)).toEqual({ ok: false, error: 'notReady' });
    const perfect = { score: 1, severity: 'none' } as const;
    const feed: GameAction = { type: 'feed', homeUid: 's1' };
    for (let i = 0; i < 2; i++) s = ok(applyCommand(s, feed, perfect, c)).state;
    // a slip doesn't count as practice
    s = ok(applyCommand(s, feed, { score: 0.6, severity: 'minor' }, c)).state;
    expect(s.practice.feed).toBe(2);
    s = ok(applyCommand(s, feed, perfect, c)).state;
    s = run(s, [routine], c);
    expect(s.routines).toEqual([{ homeUid: 's1', kind: 'feed' }]);

    // Next dawn the keepers feed without being told, using a job of the day.
    const dawn = ok(applyAction(s, { type: 'advance', ticks: 24 - (s.tick % 24) }, c));
    expect(dawn.events).toContainEqual({ type: 'routinesDone', done: 1, skipped: [] });
    expect(dawn.state.agents[0]?.stats.hunger).toBe(0);
    expect(dawn.state.workToday).toBe(1);

    const dropped = run(dawn.state, [{ type: 'dropRoutine', homeUid: 's1', kind: 'feed' }], c);
    expect(dropped.routines).toEqual([]);
  });

  it('skips routines the keepers have no time for', () => {
    const c = ctx();
    let s = zoo(c);
    s = { ...s, practice: { feed: 3, water: 3, clean: 3 } };
    s = run(
      s,
      [
        { type: 'build', structure: 'pordo', x: 2, y: 0 },
        { type: 'addAgent', agent: 'kato', homeUid: 's3' },
        ...(['feed', 'water', 'clean'] as const).flatMap((kind): GameAction[] => [
          { type: 'setRoutine', homeUid: 's1', kind },
          { type: 'setRoutine', homeUid: 's3', kind },
        ]),
      ],
      c,
    );
    const dawn = ok(applyAction(s, { type: 'advance', ticks: 24 }, c));
    const done = dawn.events.find((e) => e.type === 'routinesDone');
    expect(done).toMatchObject({ done: 3 });
    expect(done?.type === 'routinesDone' && done.skipped.map((x) => x.error)).toEqual([
      'noStaff',
      'noStaff',
      'noStaff',
    ]);
  });
});

describe('one thing at a time', () => {
  it('raises no new event or question while one is waiting', () => {
    const c = ctx(
      theme({
        balancing: {
          ...pack().balancing,
          'event.chancePerDay': 24,
          'question.chancePerDay': 24,
        },
      }),
    );
    const s = run(zoo(c), [{ type: 'advance', ticks: 48 }], c);
    const open = s.events.filter((e) => e.status === 'open').length + s.questions.length;
    expect(open).toBe(1);
    expect(interruptionOpen(s)).toBe(true);
  });
});

describe('daily goals and visitor questions', () => {
  const goals: ThemePackInput['goals'] = [
    {
      id: 'orders',
      kind: 'orders',
      count: 1,
      reward: { mono: 100 },
      cefr: 'A1',
      text: { xx: 'Ordonu!', en: 'Give an order!' },
    },
  ];

  it('sets a goal for the day, counts understood orders and pays the reward once', () => {
    const c = ctx(theme({ goals }));
    const planned = ok(applyAction(start(c), { type: 'planDay' }, c));
    expect(planned.events).toContainEqual({ type: 'goalSet', templateId: 'orders' });
    expect(planned.state.goal).toMatchObject({ templateId: 'orders', progress: 0, required: 1 });
    const order: GameAction = { type: 'build', structure: 'pordo', x: 0, y: 0 };
    const r = ok(applyCommand(planned.state, order, { score: 1, severity: 'none' }, c));
    expect(r.events).toContainEqual({
      type: 'goalCompleted',
      templateId: 'orders',
      reward: { mono: 100 },
    });
    expect(r.state.resources.mono).toBe(1000);
    const again = ok(applyCommand(r.state, { ...order, x: 2 }, { score: 1, severity: 'none' }, c));
    expect(again.events.some((e) => e.type === 'goalCompleted')).toBe(false);
  });

  it('misses an unfinished goal at the end of the day', () => {
    const c = ctx(theme({ goals }));
    const s = ok(applyAction(start(c), { type: 'planDay' }, c)).state;
    const r = ok(applyAction(s, { type: 'advance', ticks: 24 }, c));
    expect(r.events).toContainEqual({ type: 'goalMissed', templateId: 'orders' });
    expect(r.state.goal?.day).toBe(1);
  });

  it('rewards right directions and penalises wrong ones', () => {
    const c = ctx();
    const s: GameState = {
      ...zoo(c),
      questions: [
        { uid: 'q1', structureUid: 's1', askedTick: 0, expiresTick: 12 },
        { uid: 'q2', structureUid: 's1', askedTick: 0, expiresTick: 12 },
      ],
    };
    const right = ok(
      applyAction(
        s,
        { type: 'answerQuestion', uid: 'q1', language: { score: 1, severity: 'none' } },
        c,
      ),
    );
    expect(right.state.resources.gxojo).toBe((s.resources.gxojo ?? 0) + 3);
    expect(right.state.today.questions).toBe(1);
    const wrong = ok(
      applyAction(right.state, { type: 'answerQuestion', uid: 'q2', language: FAILED_OUTCOME }, c),
    );
    expect(wrong.events).toContainEqual({ type: 'questionAnswered', uid: 'q2', correct: false });
    expect(wrong.state.resources.gxojo).toBe((s.resources.gxojo ?? 0) + 1);
    expect(wrong.state.questions).toHaveLength(0);
  });

  it('only asks about places a visitor can name unambiguously', () => {
    const c = ctx();
    const s = run(start(c), [
      { type: 'build', structure: 'pordo', x: 0, y: 0 },
      { type: 'addAgent', agent: 'kato', homeUid: 's1' },
      { type: 'build', structure: 'pordo', x: 2, y: 0 },
      { type: 'build', structure: 'pordo', x: 4, y: 0 },
      { type: 'build', structure: 'butiko', x: 0, y: 2 },
    ]);
    // The 2nd and 3rd are both empty "pordo": neither can be named.
    const [lions, , , shop] = s.structures.map((x) => x.uid);
    expect(landmarks(s, c.theme).map((l) => l.uid)).toEqual([lions, shop]);
  });

  it('lets unanswered questions expire with a small penalty', () => {
    const c = ctx();
    const s: GameState = {
      ...zoo(c),
      questions: [{ uid: 'q1', structureUid: 's1', askedTick: 0, expiresTick: 2 }],
    };
    const r = ok(applyAction(s, { type: 'advance', ticks: 3 }, c));
    expect(r.events.some((e) => e.type === 'questionExpired')).toBe(true);
    expect(r.state.questions).toHaveLength(0);
  });
});

describe('events', () => {
  it('binds the subject to a resident and the mood to its actual stats', () => {
    const c = ctx();
    const t = c.theme;
    const template = t.eventTemplate('fast');
    if (!template) throw new Error('missing template');
    const rng = createRng(1);
    const calm = zoo(c);
    expect(bindTemplate(template, calm, t, rng, firstChoice)).toBeNull();
    const hungry = run(calm, [{ type: 'advance', ticks: 40 }], c);
    expect(bindTemplate(template, hungry, t, rng, firstChoice)).toEqual({
      animal: itemId('kato'),
      mood: itemId('rapida'),
    });
    expect(bindTemplate(template, start(c), t, rng, firstChoice)).toBeNull();
  });

  it('checks resource.low.<id> triggers against the pack threshold', () => {
    const t = theme();
    const bal = balanceOf(t.pack);
    const s = start();
    expect(triggerEligible('resource.low.mono', s, t, bal)).toBe(false);
    const poor = { ...s, resources: { ...s.resources, mono: 50 } };
    expect(triggerEligible('resource.low.mono', poor, t, bal)).toBe(true);
    expect(triggerEligible('weather.today', s, t, bal)).toBe(true);
  });

  it('raises, resolves and penalises inappropriate reactions', () => {
    const c = ctx();
    const t = c.theme;
    const s = run(zoo(c), [{ type: 'advance', ticks: 40 }], c);
    const event = raiseEvent(s, t, balanceOf(t.pack), createRng(3), firstChoice, 'e99');
    expect(event?.templateId).toBe('fast');
    if (!event) return;
    const withEvent = { ...s, events: [event] };
    const good = ok(
      applyAction(withEvent, { type: 'react', eventUid: 'e99', reactionId: 'feed' }, c),
    );
    expect(good.events).toContainEqual({
      type: 'eventResolved',
      uid: 'e99',
      reactionId: 'feed',
      appropriate: true,
      understood: true,
    });
    expect(good.state.agents[0]?.stats.hunger).toBeLessThan(s.agents[0]?.stats.hunger ?? 0);
    // a misunderstood reply resolves the event but has no effect
    const garbled = ok(
      applyAction(
        withEvent,
        { type: 'react', eventUid: 'e99', reactionId: 'feed', language: FAILED_OUTCOME },
        c,
      ),
    );
    expect(garbled.state.agents[0]?.stats.hunger).toBe(s.agents[0]?.stats.hunger);
    expect(garbled.events).toContainEqual(expect.objectContaining({ understood: false }));
    const bad = ok(
      applyAction(withEvent, { type: 'react', eventUid: 'e99', reactionId: 'sell' }, c),
    );
    expect(bad.state.resources.gxojo).toBe((s.resources.gxojo ?? 0) - 2);
    expect(
      applyAction(good.state, { type: 'react', eventUid: 'e99', reactionId: 'feed' }, c),
    ).toEqual({ ok: false, error: 'notOpen' });
  });

  it('expires ignored events with a penalty when a reaction was needed', () => {
    const c = ctx();
    const s = run(zoo(c), [{ type: 'advance', ticks: 40 }], c);
    const t = c.theme;
    const event = raiseEvent(s, t, balanceOf(t.pack), createRng(3), firstChoice, 'e99');
    if (!event) throw new Error('no event');
    const r = ok(applyAction({ ...s, events: [event] }, { type: 'advance', ticks: 36 }, c));
    expect(r.events).toContainEqual({ type: 'eventExpired', uid: 'e99', templateId: 'fast' });
  });
});

describe('commands and rewards', () => {
  const build: GameAction = { type: 'build', structure: 'pordo', x: 0, y: 0 };

  it('runs a correct command now, delays a minor error and charges a misunderstanding', () => {
    const c = ctx();
    const now = ok(applyCommand(start(c), build, { score: 1, severity: 'none' }, c));
    expect(now.state.structures).toHaveLength(1);

    const later = ok(applyCommand(start(c), build, { score: 0.75, severity: 'minor' }, c));
    expect(later.state.structures).toHaveLength(0);
    expect(later.state.pending).toHaveLength(1);
    const done = ok(applyAction(later.state, { type: 'advance', ticks: 3 }, c));
    expect(done.state.structures).toHaveLength(1);
    expect(done.state.pending).toHaveLength(0);

    const wrong = ok(applyCommand(start(c), build, FAILED_OUTCOME, c));
    expect(wrong.state.structures).toHaveLength(0);
    expect(wrong.state.resources.mono).toBe(950);
  });

  it('gives a capped appeal buff for good academy sessions only', () => {
    const c = ctx();
    let s = start(c);
    s = run(s, [{ type: 'academyReward', accuracy: 0.5, answers: 10 }], c);
    expect(s.buffs.appeal).toBeUndefined();
    for (let i = 0; i < 30; i++)
      s = run(s, [{ type: 'academyReward', accuracy: 0.9, answers: 10 }], c);
    expect(s.buffs.appeal).toBe(0.15);
  });
});

describe('minigame tuning', () => {
  it('gets harder and shorter as mastery grows', () => {
    expect(minigameDifficulty(0)).toBe(0.45);
    expect(minigameDifficulty(1)).toBeCloseTo(0.95);
    expect(minigameTimeLimit(0.45)).toBeGreaterThan(minigameTimeLimit(0.95));
  });
});

describe('Game', () => {
  it('plans minigames, logs answers and dispatches actions', async () => {
    const clock = new ManualClock(T0);
    const log = new InMemoryAnswerLog();
    const game = await Game.create({ theme: theme(), clock, log, seed: 7 });
    const seen: number[] = [];
    game.onChange((s) => seen.push(s.tick));

    const plan = game.planMinigame(itemId('tor'));
    expect(plan?.exercise.itemIds).toEqual(['tor']);
    if (!plan) return;
    const res = await game.answer(plan.exercise, 'wrong', 'minigame', 2000);
    expect(res.grade.severity).toBe('major');
    expect(await log.query()).toHaveLength(1);
    expect(game.model.isSeen(itemId('tor'))).toBe(true);

    game.dispatch({ type: 'advance', ticks: 2 });
    expect(seen).toEqual([2]);
    expect(game.academySession(3)).toHaveLength(3);
  });

  it('replays the learner model from the log on load', async () => {
    const clock = new ManualClock(T0);
    const log = new InMemoryAnswerLog();
    const first = await Game.create({ theme: theme(), clock, log });
    const plan = first.planMinigame(itemId('kato'));
    if (!plan) throw new Error('no plan');
    await first.answer(plan.exercise, 'x', 'minigame', 1000);
    const second = await Game.create({ theme: theme(), clock, log, state: first.state });
    expect(second.model.isSeen(itemId('kato'))).toBe(true);
    expect(second.state).toEqual(first.state);
  });

  it('logs reactions to events as comprehension answers', async () => {
    const clock = new ManualClock(T0);
    const log = new InMemoryAnswerLog();
    const t = theme();
    const c = ctx(t);
    const s = run(zoo(c), [{ type: 'advance', ticks: 40 }], c);
    const event = raiseEvent(s, t, balanceOf(t.pack), createRng(3), firstChoice, 'e99');
    if (!event) throw new Error('no event');
    const game = await Game.create({ theme: t, clock, log, state: { ...s, events: [event] } });
    expect(game.openEvents()).toHaveLength(1);
    const r = await game.react('e99', 'sell', 3000);
    expect(r.submission.grade.severity).toBe('major');
    expect(r.action.ok).toBe(true);
    const [record] = await log.query();
    expect(record?.context).toBe('event');
    expect(record?.errors[0]?.code).toBe('COMPREHENSION');
  });
});
