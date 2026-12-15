import {
  partNamed,
  personNamed,
  fillText,
  type Build,
  type LoadedActivity,
  type Order,
  type ResolvedWish,
} from './order.js';

export type MismatchKind =
  | 'wrongOne'
  | 'count'
  | 'complaint'
  | 'extraSet'
  | 'missingMany'
  | 'missingSet'
  | 'unwanted'
  | 'forOther';

/** What is wrong with a handed-over build, and what the customer says about it. */
export interface Mismatch {
  readonly kind: MismatchKind;
  readonly say: string;
}

export type Judgement =
  | { readonly ok: true }
  | { readonly ok: false; readonly role: string; readonly mismatch: Mismatch };

const plain = (name: string): { name: string; forms: Record<string, string> } => ({
  name,
  forms: {},
});

/**
 * Pairs parts with wanted entries (each entry an allowed set), as many as
 * possible. Returns, per entry, the index of its part or -1.
 */
function matchEntries(got: readonly string[], entries: readonly (readonly string[])[]): number[] {
  const byEntry = entries.map(() => -1);
  const tryPart = (i: number, seen: Set<number>): boolean => {
    for (let j = 0; j < entries.length; j++) {
      if (seen.has(j) || !(entries[j] ?? []).includes(got[i] ?? '')) continue;
      seen.add(j);
      const holder = byEntry[j] ?? -1;
      if (holder === -1 || tryPart(holder, seen)) {
        byEntry[j] = i;
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < got.length; i++) tryPart(i, new Set());
  return byEntry;
}

/** The first thing wrong with `build` for this wish, or null if it is what was wanted. */
export function judgeWish(
  activity: LoadedActivity,
  wish: ResolvedWish,
  build: Build,
): Mismatch | null {
  const { lines } = activity.pack;
  const named = (id: string): { name: string; forms: Readonly<Record<string, string>> } => {
    const p = activity.part(id);
    return p ? partNamed(p) : plain(id);
  };
  const say = (
    kind: MismatchKind,
    text: string,
    scope: Parameters<typeof fillText>[1],
  ): Mismatch => ({
    kind,
    say: fillText(text, scope),
  });
  const unwanted = (id: string): Mismatch =>
    wish.miss !== undefined
      ? { kind: 'unwanted', say: wish.miss }
      : say('unwanted', lines.unwanted, { got: named(id) });

  for (const [slot, allowed] of Object.entries(wish.one)) {
    const got = build[slot]?.[0];
    if (got !== undefined && allowed.includes(got)) continue;
    const want = allowed.length === 1 ? allowed[0] : undefined;
    if (want !== undefined && got !== undefined) {
      return say('wrongOne', lines.wrongOne, { want: named(want), got: named(got) });
    }
    return unwanted(got ?? '');
  }
  for (const [slot, entries] of Object.entries(wish.many)) {
    const got = build[slot] ?? [];
    if (got.length === entries.length) continue;
    const s = activity.slot(slot);
    const n = entries.length;
    const unit = s?.kind === 'many' ? (n === 1 ? s.unit.sg : s.unit.pl) : '';
    const word = (k: number): string => lines.numbers[k] ?? String(k);
    return say('count', lines.count, {
      want: plain(`${word(n)} ${unit}`.trim()),
      got: plain(word(got.length)),
    });
  }
  const all = Object.values(build).flat();
  for (const c of wish.complaints) {
    if (all.some((id) => c.parts.includes(id))) return { kind: 'complaint', say: c.say };
  }
  const setMatches = Object.entries(wish.set).map(([slot, entries]) => {
    const got = build[slot] ?? [];
    return { got, entries, byEntry: matchEntries(got, entries) };
  });
  for (const { got, byEntry } of setMatches) {
    const extra = got.find((_, i) => !byEntry.includes(i));
    if (extra !== undefined) return say('extraSet', lines.extraSet, { got: named(extra) });
  }
  for (const [slot, entries] of Object.entries(wish.many)) {
    const got = build[slot] ?? [];
    const byEntry = matchEntries(got, entries);
    const open = entries.findIndex((_, j) => byEntry[j] === -1);
    if (open === -1) continue;
    const entry = entries[open] ?? [];
    const exact = entry.length === 1 ? entry[0] : undefined;
    if (exact !== undefined && wish.miss === undefined) {
      return say('missingMany', lines.missingMany, { want: named(exact) });
    }
    const stray = got.find((_, i) => !byEntry.includes(i));
    return unwanted(stray ?? got[0] ?? '');
  }
  for (const { entries, byEntry } of setMatches) {
    const open = entries.findIndex((_, j) => byEntry[j] === -1);
    if (open === -1) continue;
    const entry = entries[open] ?? [];
    const exact = entry.length === 1 ? entry[0] : undefined;
    if (exact !== undefined) return say('missingSet', lines.missingSet, { want: named(exact) });
    return { kind: 'unwanted', say: wish.miss ?? fillText(lines.unwanted, { got: plain('') }) };
  }
  return null;
}

/**
 * Checks everything handed over, person by person in cast order. A build
 * that is right for someone else gets "that one is for …".
 */
export function judgeOrder(
  activity: LoadedActivity,
  order: Order,
  handed: Readonly<Record<string, Build>>,
): Judgement {
  for (const { role } of order.roles) {
    const wish = order.wants[role];
    const build = handed[role];
    if (!wish || !build) continue;
    const mismatch = judgeWish(activity, wish, build);
    if (!mismatch) continue;
    for (const other of order.roles) {
      const otherWish = order.wants[other.role];
      if (other.role === role || !otherWish || judgeWish(activity, otherWish, build)) continue;
      const person = activity.person(other.person);
      return {
        ok: false,
        role,
        mismatch: {
          kind: 'forOther',
          say: fillText(activity.pack.lines.forOther, {
            other: person ? personNamed(person) : plain(other.role),
          }),
        },
      };
    }
    return { ok: false, role, mismatch };
  }
  return { ok: true };
}

/** Why a build can't be handed over yet: the first slot still missing a part, or null. */
export function missingSlot(activity: LoadedActivity, build: Build): string | null {
  for (const slot of activity.pack.slots) {
    const n = build[slot.id]?.length ?? 0;
    if (slot.kind === 'one' && n !== 1) return slot.id;
    if (slot.kind === 'many' && n < slot.min) return slot.id;
  }
  return null;
}
