import { describe, expect, it } from 'vitest';
import { itemId } from '../language/ids.js';
import type { LearningItem } from '../language/items.js';
import { TOY_ITEMS, toyProfile } from '../testing/toy-language.js';
import { loadTheme, type LoadedTheme } from './loaded-theme.js';
import {
  baseFormResolver,
  capitalizeFirst,
  parseTemplate,
  renderTemplate,
  slotsUsed,
  targetFormResolver,
  templateSyntaxIssues,
} from './template.js';
import type { ThemePackInput } from './theme-pack.js';
import { isUnlocked, ruleStatus, unlockedEntities, type UnlockState } from './unlocks.js';
import { validateThemePack } from './validate.js';

const withForms = TOY_ITEMS.map((item): LearningItem =>
  item.id === 'kato' && item.kind === 'word'
    ? {
        ...item,
        forms: { pl: 'Katoj' },
        translationForms: { en: { sg: 'cat', pl: 'cats' } },
      }
    : item,
);

function toyPack(): ThemePackInput {
  return {
    id: 'toy',
    version: '1.0.0',
    name: { en: 'Toy' },
    languages: { target: 'xx', base: 'en' },
    items: withForms,
    vocabSets: [
      { id: 'animals', name: { en: 'Animals' }, itemIds: ['kato', 'hundo'] },
      { id: 'places', name: { en: 'Places' }, itemIds: ['tor', 'kastelo'] },
    ],
    resources: [{ id: 'mono', itemId: 'mela', initial: 100, min: 0 }],
    structures: [
      {
        id: 'pordo',
        itemId: 'tor',
        category: 'habitat',
        size: { w: 2, h: 2 },
        cost: { mono: 10 },
        upkeep: {},
        capacity: 2,
        sprite: 'box',
        stats: {},
      },
    ],
    agents: [
      {
        id: 'katagent',
        itemId: 'kato',
        role: 'animal',
        cost: { mono: 5 },
        upkeep: {},
        housedIn: ['pordo'],
        consumes: ['mela'],
        sprite: 'dot',
        stats: { appeal: 3 },
      },
    ],
    eventTemplates: [
      {
        id: 'fast-cats',
        trigger: 'agent.mood',
        weight: 1,
        cefr: 'A1',
        text: { xx: '{^animal:pl} estas {mood}!', en: 'The {animal:pl} are {mood}!' },
        slots: { animal: { items: ['kato'] }, mood: { items: ['rapida'] } },
        reactions: [
          {
            id: 'run',
            label: { en: 'Let the {animal:pl} run' },
            appropriate: { slot: 'mood', items: ['rapida'] },
            effects: [{ target: 'slot:animal.energy', op: 'add', value: -5 }],
          },
          {
            id: 'sell',
            label: { en: 'Sell them' },
            appropriate: false,
            effects: [{ target: 'resource:mono', op: 'add', value: 50 }],
          },
        ],
      },
    ],
    unlockRules: [
      {
        id: 'big-gate',
        unlocks: [{ kind: 'agent', id: 'katagent' }],
        requires: [
          { kind: 'vocabMastery', set: 'animals', min: 0.5 },
          { kind: 'structureCount', structure: 'pordo', min: 1 },
        ],
      },
    ],
    assets: {
      box: { kind: 'shape', shape: 'square', color: '#336699' },
      dot: { kind: 'shape', shape: 'circle', color: '#aa0000', label: 'K' },
    },
    balancing: { 'tick.ms': 1000 },
  };
}

const issuesOf = (input: unknown): readonly string[] => {
  const r = validateThemePack(input, toyProfile);
  return r.ok ? [] : r.issues;
};

function loaded(): LoadedTheme {
  const r = loadTheme(toyPack(), toyProfile);
  if (!r.ok) throw new Error(r.issues.join('\n'));
  return r.theme;
}

describe('templates', () => {
  it('parses text and placeholders', () => {
    expect(parseTemplate('Die {^a:nom.pl.def} sehen {b} aus!')).toEqual([
      { kind: 'text', text: 'Die ' },
      { kind: 'slot', slot: 'a', form: 'nom.pl.def', capitalize: true },
      { kind: 'text', text: ' sehen ' },
      { kind: 'slot', slot: 'b', capitalize: false },
      { kind: 'text', text: ' aus!' },
    ]);
    expect(slotsUsed('{a} {b:x} {a:y}')).toEqual(new Set(['a', 'b']));
  });

  it('flags malformed placeholders', () => {
    expect(templateSyntaxIssues('ok {a}')).toEqual([]);
    expect(templateSyntaxIssues('bad {a b} here')).toHaveLength(1);
    expect(templateSyntaxIssues('bad {a')).toHaveLength(1);
  });

  it('renders with resolvers and capitalisation', () => {
    const kato = withForms.find((i) => i.id === 'kato');
    if (!kato) throw new Error('fixture');
    const target = renderTemplate('{^x:pl}!', { x: kato }, targetFormResolver(toyProfile), 'xx');
    expect(target).toEqual({ ok: true, text: 'Katoj!' });
    const base = renderTemplate('the {x:pl}', { x: kato }, baseFormResolver('en'), 'en');
    expect(base).toEqual({ ok: true, text: 'the cats' });
    expect(renderTemplate('{x:dat}', { x: kato }, targetFormResolver(toyProfile), 'xx').ok).toBe(
      false,
    );
    expect(renderTemplate('{y}', {}, targetFormResolver(toyProfile), 'xx').ok).toBe(false);
    const enclosure = { ...kato, translations: { en: ['enclosure'] } };
    expect(renderTemplate('Build a {x}!', { x: enclosure }, baseFormResolver('en'), 'en')).toEqual({
      ok: true,
      text: 'Build an enclosure!',
    });
    expect(capitalizeFirst('über', 'de')).toBe('Über');
    expect(capitalizeFirst('', 'de')).toBe('');
  });
});

describe('validateThemePack', () => {
  it('accepts a complete pack', () => {
    expect(issuesOf(toyPack())).toEqual([]);
  });

  it('validates command templates against every possible target', () => {
    const command = (text: Record<string, string>) => ({
      ...toyPack(),
      commands: [{ id: 'feed', action: 'feed' as const, cefr: 'A1' as const, text }],
    });
    expect(issuesOf(command({ xx: 'Mangxu {target:pl}', en: 'Feed the {target:pl}' }))).toEqual([]);
    expect(issuesOf(command({ xx: 'Mangxu {animal}', en: 'Feed' }))).toEqual([
      'command "feed" (xx) uses undeclared slot "animal"',
      'command "feed" declares slot "target" but never uses it',
    ]);
    expect(issuesOf(command({ xx: 'Mangxu {target:dat.pl}', en: 'Feed {target}' }))).toEqual([
      'command "feed" (xx) {target:dat.pl}: no "xx" form for kato',
    ]);
    expect(issuesOf(command({ xx: 'Mangxu!' }))).toEqual([
      'command "feed" has no "en" text',
      'command "feed" declares slot "target" but never uses it',
    ]);
  });

  it('reports schema errors with paths', () => {
    expect(issuesOf({ ...toyPack(), version: 'one' })[0]).toMatch(/^version:/);
    expect(issuesOf({ ...toyPack(), assets: { Box: { kind: 'shape' } } }).length).toBeGreaterThan(
      0,
    );
  });

  it('checks language and item references', () => {
    const pack = toyPack();
    expect(issuesOf({ ...pack, languages: { target: 'de', base: 'en' } })).toContain(
      'pack targets "de" but the language profile is "xx"',
    );
    expect(
      issuesOf({ ...pack, vocabSets: [{ id: 's', name: { en: 'S' }, itemIds: ['ghost'] }] }),
    ).toContain('vocab set "s" references unknown item "ghost"');
    expect(issuesOf({ ...pack, items: [...withForms, TOY_ITEMS[0]] })).toContain(
      'duplicate item id "tor"',
    );
  });

  it('checks entity references', () => {
    const pack = toyPack();
    const [structure] = pack.structures;
    const [agent] = pack.agents;
    if (!structure || !agent) throw new Error('fixture');
    const issues = issuesOf({
      ...pack,
      structures: [{ ...structure, sprite: 'nope', cost: { gold: 1 } }],
      agents: [{ ...agent, housedIn: ['cave'], consumes: ['air'] }],
      resources: [{ id: 'mono', itemId: 'mela', initial: -1, min: 0 }],
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        'structure "pordo" references unknown asset "nope"',
        'structure "pordo" references unknown resource "gold"',
        'agent "katagent" housed in unknown structure "cave"',
        'agent "katagent" consumes references unknown item "air"',
        'resource "mono": initial value outside [min, max]',
      ]),
    );
  });

  it('checks the sprites of ground types and skins', () => {
    const pack = toyPack();
    const [structure] = pack.structures;
    if (!structure) throw new Error('fixture');
    const issues = issuesOf({
      ...pack,
      assets: {
        ...pack.assets,
        tile: { kind: 'image', src: 'tile.png', color: '#00aa00' },
      },
      terrains: [
        { id: 'meadow', itemId: structure.itemId, color: '#00aa00', sprite: 'tile', cost: {} },
        { id: 'mud', itemId: structure.itemId, color: '#663300', sprite: 'nope', cost: {} },
      ],
      skins: [
        {
          id: 'red',
          itemId: structure.itemId,
          appliesTo: [structure.id],
          color: '#aa0000',
          sprites: { [structure.id]: 'gone', other: 'tile' },
        },
      ],
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        'terrain "mud" references unknown asset "nope"',
        'skin "red" references unknown asset "gone"',
        'skin "red" has a sprite for "other" it does not apply to',
      ]),
    );
    expect(issues.join('\n')).not.toMatch(/"meadow"|asset "tile"/u);
  });

  it('checks every template form for every possible slot filler', () => {
    const pack = toyPack();
    const [event] = pack.eventTemplates;
    if (!event) throw new Error('fixture');
    const issues = issuesOf({
      ...pack,
      eventTemplates: [
        { ...event, slots: { ...event.slots, animal: { set: 'animals' } } }, // hundo has no "pl"
      ],
    });
    expect(issues).toContain('event "fast-cats" (xx) {animal:pl}: no "xx" form for hundo');
    expect(issues).toContain('event "fast-cats" (en) {animal:pl}: no "en" form for hundo');
  });

  it('checks slots, texts and reactions', () => {
    const pack = toyPack();
    const [event] = pack.eventTemplates;
    if (!event) throw new Error('fixture');
    const issues = issuesOf({
      ...pack,
      eventTemplates: [
        {
          ...event,
          text: { xx: '{^animal:pl} {ghost}' },
          reactions: [
            {
              id: 'run',
              label: { en: 'Run' },
              appropriate: { slot: 'mood', items: ['kato'] },
              effects: [{ target: 'resource:gold', op: 'add', value: 1 }],
            },
          ],
        },
      ],
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        'event "fast-cats" has no "en" text',
        'event "fast-cats" (xx) uses undeclared slot "ghost"',
        'event "fast-cats" declares slot "mood" but never uses it',
        'event "fast-cats" reaction "run": "kato" cannot fill slot "mood"',
        'event "fast-cats" reaction "run" affects unknown resource "gold"',
        'event "fast-cats": no appropriate reaction when mood = "rapida"',
      ]),
    );
  });

  it('checks unlock rule references', () => {
    const issues = issuesOf({
      ...toyPack(),
      unlockRules: [
        {
          id: 'r',
          unlocks: [{ kind: 'structure', id: 'castle' }],
          requires: [
            { kind: 'vocabMastery', set: 'nope', min: 0.5 },
            { kind: 'resource', resource: 'gold', min: 1 },
          ],
        },
      ],
    });
    expect(issues).toEqual([
      'unlock rule "r" unlocks unknown structure "castle"',
      'unlock rule "r" requires unknown vocab set "nope"',
      'unlock rule "r" requires unknown resource "gold"',
    ]);
  });
});

describe('unlocks', () => {
  const state = (mastery: number, gates: number): UnlockState => ({
    vocabMastery: (set) => (set === 'animals' ? mastery : 0),
    resource: () => 0,
    structureCount: (id) => (id === 'pordo' ? gates : 0),
  });

  it('requires all conditions of a rule', () => {
    const pack = loaded().pack;
    expect(isUnlocked(pack, 'agent', 'katagent', state(0.6, 0))).toBe(false);
    expect(isUnlocked(pack, 'agent', 'katagent', state(0.6, 1))).toBe(true);
    expect(isUnlocked(pack, 'structure', 'pordo', state(0, 0))).toBe(true); // no rule
  });

  it('reports progress per condition', () => {
    const [rule] = loaded().pack.unlockRules;
    if (!rule) throw new Error('fixture');
    const status = ruleStatus(rule, state(0.25, 1));
    expect(status.met).toBe(false);
    expect(status.conditions.map((c) => [c.current, c.required, c.met])).toEqual([
      [0.25, 0.5, false],
      [1, 1, true],
    ]);
  });

  it('lists unlocked entities', () => {
    const pack = loaded().pack;
    expect(unlockedEntities(pack, state(0, 0))).toMatchObject({
      structures: ['pordo'],
      agents: [],
    });
  });
});

describe('LoadedTheme', () => {
  it('looks up content and names entities', () => {
    const theme = loaded();
    const agent = theme.agent('katagent');
    if (!agent) throw new Error('fixture');
    expect(theme.displayName(agent)).toBe('ka Kato');
    expect(theme.displayName(agent, 'en')).toBe('the cat');
    expect(theme.vocabSet('animals')?.itemIds).toEqual(['kato', 'hundo']);
    expect(theme.eventsFor('agent.mood').map((e) => e.id)).toEqual(['fast-cats']);
  });

  it('computes set mastery through a mastery source', () => {
    const theme = loaded();
    const source = { masteryOf: (ids: readonly string[]) => ids.length / 10 };
    expect(theme.setMastery(source, 'animals', 0)).toBe(0.2);
    expect(theme.setMastery(source, 'missing', 0)).toBe(0);
  });

  it('instantiates events with texts, items and reaction appropriateness', () => {
    const event = loaded().instantiateEvent('fast-cats', {
      animal: itemId('kato'),
      mood: itemId('rapida'),
    });
    expect(event.text).toBe('Katoj estas rapida!');
    expect(event.translation).toBe('The cats are fast!');
    expect(event.itemIds).toEqual(['kato', 'rapida']);
    expect(event.reactions.map((r) => [r.id, r.label, r.appropriate])).toEqual([
      ['run', 'Let the cats run', true],
      ['sell', 'Sell them', false],
    ]);
  });

  it('rejects missing or invalid bindings', () => {
    const theme = loaded();
    expect(() => theme.instantiateEvent('fast-cats', { animal: itemId('kato') })).toThrow(
      /not bound/,
    );
    expect(() =>
      theme.instantiateEvent('fast-cats', { animal: itemId('hundo'), mood: itemId('rapida') }),
    ).toThrow(/cannot fill/);
    expect(() => theme.instantiateEvent('nope', {})).toThrow(/unknown event/);
  });
});
