import type { ActivityPackInput, Predicate } from '@sprachzoo/core';
import { noun, type ItemInput } from './helpers.js';

/** Words of the ice cream counter (flavours, cones, toppings). */
export const eisItems: readonly ItemInput[] = [
  noun('vanille', 'Vanille', 'f', null, { sg: 'vanilla' }, 'food', { cefr: 'A2' }),
  noun('schokolade', 'Schokolade', 'f', 'Schokoladen', { sg: 'chocolate' }, 'food'),
  noun('erdbeere', 'Erdbeere', 'f', 'Erdbeeren', { sg: 'strawberry', pl: 'strawberries' }, 'food'),
  noun('zitrone', 'Zitrone', 'f', 'Zitronen', { sg: 'lemon', pl: 'lemons' }, 'food'),
  noun('himbeere', 'Himbeere', 'f', 'Himbeeren', { sg: 'raspberry', pl: 'raspberries' }, 'food', {
    cefr: 'A2',
  }),
  noun('kokosnuss', 'Kokosnuss', 'f', 'Kokosnüsse', { sg: 'coconut', pl: 'coconuts' }, 'food', {
    cefr: 'A2',
  }),
  noun('pistazie', 'Pistazie', 'f', 'Pistazien', { sg: 'pistachio', pl: 'pistachios' }, 'food', {
    cefr: 'B1',
  }),
  noun('mango', 'Mango', 'f', 'Mangos', { sg: 'mango', pl: 'mangos' }, 'food', { cefr: 'A2' }),
  noun('honig', 'Honig', 'm', null, { sg: 'honey' }, 'food', { cefr: 'A2' }),
  noun(
    'heidelbeere',
    'Heidelbeere',
    'f',
    'Heidelbeeren',
    { sg: 'blueberry', pl: 'blueberries' },
    'food',
    {
      cefr: 'B1',
    },
  ),
  noun('becher', 'Becher', 'm', 'Becher', { sg: 'cup', pl: 'cups' }, 'food', { cefr: 'A2' }),
  noun('waffel', 'Waffel', 'f', 'Waffeln', { sg: 'cone', pl: 'cones' }, 'food', {
    cefr: 'A2',
    also: ['the waffle', 'the wafer'],
  }),
  noun('sahne', 'Sahne', 'f', null, { sg: 'cream' }, 'food', { cefr: 'A2' }),
  noun('streusel', 'Streusel', 'm', 'Streusel', { sg: 'sprinkle', pl: 'sprinkles' }, 'food', {
    cefr: 'B1',
  }),
  noun('nuss', 'Nuss', 'f', 'Nüsse', { sg: 'nut', pl: 'nuts' }, 'food', { cefr: 'A2' }),
  noun('kugel', 'Kugel', 'f', 'Kugeln', { sg: 'scoop', pl: 'scoops' }, 'food', { cefr: 'A2' }),
];

const is = (prop: string, value: boolean | number = true): Predicate => ({
  kind: 'is',
  prop,
  value,
});
const noMilk = is('milk', false);

/** A flavour: name, menu line, facts, colour; `item` = learning item if not the id. */
const flavour = (
  id: string,
  name: string,
  info: string,
  props: Record<string, boolean | number>,
  color: string,
  extra: {
    item?: string;
    unlock?: ActivityPackInput['parts'][number]['unlock'];
    source?: string;
  } = {},
): ActivityPackInput['parts'][number] => ({
  id,
  slot: 'kugeln',
  itemId: extra.item ?? id,
  name,
  info,
  props,
  color,
  ...(extra.unlock ? { unlock: extra.unlock } : {}),
  ...(extra.source ? { source: extra.source } : {}),
});

/** A topping with its dative (mit …), accusative (ohne …) and genitive (statt …) phrases. */
const topping = (
  id: string,
  name: string,
  forms: { dat: string; acc: string; gen: string },
  props: Record<string, boolean | number>,
  color: string,
  extra: {
    item?: string;
    unlock?: ActivityPackInput['parts'][number]['unlock'];
    source?: string;
  } = {},
): ActivityPackInput['parts'][number] => ({
  id,
  slot: 'toppings',
  ...(extra.item !== undefined ? { itemId: extra.item } : {}),
  name,
  phrases: forms,
  props,
  color,
  ...(extra.unlock ? { unlock: extra.unlock } : {}),
  ...(extra.source ? { source: extra.source } : {}),
});

const person = (
  id: string,
  nom: string,
  acc: string,
  dat: string,
  hue: number,
  small = false,
): ActivityPackInput['people'][number] => ({
  id,
  name: { nom, acc, dat },
  sprite: 'besucher',
  hue,
  ...(small ? { small } : {}),
});

/** The plain containers (the ones a child's question names). */
const basic = is('basic');

/**
 * Eis-Labor: the ice cream stand as a counter. Visitors order in German, from
 * A2 (one twist per order) to B2 (conditions, references, descriptions); the
 * player builds each ice cream and hands it to the right person.
 */
export const eisLabor: ActivityPackInput = {
  id: 'eis-labor',
  name: { target: 'Eis-Labor', base: 'Ice cream counter' },
  hosts: ['eisstand'],
  look: 'ice-cream',
  slots: [
    { kind: 'one', id: 'behaelter', label: 'Behälter' },
    { kind: 'many', id: 'kugeln', label: 'Sorten', max: 3, unit: { sg: 'Kugel', pl: 'Kugeln' } },
    { kind: 'set', id: 'toppings', label: 'Toppings' },
  ],
  parts: [
    {
      id: 'becher',
      slot: 'behaelter',
      itemId: 'becher',
      name: 'Becher',
      phrases: { in: 'im Becher', In: 'Im Becher' },
      props: { basic: true },
      color: '#ffffff',
    },
    {
      id: 'waffel',
      slot: 'behaelter',
      itemId: 'waffel',
      name: 'Waffel',
      phrases: { in: 'in der Waffel', In: 'In der Waffel' },
      props: { basic: true, cone: true },
      color: '#d9a05b',
    },
    {
      id: 'schokowaffel',
      slot: 'behaelter',
      name: 'Schokowaffel',
      phrases: { in: 'in der Schokowaffel', In: 'In der Schokowaffel' },
      props: { cone: true },
      color: '#6b3f26',
      unlock: { kind: 'reputation', min: 25 },
      source: 'Reputation 25',
    },
    flavour(
      'vanille',
      'Vanille',
      'Milcheis, cremig',
      { milk: true, creamy: true, sweet: 2, sour: 0 },
      '#f6e7b0',
    ),
    flavour(
      'schokolade',
      'Schokolade',
      'Milcheis, cremig',
      { milk: true, creamy: true, sweet: 3, sour: 0 },
      '#7a4a2e',
    ),
    flavour(
      'erdbeere',
      'Erdbeere',
      'Milcheis, fruchtig',
      { milk: true, fruity: true, sweet: 2, sour: 1 },
      '#f29ab0',
    ),
    flavour(
      'zitrone',
      'Zitrone',
      'Sorbet ohne Milch, sauer',
      { fruity: true, sweet: 1, sour: 3 },
      '#f4e163',
    ),
    flavour(
      'himbeere',
      'Himbeere',
      'Sorbet ohne Milch, fruchtig, etwas sauer',
      { fruity: true, sweet: 2, sour: 2 },
      '#d94d7a',
    ),
    flavour(
      'kokos',
      'Kokos',
      'ohne Milch, cremig',
      { creamy: true, sweet: 2, sour: 0 },
      '#f4f1ea',
      {
        item: 'kokosnuss',
      },
    ),
    flavour(
      'pistazie',
      'Pistazie',
      'Milcheis mit Nüssen, cremig',
      { milk: true, nuts: true, creamy: true, sweet: 2, sour: 0 },
      '#a8c97f',
      {
        unlock: { kind: 'reputation', min: 10 },
        source: 'Reputation 10: a regular brings the recipe',
      },
    ),
    flavour(
      'mango',
      'Mango',
      'Sorbet ohne Milch, fruchtig',
      { fruity: true, sweet: 3, sour: 1 },
      '#ffb347',
      {
        unlock: { kind: 'structure', id: 'tropenhaus' },
        source: 'Build the tropical house',
      },
    ),
    flavour(
      'banane',
      'Banane',
      'Milcheis, fruchtig, cremig',
      { milk: true, fruity: true, creamy: true, sweet: 3, sour: 0 },
      '#f7e08a',
      {
        unlock: { kind: 'structure', id: 'tropenhaus' },
        source: 'Build the tropical house',
      },
    ),
    flavour(
      'honig',
      'Honig',
      'Milcheis mit Honig, cremig',
      { milk: true, creamy: true, sweet: 3, sour: 0 },
      '#e9b44c',
      {
        unlock: { kind: 'structure', id: 'bauernhof' },
        source: 'Build the farm',
      },
    ),
    flavour(
      'heidelbeere',
      'Heidelbeere',
      'Joghurteis, fruchtig',
      { milk: true, fruity: true, sweet: 2, sour: 1 },
      '#6f6fc8',
      {
        unlock: { kind: 'structure', id: 'polarwelt' },
        source: 'Build the polar world',
      },
    ),
    topping(
      'sahne',
      'Sahne',
      { dat: 'Sahne', acc: 'Sahne', gen: 'der Sahne' },
      { milk: true },
      '#fffdf6',
      {
        item: 'sahne',
      },
    ),
    topping(
      'streusel',
      'Streusel',
      { dat: 'bunten Streuseln', acc: 'Streusel', gen: 'der Streusel' },
      {},
      '#e0457b',
      {
        item: 'streusel',
      },
    ),
    topping(
      'schokososse',
      'Schokosoße',
      { dat: 'Schokosoße', acc: 'Schokosoße', gen: 'der Schokosoße' },
      { milk: true },
      '#5a3320',
    ),
    topping(
      'nuesse',
      'Nüsse',
      { dat: 'Nüssen', acc: 'Nüsse', gen: 'der Nüsse' },
      { nuts: true },
      '#b07a45',
      {
        item: 'nuss',
      },
    ),
    topping(
      'karamell',
      'Karamellsoße',
      { dat: 'Karamellsoße', acc: 'Karamellsoße', gen: 'der Karamellsoße' },
      { milk: true },
      '#c98a3b',
      {
        unlock: { kind: 'reputation', min: 50 },
        source: 'Reputation 50',
      },
    ),
  ],
  board: {
    title: 'Unsere Sorten',
    slot: 'kugeln',
    columns: [
      { prop: 'sweet', label: 'Süße', max: 3 },
      { prop: 'sour', label: 'Säure', max: 3 },
    ],
  },
  people: [
    person('kunde', 'der Kunde', 'den Kunden', 'dem Kunden', 140),
    person('kundin', 'die Kundin', 'die Kundin', 'der Kundin', 220),
    person('mutter', 'die Mutter', 'die Mutter', 'der Mutter', 300),
    person('vater', 'der Vater', 'den Vater', 'dem Vater', 180),
    person('tochter', 'die Tochter', 'die Tochter', 'der Tochter', 30, true),
    person('junge', 'der Junge', 'den Jungen', 'dem Jungen', 100, true),
    person('kind', 'das Kind', 'das Kind', 'dem Kind', 40, true),
    person('oma', 'die Oma', 'die Oma', 'der Oma', 60),
    person('rossi', 'Herr Rossi', 'Herrn Rossi', 'Herrn Rossi', 0),
  ],
  lines: {
    wrongOne: 'Ich wollte es {want.in}, nicht {got.in}!',
    count: 'Ich wollte doch {want}, nicht {got}!',
    missingMany: 'Ich wollte doch {want}!',
    missingSet: 'Mit {want.dat}, bitte!',
    extraSet: 'Ohne {got.acc}, bitte!',
    unwanted: 'Nein, {got} wollte ich nicht.',
    forOther: 'Das ist doch das Eis für {other.acc}!',
    confused: 'Hä? Was meinst du?',
    thanks: [
      'Danke, perfekt!',
      'Genau so, vielen Dank!',
      'Wunderbar, danke schön!',
      'Mmh, lecker – danke!',
    ],
    numbers: ['gar keine', 'eine', 'zwei', 'drei'],
  },
  templates: [
    // ------------------------------------------------------------ A2: one twist
    {
      id: 'a2-umentschieden',
      level: 'A2',
      concepts: ['syntax.negation', 'morphology.plural'],
      cast: { kunde: 'kunde' },
      vars: {
        a: { slot: 'kugeln' },
        b: { slot: 'kugeln' },
        c: { slot: 'behaelter', where: [basic] },
        s: { slot: 'toppings' },
      },
      text: 'Zwei Kugeln {a} {c.in}, bitte. *Ach nein* – *eine* Kugel {a} und *eine Kugel {b}*. Und *keine* {s.acc}, bitte!',
      wants: {
        kunde: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'a' }, { var: 'b' }] },
          set: { toppings: [] },
        },
      },
      complaints: { kunde: [{ var: 's', say: 'Ich hab doch „keine {s.acc}“ gesagt!' }] },
      trap: 'Copying gives two scoops of {a} with {s}. The order changes halfway, and „keine {s.acc}“ contains the topping’s name.',
    },
    {
      id: 'a2-gleiche',
      level: 'A2',
      concepts: ['grammar.possessives', 'grammar.pronouns'],
      cast: { mutter: 'mutter', junge: 'junge' },
      vars: {
        a: { slot: 'kugeln' },
        c: { slot: 'behaelter', where: [basic] },
        d: { slot: 'behaelter', where: [basic] },
        s: { slot: 'toppings' },
      },
      text: 'Für mich eine Kugel {a} {c.in}. *Mein Sohn* möchte *das Gleiche*, aber *{d.in}* und mit {s.dat}.',
      wants: {
        mutter: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'a' }] },
          set: { toppings: [] },
        },
        junge: {
          one: { behaelter: { var: 'd' } },
          many: { kugeln: [{ var: 'a' }] },
          set: { toppings: [{ var: 's' }] },
        },
      },
      trap: 'Two ice creams for two people. „Das Gleiche“ points back to the mother’s order, and each one has to go to the right person.',
    },
    {
      id: 'a2-kind',
      level: 'A2',
      concepts: ['syntax.questions', 'grammar.case'],
      cast: { kind: 'kind' },
      vars: {
        a: { slot: 'kugeln' },
        b: { slot: 'kugeln' },
        c: { slot: 'behaelter', where: [basic] },
        s: { slot: 'toppings' },
      },
      text: 'Eis!',
      ask: [
        {
          options: [
            'Welche Sorte möchtest du?',
            'Welcher Sorte möchtest du?',
            'Welche Sorte möchtest dich?',
          ],
          answer: '{b}! Nein … *{a}*! Eine Kugel.',
        },
        {
          options: [
            'Im Becher oder in der Waffel?',
            'Im Becher oder im Waffel?',
            'In der Becher oder in der Waffel?',
          ],
          answer: '*{c.In}*! Mit ganz viel {s.dat}!',
        },
      ],
      wants: {
        kind: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'a' }] },
          set: { toppings: [{ var: 's' }] },
        },
      },
      complaints: { kind: [{ var: 'b', say: 'Nein, nicht {b}! {a}!' }] },
      trap: 'Nothing to copy: you ask (choosing the correctly formed question), and the child changes its mind in the answer.',
    },
    {
      id: 'a2-ohne',
      level: 'A2',
      concepts: ['grammar.prepositions', 'grammar.case'],
      cast: { kundin: 'kundin' },
      vars: {
        a: { slot: 'kugeln' },
        b: { slot: 'kugeln' },
        c: { slot: 'behaelter' },
        s: { slot: 'toppings' },
        t: { slot: 'toppings' },
      },
      text: 'Zwei Kugeln: {a} und {b}, {c.in} – *ohne* {s.acc}, aber *mit* {t.dat}.',
      wants: {
        kundin: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'a' }, { var: 'b' }] },
          set: { toppings: [{ var: 't' }] },
        },
      },
      complaints: { kundin: [{ var: 's', say: 'Ohne {s.acc}, hab ich gesagt!' }] },
      trap: 'Both toppings are named: „ohne“ takes one away, „mit“ adds the other.',
    },
    // ------------------------------------------------------------ B1: meaning over names
    {
      id: 'b1-keine-milch',
      level: 'B1',
      concepts: ['grammar.comparison', 'syntax.negation'],
      cast: { kundin: 'kundin' },
      vars: {
        z: { slot: 'kugeln', where: [{ kind: 'most', prop: 'sour' }] },
        c: { slot: 'behaelter' },
      },
      text: 'Ich *vertrage keine Milch*. Zwei Kugeln, bitte – etwas *Fruchtiges*, aber *nicht so sauer wie {z}*. {c.In}, *ohne alles*.',
      wants: {
        kundin: {
          one: { behaelter: { var: 'c' } },
          many: {
            kugeln: [
              { where: [noMilk, is('fruity'), { kind: 'below', prop: 'sour', than: 'z' }] },
              { where: [noMilk, is('fruity'), { kind: 'below', prop: 'sour', than: 'z' }] },
            ],
          },
          set: { toppings: [] },
          miss: 'Hm, das passt nicht zu dem, was ich gesagt habe.',
        },
      },
      complaints: {
        kundin: [
          { where: [is('milk')], say: 'Da ist doch Milch drin!' },
          { var: 'z', say: '{z} ist mir zu sauer!' },
        ],
      },
      trap: 'No flavour is named except the one she doesn’t want. The menu board decides: fruity, no milk, less sour than {z}.',
    },
    {
      id: 'b1-familie',
      level: 'B1',
      concepts: ['grammar.possessives', 'grammar.pronouns', 'grammar.case'],
      cast: { mutter: 'mutter', tochter: 'tochter', vater: 'vater' },
      vars: {
        a: { slot: 'kugeln' },
        b: { slot: 'kugeln' },
        c: { slot: 'behaelter' },
        d: { slot: 'behaelter' },
        s: { slot: 'toppings' },
      },
      text: '*Meine Tochter* bekommt eine Kugel {a} {c.in}. *Ich* nehme *das Gleiche wie sie*, aber {d.in}. Und *meinem Mann* geben Sie bitte zwei Kugeln {b} mit {s.dat} – *ihm* ist egal, worin.',
      wants: {
        tochter: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'a' }] },
          set: { toppings: [] },
        },
        mutter: {
          one: { behaelter: { var: 'd' } },
          many: { kugeln: [{ var: 'a' }] },
          set: { toppings: [] },
        },
        vater: {
          many: { kugeln: [{ var: 'b' }, { var: 'b' }] },
          set: { toppings: [{ var: 's' }] },
        },
      },
      trap: 'Three people, named only by possessives and pronouns: meine Tochter, ich, das Gleiche wie sie, meinem Mann, ihm.',
    },
    {
      id: 'b1-statt',
      level: 'B1',
      concepts: ['grammar.comparison', 'grammar.prepositions'],
      cast: { kunde: 'kunde' },
      vars: {
        z: { slot: 'kugeln', where: [{ kind: 'most', prop: 'sour' }] },
        m: { slot: 'kugeln', where: [{ kind: 'below', prop: 'sour', than: 'z' }] },
        c: { slot: 'behaelter' },
        d: { slot: 'behaelter' },
      },
      text: 'Eine Kugel {z} {c.in} … *oder doch lieber {d.in}*? Ja. Und *statt* {z} nehme ich {m} – {z} ist mir *zu sauer*. Ach, und *noch eine* Kugel {m} dazu.',
      wants: {
        kunde: {
          one: { behaelter: { var: 'd' } },
          many: { kugeln: [{ var: 'm' }, { var: 'm' }] },
          set: { toppings: [] },
        },
      },
      complaints: { kunde: [{ var: 'z', say: '{z} ist mir doch zu sauer!' }] },
      trap: 'Every noun you would copy ({z}, the first container) is the wrong one: lieber, statt and noch eine change the order.',
    },
    // ------------------------------------------------------------ B2: reasoning in German
    {
      id: 'b2-ausverkauft',
      level: 'B2',
      concepts: ['syntax.subordinate-clauses', 'syntax.negation'],
      cast: { kunde: 'kunde' },
      vars: {
        x: { slot: 'kugeln', soldOut: true },
        b: { slot: 'kugeln' },
        v: { slot: 'kugeln', where: [is('milk')] },
        c: { slot: 'behaelter' },
        s: { slot: 'toppings' },
      },
      text: 'Zwei Kugeln {x} {c.in}, bitte. – Was, *ausverkauft*? Dann nehme ich {b}, *vorausgesetzt*, das ist *ohne Milch*. *Andernfalls* {v}, aber dann *mit* {s.dat}.',
      wants: {
        kunde: {
          if: { var: 'b', where: [noMilk] },
          then: {
            one: { behaelter: { var: 'c' } },
            many: { kugeln: [{ var: 'b' }, { var: 'b' }] },
            set: { toppings: [] },
          },
          else: {
            one: { behaelter: { var: 'c' } },
            many: { kugeln: [{ var: 'v' }, { var: 'v' }] },
            set: { toppings: [{ var: 's' }] },
          },
        },
      },
      trap: 'A condition only the menu board settles: whether {b} has milk decides between {b} and {v} with {s}.',
    },
    {
      id: 'b2-stammkunde',
      level: 'B2',
      concepts: ['syntax.subordinate-clauses', 'grammar.preterite'],
      cast: { rossi: 'rossi' },
      vars: {
        p: { slot: 'kugeln' },
        k: { slot: 'kugeln' },
        c: { slot: 'behaelter' },
        s: { slot: 'toppings' },
        n: { slot: 'toppings' },
      },
      note: 'Mein Notizbuch – letzter Dienstag, Herr Rossi: zwei Kugeln {p} {c.in}, mit {s.dat}. Ich habe ihm {k} empfohlen.',
      text: 'Buongiorno! *Wie letztes Mal*, bitte – nur dass ich *statt {s.gen}* lieber {n.acc} *hätte*. Und *eine Kugel mehr*, von der Sorte, *die Sie mir damals empfohlen hatten*.',
      wants: {
        rossi: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'p' }, { var: 'p' }, { var: 'k' }] },
          set: { toppings: [{ var: 'n' }] },
          miss: 'Hm, das ist nicht wie letztes Mal. Schauen Sie doch in Ihr Notizbuch.',
        },
      },
      complaints: { rossi: [{ var: 's', say: 'Statt {s.gen}, hatte ich gesagt!' }] },
      trap: 'The order only refers to things: your notebook and your own recommendation (Plusquamperfekt, Konjunktiv II, a relative clause).',
    },
    {
      id: 'b2-grossfamilie',
      level: 'B2',
      concepts: ['grammar.case', 'grammar.pronouns', 'grammar.comparison'],
      cast: { vater: 'vater', oma: 'oma', junge: 'junge' },
      vars: {
        x: { slot: 'kugeln', soldOut: true },
        v: { slot: 'kugeln' },
        c: { slot: 'behaelter' },
        d: { slot: 'behaelter' },
        s: { slot: 'toppings' },
      },
      text: '*Meiner Mutter* bitte eine Kugel {v} {c.in}, *ohne* {s.acc} – das darf sie nicht. *Dem Jungen* geben Sie, *was sie hat*, nur {d.in}. Und *mir*, *sofern* noch {x} da ist, zwei davon – *ansonsten* zwei Kugeln von dem, was *am wenigsten süß* ist.',
      wants: {
        oma: {
          one: { behaelter: { var: 'c' } },
          many: { kugeln: [{ var: 'v' }] },
          set: { toppings: [] },
        },
        junge: {
          one: { behaelter: { var: 'd' } },
          many: { kugeln: [{ var: 'v' }] },
          set: { toppings: [] },
        },
        vater: {
          many: {
            kugeln: [
              { where: [{ kind: 'least', prop: 'sweet' }] },
              { where: [{ kind: 'least', prop: 'sweet' }] },
            ],
          },
          set: { toppings: [] },
          miss: 'Hm, das ist aber nicht das am wenigsten Süße.',
        },
      },
      complaints: { oma: [{ var: 's', say: '{s.acc} darf ich doch nicht!' }] },
      trap: 'Dative forms pick the person (meiner Mutter = die Oma, dem Jungen, mir), „was sie hat“ points back, and with {x} sold out the fallback needs the sweetness column.',
    },
    {
      id: 'b2-feinschmecker',
      level: 'B2',
      concepts: ['grammar.comparison', 'syntax.subordinate-clauses'],
      cast: { kundin: 'kundin' },
      vars: { c: { slot: 'behaelter' } },
      text: 'Ich hätte gern etwas, das *weder Milch noch Nüsse* enthält, *möglichst cremig* – und dazu eine Kugel, die *fruchtiger* ist als die erste, aber *nicht sauer*. Beides {c.in}; *Toppings lasse ich weg*.',
      wants: {
        kundin: {
          one: { behaelter: { var: 'c' } },
          many: {
            kugeln: [
              { where: [noMilk, is('nuts', false), is('creamy')] },
              { where: [noMilk, is('fruity'), { kind: 'atMost', prop: 'sour', value: 1 }] },
            ],
          },
          set: { toppings: [] },
          miss: 'Hm, das passt nicht ganz zu dem, was ich beschrieben habe.',
        },
      },
      complaints: {
        kundin: [
          { where: [is('milk')], say: 'Da ist doch Milch drin!' },
          { where: [is('nuts')], say: 'Nüsse? Auf keinen Fall!' },
        ],
      },
      trap: 'Two descriptions to work out on the board: no milk, no nuts and creamy; then fruity but not sour.',
    },
  ],
};
