import {
  availableParts,
  Game,
  InMemoryAnswerLog,
  ManualClock,
  createRng,
  generateOrder,
  judgeOrder,
  loadActivity,
  plainText,
  solveOrder,
  type ActivityWorld,
} from '@sprachzoo/core';
import { describe, expect, it } from 'vitest';
import { eisLabor } from './content/eis-labor.js';
import { zooActivities, zooPack } from './index.js';
import { loadSmallZooTheme } from './test-theme.js';

const itemIds = new Set(zooPack.items.map((i) => i.id));
const activity = loadActivity(eisLabor, (id) => itemIds.has(id));

const start: ActivityWorld = {
  reputation: 0,
  researched: () => false,
  built: () => false,
  stars: 0,
};
const all: ActivityWorld = { reputation: 999, researched: () => true, built: () => true, stars: 5 };

describe('Eis-Labor', () => {
  it('loads, with every part item in the zoo pack', () => {
    expect(activity.pack.templates.length).toBeGreaterThanOrEqual(10);
  });

  it('starts with six flavours and the plain containers', () => {
    const open = availableParts(activity, start);
    expect([...open].filter((id) => activity.part(id)?.slot === 'kugeln')).toHaveLength(6);
    expect(open.has('becher') && open.has('waffel')).toBe(true);
    expect(open.has('schokowaffel')).toBe(false);
  });

  for (const level of ['A2', 'B1', 'B2'] as const) {
    it(`has servable ${level} orders from the start`, () => {
      const open = availableParts(activity, start);
      const ok = activity.pack.templates
        .filter((t) => t.level === level)
        .filter((t) => generateOrder(activity, t, open, createRng(7)) !== undefined);
      expect(ok.length).toBeGreaterThanOrEqual(2);
    });
  }

  it('can serve every template, over many seeds, once everything is unlocked', () => {
    const open = availableParts(activity, all);
    for (const template of activity.pack.templates) {
      for (let seed = 1; seed <= 40; seed++) {
        const order = generateOrder(activity, template, open, createRng(seed));
        expect(order, `${template.id} seed ${seed}`).toBeDefined();
        if (!order) continue;
        const builds = solveOrder(activity, order);
        expect(builds).toBeDefined();
        expect(judgeOrder(activity, order, builds ?? {})).toEqual({ ok: true });
        expect(plainText(order.text)).not.toMatch(/[{}]/u);
        for (const id of order.itemIds) expect(itemIds.has(id), id).toBe(true);
      }
    }
  });

  it('punishes copying the names in the text', () => {
    const open = availableParts(activity, start);
    const template = activity.pack.templates.find((t) => t.id === 'b1-statt');
    const order = template && generateOrder(activity, template, open, createRng(3));
    if (!order) throw new Error('no order');
    const builds = solveOrder(activity, order) ?? {};
    const sour = order.wants.kunde?.complaints[0]?.parts[0] ?? '';
    const copied = { ...builds.kunde, kugeln: [sour, sour] };
    const verdict = judgeOrder(activity, order, { kunde: copied });
    expect(verdict.ok).toBe(false);
  });

  it('runs through the Game: orders, grading as "activity", reputation and unlocks', async () => {
    const log = new InMemoryAnswerLog();
    const game = await Game.create({
      theme: loadSmallZooTheme(),
      clock: new ManualClock(Date.UTC(2026, 0, 1)),
      log,
      seed: 5,
      activities: zooActivities,
    });
    expect(game.activityFor('eisstand')?.pack.id).toBe('eis-labor');
    expect(game.availableParts('eis-labor').has('pistazie')).toBe(false);
    let unlocked: string[] = [];
    for (let i = 0; i < 4; i++) {
      const order = game.newOrder('eis-labor', 'B1');
      if (!order) throw new Error('no order');
      expect(order.level).not.toBe('B2');
      const result = await game.serveOrder(order, { mistakes: 0, help: false }, 9000);
      expect(result.submission.grade.verdict).toBe('correct');
      unlocked = [...unlocked, ...result.unlocked.map((p) => p.id)];
    }
    expect(game.activityProgress('eis-labor')).toEqual({ reputation: 12, served: 4, perfect: 4 });
    expect(unlocked).toContain('pistazie');
    expect((await log.query())[0]?.context).toBe('activity');

    const order = game.newOrder('eis-labor', 'A2');
    if (!order) throw new Error('no order');
    const slip = await game.serveOrder(order, { mistakes: 2, help: true }, 9000);
    expect(slip.submission.grade.severity).toBe('major');
    expect(game.activityProgress('eis-labor').reputation).toBe(13);
  });
});
