import type { Rng } from '../shared/rng.js';
import { cefrRank, type Cefr } from '../language/items.js';
import {
  ActivityPackSchema,
  type ActivityPack,
  type ActivityPackInput,
  type Entry,
  type OrderTemplate,
  type Part,
  type Person,
  type Predicate,
  type ActivitySlot,
  type Want,
  type Wish,
} from './schema.js';

/** What is in each slot of a build: part ids (a `one` slot holds at most one). */
export type Build = Readonly<Record<string, readonly string[]>>;

/** A wish with its variables and descriptions turned into sets of allowed part ids. */
export interface ResolvedWish {
  readonly one: Readonly<Record<string, readonly string[]>>;
  /** Per `many` slot: one allowed set per wanted part. */
  readonly many: Readonly<Record<string, readonly (readonly string[])[]>>;
  /** Per `set` slot: one allowed set per wanted part (exactly these, nothing more). */
  readonly set: Readonly<Record<string, readonly (readonly string[])[]>>;
  /** Parts that make this person complain, with what they say. */
  readonly complaints: readonly { readonly parts: readonly string[]; readonly say: string }[];
  readonly miss?: string;
}

/** A generated order: plain data, so it can be kept, shown and checked. */
export interface Order {
  readonly activityId: string;
  readonly templateId: string;
  readonly level: Cefr;
  readonly concepts: readonly string[];
  /** Target-language text; `*…*` marks the words that matter. */
  readonly text: string;
  readonly note?: string;
  readonly trap?: string;
  readonly ask?: readonly { readonly options: readonly string[]; readonly answer: string }[];
  /** People at the counter in order, by role. */
  readonly roles: readonly { readonly role: string; readonly person: string }[];
  readonly speaker: string;
  readonly soldOut: readonly string[];
  readonly wants: Readonly<Record<string, ResolvedWish>>;
  /** Learning items featured (the parts the variables picked). */
  readonly itemIds: readonly string[];
}

/** A validated pack with lookups. */
export interface LoadedActivity {
  readonly pack: ActivityPack;
  slot(id: string): ActivitySlot | undefined;
  part(id: string): Part | undefined;
  person(id: string): Person | undefined;
}

/**
 * Parses and checks an activity pack. `hasItem` tells whether a learning item
 * exists (parts may name one). Throws with every problem found.
 */
export function loadActivity(
  input: ActivityPackInput,
  hasItem: (id: string) => boolean = () => true,
): LoadedActivity {
  const pack = ActivityPackSchema.parse(input);
  const problems = activityProblems(pack, hasItem);
  if (problems.length > 0) {
    throw new Error(`activity "${pack.id}" is invalid:\n- ${problems.join('\n- ')}`);
  }
  const slots = new Map(pack.slots.map((s) => [s.id, s]));
  const parts = new Map(pack.parts.map((p) => [p.id, p]));
  const people = new Map(pack.people.map((p) => [p.id, p]));
  return {
    pack,
    slot: (id) => slots.get(id),
    part: (id) => parts.get(id),
    person: (id) => people.get(id),
  };
}

function activityProblems(pack: ActivityPack, hasItem: (id: string) => boolean): string[] {
  const out: string[] = [];
  const unique = (what: string, ids: readonly string[]): void => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) out.push(`duplicate ${what} "${id}"`);
      seen.add(id);
    }
  };
  unique(
    'slot',
    pack.slots.map((s) => s.id),
  );
  unique(
    'part',
    pack.parts.map((p) => p.id),
  );
  unique(
    'person',
    pack.people.map((p) => p.id),
  );
  unique(
    'template',
    pack.templates.map((t) => t.id),
  );
  const slots = new Map(pack.slots.map((s) => [s.id, s]));
  const persons = new Set(pack.people.map((p) => p.id));
  for (const p of pack.parts) {
    if (!slots.has(p.slot)) out.push(`part "${p.id}": unknown slot "${p.slot}"`);
    if (p.itemId !== undefined && !hasItem(p.itemId)) {
      out.push(`part "${p.id}": unknown item "${p.itemId}"`);
    }
  }
  if (pack.board && slots.get(pack.board.slot)?.kind !== 'many') {
    out.push(`board: "${pack.board.slot}" is not a many slot`);
  }
  const maxMany = Math.max(0, ...pack.slots.map((s) => (s.kind === 'many' ? s.max : 0)));
  if (pack.lines.numbers.length <= maxMany) out.push(`lines.numbers must go up to ${maxMany}`);
  for (const t of pack.templates) {
    const at = `template "${t.id}"`;
    const roles = Object.keys(t.cast);
    for (const [role, person] of Object.entries(t.cast)) {
      if (!persons.has(person)) out.push(`${at}: role "${role}" is unknown person "${person}"`);
    }
    if (t.speaker !== undefined && !roles.includes(t.speaker)) {
      out.push(`${at}: speaker "${t.speaker}" is not in the cast`);
    }
    for (const role of [...Object.keys(t.wants), ...Object.keys(t.complaints)]) {
      if (!roles.includes(role)) out.push(`${at}: "${role}" is not in the cast`);
    }
    for (const role of roles) {
      if (!(role in t.wants)) out.push(`${at}: no wish for "${role}"`);
    }
    const declared: string[] = [];
    const varRef = (name: string, where: string, earlier = false): void => {
      const known = earlier ? declared : Object.keys(t.vars);
      if (!known.includes(name)) out.push(`${at}: ${where} refers to unknown variable "${name}"`);
    };
    const preds = (list: readonly Predicate[], where: string, earlier = false): void => {
      for (const p of list) {
        if (p.kind === 'below' || p.kind === 'above') varRef(p.than, where, earlier);
        if (p.kind === 'not') varRef(p.var, where, earlier);
      }
    };
    for (const [name, v] of Object.entries(t.vars)) {
      if (!slots.has(v.slot)) out.push(`${at}: variable "${name}" has unknown slot "${v.slot}"`);
      preds(v.where, `variable "${name}"`, true);
      declared.push(name);
    }
    const entries = (list: readonly Entry[], where: string): void => {
      for (const e of list) {
        if ('var' in e) varRef(e.var, where);
        else preds(e.where, where);
      }
    };
    const wish = (w: Wish, where: string): void => {
      for (const [slot, e] of Object.entries(w.one)) {
        if (slots.get(slot)?.kind !== 'one')
          out.push(`${at}: ${where}: "${slot}" is not a one slot`);
        entries([e], where);
      }
      for (const [slot, list] of Object.entries(w.many)) {
        const s = slots.get(slot);
        if (s?.kind !== 'many') out.push(`${at}: ${where}: "${slot}" is not a many slot`);
        else if (list.length > s.max) out.push(`${at}: ${where}: more than ${s.max} in "${slot}"`);
        entries(list, where);
      }
      for (const [slot, list] of Object.entries(w.set)) {
        if (slots.get(slot)?.kind !== 'set')
          out.push(`${at}: ${where}: "${slot}" is not a set slot`);
        entries(list, where);
      }
    };
    for (const [role, want] of Object.entries(t.wants)) {
      if ('if' in want) {
        varRef(want.if.var, `wish of "${role}"`);
        preds(want.if.where, `wish of "${role}"`);
        wish(want.then, `wish of "${role}"`);
        wish(want.else, `wish of "${role}"`);
      } else wish(want, `wish of "${role}"`);
    }
    for (const [role, list] of Object.entries(t.complaints)) {
      for (const c of list) {
        if (c.var !== undefined) varRef(c.var, `complaint of "${role}"`);
        if (c.where) preds(c.where, `complaint of "${role}"`);
        if (c.var === undefined && !c.where)
          out.push(`${at}: a complaint of "${role}" matches nothing`);
      }
    }
    for (const m of `${t.text} ${t.note ?? ''}`.matchAll(/\{(\w+)(?:\.\w+)?\}/gu)) {
      const name = m[1] ?? '';
      if (!(name in t.vars) && !roles.includes(name))
        out.push(`${at}: text uses unknown "{${name}}"`);
    }
  }
  return out;
}

// ------------------------------------------------------------------ availability

/** What the game knows that decides which parts are available. */
export interface ActivityWorld {
  readonly reputation: number;
  readonly researched: (id: string) => boolean;
  readonly built: (structureId: string) => boolean;
  readonly stars: number;
}

export function partAvailable(part: Part, world: ActivityWorld): boolean {
  const u = part.unlock;
  if (!u) return true;
  switch (u.kind) {
    case 'reputation':
      return world.reputation >= u.min;
    case 'research':
      return world.researched(u.id);
    case 'structure':
      return world.built(u.id);
    case 'stars':
      return world.stars >= u.min;
    default: {
      const _exhaustive: never = u;
      return _exhaustive;
    }
  }
}

export function availableParts(activity: LoadedActivity, world: ActivityWorld): Set<string> {
  return new Set(activity.pack.parts.filter((p) => partAvailable(p, world)).map((p) => p.id));
}

// ------------------------------------------------------------------ predicates

const numberProp = (p: Part, prop: string): number | undefined => {
  const v = p.props[prop];
  return typeof v === 'number' ? v : undefined;
};

/** A missing boolean prop counts as false; a missing number matches no number. */
function propIs(p: Part, prop: string, value: boolean | number): boolean {
  const v = p.props[prop];
  return typeof value === 'boolean' ? (v ?? false) === value : v === value;
}

/** Parts among `candidates` that fit every predicate (extremes taken last). */
export function filterParts(
  candidates: readonly Part[],
  predicates: readonly Predicate[],
  bound: Readonly<Record<string, Part>>,
): Part[] {
  let out = candidates.filter((p) =>
    predicates.every((q) => {
      switch (q.kind) {
        case 'is':
          return propIs(p, q.prop, q.value);
        case 'atMost':
        case 'atLeast': {
          const a = numberProp(p, q.prop);
          if (a === undefined) return false;
          return q.kind === 'atMost' ? a <= q.value : a >= q.value;
        }
        case 'below':
        case 'above': {
          const other = bound[q.than];
          const a = numberProp(p, q.prop);
          const b = other ? numberProp(other, q.prop) : undefined;
          if (a === undefined || b === undefined) return false;
          return q.kind === 'below' ? a < b : a > b;
        }
        case 'not':
          return bound[q.var]?.id !== p.id;
        case 'least':
        case 'most':
          return numberProp(p, q.prop) !== undefined;
        default: {
          const _exhaustive: never = q;
          return _exhaustive;
        }
      }
    }),
  );
  for (const q of predicates) {
    if (q.kind !== 'least' && q.kind !== 'most') continue;
    const values = out.map((p) => numberProp(p, q.prop) ?? 0);
    const best = q.kind === 'least' ? Math.min(...values) : Math.max(...values);
    out = out.filter((p) => numberProp(p, q.prop) === best);
  }
  return out;
}

// ------------------------------------------------------------------ text

/** Something with a name and named forms (a part or a person). */
interface Named {
  readonly name: string;
  readonly forms: Readonly<Record<string, string>>;
}

export const partNamed = (p: Part): Named => ({ name: p.name, forms: p.phrases });
export const personNamed = (p: Person): Named => ({
  name: p.name.nom ?? p.id,
  forms: p.name,
});

/** Fills `{key}` and `{key.form}` from `scope`; unknown keys stay as written. */
export function fillText(text: string, scope: Readonly<Record<string, Named>>): string {
  return text.replace(/\{(\w+)(?:\.(\w+))?\}/gu, (all, key: string, form?: string) => {
    const n = scope[key];
    if (!n) return all;
    return form === undefined ? n.name : (n.forms[form] ?? n.name);
  });
}

/** The text without its `*` emphasis marks. */
export const plainText = (text: string): string => text.replace(/\*/gu, '');

// ------------------------------------------------------------------ generation

export interface ChooseOptions {
  readonly level: Cefr;
  /** 0..1 skill in a grammar concept: weak concepts come up more often. */
  readonly skill: (concept: string) => number;
  readonly rng: Rng;
  /** Template ids to avoid (the last few), if others are possible. */
  readonly avoid?: readonly string[];
}

/** Templates at `level` (or the closest level below with any), weighted towards weak concepts. */
export function chooseTemplate(
  activity: LoadedActivity,
  options: ChooseOptions,
): OrderTemplate | undefined {
  const { templates } = activity.pack;
  const rank = cefrRank(options.level);
  const levels = [...new Set(templates.map((t) => cefrRank(t.level)))]
    .filter((r) => r <= rank)
    .sort((a, b) => b - a);
  const at = levels[0];
  if (at === undefined) return undefined;
  let pool = templates.filter((t) => cefrRank(t.level) === at);
  const fresh = pool.filter((t) => !(options.avoid ?? []).includes(t.id));
  if (fresh.length > 0) pool = fresh;
  const weight = (t: OrderTemplate): number => {
    const mean = t.concepts.reduce((s, c) => s + options.skill(c), 0) / t.concepts.length;
    return 1 + 2 * (1 - Math.min(1, Math.max(0, mean)));
  };
  const total = pool.reduce((s, t) => s + weight(t), 0);
  let roll = options.rng.next() * total;
  return pool.find((t) => (roll -= weight(t)) < 0) ?? pool.at(-1);
}

function pick<T>(list: readonly T[], rng: Rng): T | undefined {
  return list.length === 0 ? undefined : list[Math.floor(rng.next() * list.length)];
}

/** Fills a template once: variables get random parts among the available ones. */
export function instantiateTemplate(
  activity: LoadedActivity,
  t: OrderTemplate,
  available: ReadonlySet<string>,
  rng: Rng,
): Order | undefined {
  const { pack } = activity;
  const bound: Record<string, Part> = {};
  for (const [name, spec] of Object.entries(t.vars)) {
    const taken = new Set(Object.values(bound).map((p) => p.id));
    const candidates = pack.parts.filter(
      (p) => p.slot === spec.slot && available.has(p.id) && !taken.has(p.id),
    );
    const chosen = pick(filterParts(candidates, spec.where, bound), rng);
    if (!chosen) return undefined;
    bound[name] = chosen;
  }
  const soldOut = Object.entries(t.vars)
    .filter(([, v]) => v.soldOut === true)
    .map(([name]) => bound[name]?.id ?? '');
  const usable = pack.parts.filter((p) => available.has(p.id) && !soldOut.includes(p.id));
  const entrySet = (slot: string, e: Entry): string[] => {
    if ('var' in e) {
      const p = bound[e.var];
      return p && !soldOut.includes(p.id) ? [p.id] : [];
    }
    return filterParts(
      usable.filter((p) => p.slot === slot),
      e.where,
      bound,
    ).map((p) => p.id);
  };
  const resolveWish = (w: Wish, role: string): ResolvedWish => ({
    one: Object.fromEntries(Object.entries(w.one).map(([s, e]) => [s, entrySet(s, e)])),
    many: Object.fromEntries(
      Object.entries(w.many).map(([s, list]) => [s, list.map((e) => entrySet(s, e))]),
    ),
    set: Object.fromEntries(
      Object.entries(w.set).map(([s, list]) => [s, list.map((e) => entrySet(s, e))]),
    ),
    complaints: (t.complaints[role] ?? []).map((c) => ({
      parts: pack.parts
        .filter((p) =>
          c.var !== undefined
            ? bound[c.var]?.id === p.id
            : filterParts([p], c.where ?? [], bound).length > 0,
        )
        .map((p) => p.id),
      say: fillText(c.say, scope),
    })),
    ...(w.miss !== undefined ? { miss: fillText(w.miss, scope) } : {}),
  });
  const chooseWish = (want: Want): Wish => {
    if (!('if' in want)) return want;
    const p = bound[want.if.var];
    return p && filterParts([p], want.if.where, bound).length > 0 ? want.then : want.else;
  };
  const roles = Object.entries(t.cast).map(([role, person]) => ({ role, person }));
  const scope: Record<string, Named> = {};
  for (const [name, p] of Object.entries(bound)) scope[name] = partNamed(p);
  for (const { role, person } of roles) {
    const p = activity.person(person);
    if (p) scope[role] = personNamed(p);
  }
  const wants: Record<string, ResolvedWish> = {};
  for (const { role } of roles) {
    const want = t.wants[role];
    if (want) wants[role] = resolveWish(chooseWish(want), role);
  }
  const itemIds = [
    ...new Set(Object.values(bound).flatMap((p) => (p.itemId !== undefined ? [p.itemId] : []))),
  ];
  return {
    activityId: pack.id,
    templateId: t.id,
    level: t.level,
    concepts: t.concepts,
    text: fillText(t.text, scope),
    ...(t.note !== undefined ? { note: fillText(t.note, scope) } : {}),
    ...(t.trap !== undefined ? { trap: fillText(t.trap, scope) } : {}),
    ...(t.ask
      ? {
          ask: t.ask.map((a) => ({
            options: a.options.map((o) => fillText(o, scope)),
            answer: fillText(a.answer, scope),
          })),
        }
      : {}),
    roles,
    speaker: t.speaker ?? roles[0]?.role ?? '',
    soldOut,
    wants,
    itemIds,
  };
}
