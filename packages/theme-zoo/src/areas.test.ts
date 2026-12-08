import {
  applyAction,
  createInitialState,
  habitatScore,
  initializeUnlocks,
  type ActionResult,
  type GameState,
  type ItemId,
  type SimContext,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { loadZooTheme } from './index.js';

const theme = loadZooTheme();
let mastery = 1;
const ctx: SimContext = {
  theme,
  vocabMastery: () => mastery,
  wordMastery: () => mastery,
  grammarSkill: () => mastery,
  chooseItem: (candidates: readonly ItemId[], rng) => rng.pick([...candidates].sort()),
};
const GOOD = { score: 1, severity: 'none' } as const;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** A rich zoo with the given stars; construction sites finished at once. */
function zoo(stars: number): GameState {
  const s = initializeUnlocks(createInitialState(theme, 3), ctx);
  return {
    ...s,
    resources: { ...s.resources, geld: 100_000, wissen: 200 },
    stars,
    bestStars: stars,
  };
}

function finish(s: GameState): GameState {
  let out = s;
  for (const site of s.structures.filter((x) => x.site !== undefined)) {
    for (let i = 0; i < (site.site ?? 0); i++) {
      if (i > 0 && i % 3 === 0) out = ok(applyAction(out, { type: 'advance', ticks: 24 }, ctx));
      out = ok(applyAction(out, { type: 'construct', uid: site.uid, language: GOOD }, ctx));
    }
  }
  return out;
}

describe('new areas', () => {
  it('an area opens with research: stars, its words, knowledge and money', () => {
    mastery = 1;
    expect(applyAction(zoo(1), { type: 'research', id: 'bauernhof' }, ctx)).toEqual({
      ok: false,
      error: 'locked',
    });
    mastery = 0;
    expect(applyAction(zoo(2), { type: 'research', id: 'bauernhof' }, ctx)).toEqual({
      ok: false,
      error: 'locked',
    });
    mastery = 1;
    const before = zoo(2);
    const s = ok(applyAction(before, { type: 'research', id: 'bauernhof' }, ctx));
    expect(s.unlocked.structures).toContain('bauernhof');
    expect(s.unlocked.furnishings).toContain('stall');
    expect(s.unlocked.agents).toEqual(expect.arrayContaining(['kuh', 'huhn', 'schwein']));
    expect((before.resources.geld ?? 0) - (s.resources.geld ?? 0)).toBe(4000);
    // The aquarium waits for five stars.
    expect(applyAction(s, { type: 'research', id: 'aquarium' }, ctx)).toEqual({
      ok: false,
      error: 'locked',
    });
  });

  it('an area home takes several species; an enclosure only one', () => {
    mastery = 1;
    let s = ok(applyAction(zoo(2), { type: 'research', id: 'bauernhof' }, ctx));
    s = ok(
      applyAction(s, { type: 'build', structure: 'bauernhof', x: 28, y: 36, w: 5, h: 5 }, ctx),
    );
    s = ok(applyAction(s, { type: 'build', structure: 'gehege', x: 34, y: 36, w: 4, h: 4 }, ctx));
    s = finish(s);
    const [farm, pen] = s.structures;
    const farmUid = farm?.uid ?? '';
    s = ok(applyAction(s, { type: 'addAgent', agent: 'kuh', homeUid: farmUid }, ctx));
    s = ok(applyAction(s, { type: 'addAgent', agent: 'huhn', homeUid: farmUid }, ctx));
    expect(s.agents.filter((a) => a.homeUid === farmUid).map((a) => a.defId)).toEqual([
      'kuh',
      'huhn',
    ]);
    // Farm animals live on the farm only.
    expect(
      applyAction(s, { type: 'addAgent', agent: 'kuh', homeUid: pen?.uid ?? '' }, ctx),
    ).toEqual({ ok: false, error: 'wrongHome' });
    s = ok(applyAction(s, { type: 'addAgent', agent: 'affe', homeUid: pen?.uid ?? '' }, ctx));
    expect(
      applyAction(s, { type: 'addAgent', agent: 'loewe', homeUid: pen?.uid ?? '' }, ctx),
    ).toEqual({ ok: false, error: 'homeOccupied' });
    // Both species' needs count: the cow's grass and the hen's soil, room for both, a barn.
    const home = s.structures.find((x) => x.uid === farmUid);
    if (!home) throw new Error('no farm');
    const fit = habitatScore(s, theme, home);
    expect(fit?.spacePerAnimal.want).toBe((6 + 1) / 2);
    expect(fit?.missingItems.map((m) => m.id)).toEqual(['stall']);
    expect(fit?.missingGround.map((g) => g.id)).toEqual(['erde']);
  });

  it('the tropical house is a long construction site', () => {
    mastery = 1;
    let s = zoo(4);
    s = ok(applyAction(s, { type: 'research', id: 'tropenhaus' }, ctx));
    s = ok(applyAction(s, { type: 'build', structure: 'tropenhaus', x: 28, y: 36 }, ctx));
    expect(s.structures[0]?.site).toBe(10);
    s = finish(s);
    expect(s.structures[0]?.site).toBeUndefined();
    const uid = s.structures[0]?.uid ?? '';
    for (const agent of ['frosch', 'schmetterling', 'faultier']) {
      s = ok(applyAction(s, { type: 'addAgent', agent, homeUid: uid }, ctx));
    }
    expect(new Set(s.agents.map((a) => a.defId)).size).toBe(3);
  });
});
