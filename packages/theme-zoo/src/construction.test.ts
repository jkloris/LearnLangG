import {
  applyAction,
  applyCommand,
  commandOptions,
  createInitialState,
  initializeUnlocks,
  zooRating,
  type ActionResult,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadSmallZooTheme } from './test-theme.js';

const theme = loadSmallZooTheme({ sites: true });
const ctx: SimContext = {
  theme,
  vocabMastery: () => 0,
  wordMastery: () => 1,
  grammarSkill: () => 1,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};
const GOOD = { score: 1, severity: 'none' } as const;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function start(): GameState {
  const s = initializeUnlocks(createInitialState(theme, 4), ctx);
  return { ...s, resources: { ...s.resources, geld: 50000 }, stars: 5, bestStars: 5 };
}

describe('construction sites', () => {
  it('a building is a site until the workers are ordered to build it', () => {
    let s = start();
    s = ok(applyAction(s, { type: 'build', structure: 'gehege', x: 2, y: 2 }, ctx));
    const home = s.structures[0];
    expect(home?.site).toBe(1);
    // Nothing moves into a site.
    expect(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: home?.uid }, ctx)).toEqual({
      ok: false,
      error: 'underConstruction',
    });
    // The order shows up in the list and finishes it.
    const order = commandOptions(s, theme).find((o) => o.action.type === 'construct');
    expect(order?.action).toEqual({ type: 'construct', uid: home?.uid });
    const r = applyCommand(s, order?.action ?? { type: 'planDay' }, GOOD, ctx);
    s = ok(r);
    expect(s.structures[0]?.site).toBeUndefined();
    expect(r.ok && r.events.some((e) => e.type === 'constructed')).toBe(true);
    s = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: home?.uid }, ctx));
    expect(s.agents).toHaveLength(1);
  });

  it('bigger buildings take several orders, each from the day’s work time', () => {
    let s = start();
    s = ok(applyAction(s, { type: 'build', structure: 'zoobahn', x: 10, y: 10 }, ctx));
    const train = s.structures[0];
    expect(train?.site).toBe(5);
    const uid = train?.uid ?? '';
    // A site doesn't count for the rating yet.
    const facilities = zooRating(s, theme).parts.facilities;
    for (let i = 0; i < 3; i++) s = ok(applyAction(s, { type: 'construct', uid }, ctx));
    expect(s.structures[0]?.site).toBe(2);
    // Three orders used the keepers' time for today.
    expect(applyAction(s, { type: 'construct', uid }, ctx)).toEqual({
      ok: false,
      error: 'noStaff',
    });
    s = ok(applyAction(s, { type: 'advance', ticks: 24 }, ctx));
    s = ok(applyAction(s, { type: 'construct', uid }, ctx));
    s = ok(applyAction(s, { type: 'construct', uid }, ctx));
    expect(s.structures[0]?.site).toBeUndefined();
    expect(zooRating(s, theme).parts.facilities).toBeGreaterThan(facilities);
    expect(applyAction(s, { type: 'construct', uid }, ctx)).toEqual({
      ok: false,
      error: 'notSite',
    });
  });

  it('each step of a site asks for another sentence, some with the site’s own words', () => {
    let s = start();
    s = ok(applyAction(s, { type: 'build', structure: 'zoobahn', x: 10, y: 10 }, ctx));
    s = ok(applyAction(s, { type: 'build', structure: 'gehege', x: 2, y: 2 }, ctx));
    const asked: string[] = [];
    while (s.structures[0]?.site !== undefined) {
      const orders = commandOptions(s, theme).filter((o) => o.action.type === 'construct');
      // Sentences made for the train are never used for other buildings.
      expect(
        orders
          .filter((o) => o.templateId.startsWith('bahn-'))
          .every((o) => o.id.split(':')[1] === 'zoobahn'),
      ).toBe(true);
      const order = orders.find((o) => o.id.split(':')[1] === 'zoobahn');
      asked.push(order?.templateId ?? '');
      const r = applyCommand(s, order?.action ?? { type: 'planDay' }, GOOD, ctx);
      s = r.ok ? r.state : ok(applyAction(s, { type: 'advance', ticks: 24 }, ctx));
      if (!r.ok) asked.pop();
    }
    expect(asked).toHaveLength(5);
    expect(asked.every((id, i) => id !== asked[i - 1])).toBe(true);
    expect(asked.some((id) => id.startsWith('bahn-'))).toBe(true);
  });

  it('paths and cheap things are ready at once', () => {
    let s = start();
    s = ok(applyAction(s, { type: 'build', structure: 'weg', x: 15, y: 19 }, ctx));
    s = ok(applyAction(s, { type: 'build', structure: 'bank', x: 14, y: 19 }, ctx));
    expect(s.structures.every((x) => x.site === undefined)).toBe(true);
  });
});
