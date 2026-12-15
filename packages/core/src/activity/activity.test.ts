import { describe, expect, it } from 'vitest';
import { createRng } from '../shared/rng.js';
import { servicePoints } from './exercise.js';
import { generateOrder, solveOrder } from './generate.js';
import { judgeOrder, judgeWish, missingSlot } from './judge.js';
import {
  availableParts,
  filterParts,
  instantiateTemplate,
  loadActivity,
  type ActivityWorld,
  type Order,
} from './order.js';
import type { ActivityPackInput } from './schema.js';

/** A sandwich bar: proves nothing in the module is about ice cream. */
const pack: ActivityPackInput = {
  id: 'bar',
  name: { target: 'Bar', base: 'Bar' },
  hosts: ['kiosk'],
  slots: [
    { kind: 'one', id: 'bread', label: 'Brot' },
    { kind: 'many', id: 'fill', label: 'Belag', max: 3, unit: { sg: 'Scheibe', pl: 'Scheiben' } },
    { kind: 'set', id: 'sauce', label: 'Soße' },
  ],
  parts: [
    { id: 'roggen', slot: 'bread', name: 'Roggen', phrases: { acc: 'Roggenbrot' } },
    { id: 'weiss', slot: 'bread', name: 'Weißbrot', phrases: { acc: 'Weißbrot' } },
    { id: 'kaese', slot: 'fill', name: 'Käse', props: { meat: false, salt: 2 } },
    { id: 'tomate', slot: 'fill', name: 'Tomate', props: { salt: 0 } },
    { id: 'schinken', slot: 'fill', name: 'Schinken', props: { meat: true, salt: 3 } },
    {
      id: 'salami',
      slot: 'fill',
      name: 'Salami',
      props: { meat: true, salt: 3 },
      unlock: { kind: 'reputation', min: 5 },
    },
    { id: 'senf', slot: 'sauce', name: 'Senf', phrases: { acc: 'Senf', dat: 'Senf' } },
    { id: 'mayo', slot: 'sauce', name: 'Mayo', phrases: { acc: 'Mayo', dat: 'Mayo' } },
  ],
  people: [
    { id: 'a', name: { nom: 'Anna', acc: 'Anna' }, sprite: 'x' },
    { id: 'b', name: { nom: 'Ben', acc: 'Ben' }, sprite: 'x' },
  ],
  lines: {
    wrongOne: 'Nicht {got.acc}, {want.acc}!',
    count: '{want}, nicht {got}!',
    missingMany: 'Wo ist {want}?',
    missingSet: 'Mit {want.dat}!',
    extraSet: 'Ohne {got.acc}!',
    unwanted: 'Kein {got}!',
    forOther: 'Das ist für {other.acc}!',
    confused: '?',
    thanks: ['Danke'],
    numbers: ['null', 'eine', 'zwei', 'drei'],
  },
  templates: [
    {
      id: 'two',
      level: 'A2',
      concepts: ['syntax.negation'],
      cast: { a: 'a', b: 'b' },
      vars: { r: { slot: 'bread' }, x: { slot: 'fill' }, s: { slot: 'sauce' } },
      text: '{x} auf {r} für mich, und für {b.acc} *kein Fleisch*, mit {s.dat}.',
      wants: {
        a: { one: { bread: { var: 'r' } }, many: { fill: [{ var: 'x' }] } },
        b: {
          many: { fill: [{ where: [{ kind: 'is', prop: 'meat', value: false }] }] },
          set: { sauce: [{ var: 's' }] },
        },
      },
      complaints: { b: [{ where: [{ kind: 'is', prop: 'meat', value: true }], say: 'Fleisch!' }] },
    },
  ],
};

const activity = loadActivity(pack);

function defined<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('missing test data');
  return x;
}
const template = defined(activity.pack.templates[0]);
const world = (reputation: number): ActivityWorld => ({
  reputation,
  researched: () => false,
  built: () => false,
  stars: 0,
});

/** A hand-made order, so judge tests don't depend on random choices. */
const order: Order = {
  activityId: 'bar',
  templateId: 't',
  level: 'A2',
  concepts: ['syntax.negation'],
  text: '',
  roles: [
    { role: 'a', person: 'a' },
    { role: 'b', person: 'b' },
  ],
  speaker: 'a',
  soldOut: [],
  itemIds: [],
  wants: {
    a: {
      one: { bread: ['roggen'] },
      many: { fill: [['kaese'], ['kaese']] },
      set: { sauce: [['senf']] },
      complaints: [],
    },
    b: {
      one: {},
      many: { fill: [['kaese', 'tomate']] },
      set: { sauce: [] },
      complaints: [{ parts: ['schinken', 'salami'], say: 'Fleisch!' }],
    },
  },
};
const right = { bread: ['roggen'], fill: ['kaese', 'kaese'], sauce: ['senf'] };
const judge = (build: Record<string, string[]>, role = 'a') =>
  judgeWish(activity, defined(order.wants[role]), build);

describe('activity packs', () => {
  it('reports broken references all at once', () => {
    const broken: ActivityPackInput = {
      ...pack,
      parts: [...pack.parts, { id: 'x', slot: 'nope', name: 'X', itemId: 'ghost' }],
      templates: [{ ...defined(pack.templates[0]), cast: { a: 'nobody' }, text: '{y}' }],
    };
    expect(() => loadActivity(broken, () => false)).toThrow(
      /unknown slot[\s\S]*unknown item[\s\S]*unknown person[\s\S]*"\{y\}"/u,
    );
  });

  it('unlocks parts from the world', () => {
    expect(availableParts(activity, world(0)).has('salami')).toBe(false);
    expect(availableParts(activity, world(5)).has('salami')).toBe(true);
  });

  it('filters by props, comparisons and extremes', () => {
    const fills = activity.pack.parts.filter((p) => p.slot === 'fill');
    const ids = (ps: readonly { id: string }[]) => ps.map((p) => p.id);
    expect(ids(filterParts(fills, [{ kind: 'is', prop: 'meat', value: false }], {}))).toEqual([
      'kaese',
      'tomate',
    ]);
    expect(ids(filterParts(fills, [{ kind: 'atMost', prop: 'salt', value: 2 }], {}))).toEqual([
      'kaese',
      'tomate',
    ]);
    expect(ids(filterParts(fills, [{ kind: 'least', prop: 'salt' }], {}))).toEqual(['tomate']);
    const kaese = defined(fills[0]);
    expect(
      ids(filterParts(fills, [{ kind: 'below', prop: 'salt', than: 'k' }], { k: kaese })),
    ).toEqual(['tomate']);
    expect(
      ids(
        filterParts(
          fills,
          [
            { kind: 'not', var: 'k' },
            { kind: 'most', prop: 'salt' },
          ],
          { k: kaese },
        ),
      ),
    ).toEqual(['schinken', 'salami']);
  });

  it('generates orders that can be served, with names filled in', () => {
    const open = availableParts(activity, world(0));
    for (let seed = 1; seed < 30; seed++) {
      const o = generateOrder(activity, template, open, createRng(seed));
      if (!o) throw new Error(`seed ${seed}`);
      expect(o.text).toMatch(/für Ben/u);
      expect(o.text).not.toMatch(/\{/u);
      expect(judgeOrder(activity, o, solveOrder(activity, o) ?? {})).toEqual({ ok: true });
      expect(o.itemIds).toEqual([]);
    }
  });

  it('does not bind locked parts', () => {
    const open = availableParts(activity, world(0));
    for (let seed = 1; seed < 30; seed++) {
      const o = instantiateTemplate(activity, template, open, createRng(seed));
      expect(o?.text).not.toMatch(/Salami/u);
    }
  });
});

describe('judging a build', () => {
  it('accepts exactly what was wanted, in any order', () => {
    expect(judge(right)).toBeNull();
    expect(judge({ fill: ['tomate'], sauce: [] }, 'b')).toBeNull();
  });

  it('says what is wrong, in the pack’s words', () => {
    expect(judge({ ...right, bread: ['weiss'] })).toEqual({
      kind: 'wrongOne',
      say: 'Nicht Weißbrot, Roggenbrot!',
    });
    expect(judge({ ...right, fill: ['kaese'] })).toEqual({
      kind: 'count',
      say: 'zwei Scheiben, nicht eine!',
    });
    expect(judge({ ...right, fill: ['kaese', 'tomate'] })).toEqual({
      kind: 'missingMany',
      say: 'Wo ist Käse?',
    });
    expect(judge({ ...right, sauce: ['senf', 'mayo'] })).toEqual({
      kind: 'extraSet',
      say: 'Ohne Mayo!',
    });
    expect(judge({ ...right, sauce: [] })).toEqual({ kind: 'missingSet', say: 'Mit Senf!' });
    expect(judge({ fill: ['schinken'], sauce: [] }, 'b')).toEqual({
      kind: 'complaint',
      say: 'Fleisch!',
    });
  });

  it('notices a build handed to the wrong person', () => {
    const verdict = judgeOrder(activity, order, { a: { fill: ['tomate'], sauce: [] }, b: right });
    expect(verdict).toEqual({
      ok: false,
      role: 'a',
      mismatch: { kind: 'forOther', say: 'Das ist für Ben!' },
    });
  });

  it('tells which slot still blocks the hand-over', () => {
    expect(missingSlot(activity, { fill: ['kaese'] })).toBe('bread');
    expect(missingSlot(activity, { bread: ['roggen'], fill: [] })).toBe('fill');
    expect(missingSlot(activity, { bread: ['roggen'], fill: ['kaese'] })).toBeNull();
  });

  it('turns the outcome into reputation points', () => {
    expect(servicePoints({ mistakes: 0, help: false })).toBe(3);
    expect(servicePoints({ mistakes: 0, help: true })).toBe(2);
    expect(servicePoints({ mistakes: 1, help: false })).toBe(2);
    expect(servicePoints({ mistakes: 3, help: false })).toBe(1);
  });
});
