import type { CastleContent } from './content.js';
import type { CastleContext } from './draft.js';
import type { CastleText } from './schema.js';
import type { CastleState } from './state.js';

/**
 * Texts the castle writes into its state: raid announcements, the rival's
 * letters and the chronicle, from the pack's templates, in every language
 * the pack gives.
 */

/** Replaces {name} placeholders. */
export function fill(text: string, values: Readonly<Record<string, string | number>>): string {
  return text.replace(/\{(\w+)\}/gu, (all, name: string) =>
    values[name] === undefined ? all : String(values[name]),
  );
}

/** Fills a localized template, language by language. */
export function fillAll(
  text: CastleText,
  values: (lang: string) => Readonly<Record<string, string | number>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [lang, t] of Object.entries(text)) out[lang] = fill(t, values(lang));
  return out;
}

/** The raid announcement and the rival's letter, at the learner's level. */
export function raidTexts(
  c: CastleContent,
  ctx: CastleContext,
  n: number,
  dir: number,
  eta: number,
  ruin = false,
): { text: Record<string, string>; letter: Record<string, string> } {
  const t = c.pack.texts;
  const values = (lang: string): Record<string, string | number> => {
    const days = eta === 1 ? t.days.one[lang] : t.days.many[lang];
    return {
      n,
      dir: t.directions[dir]?.[lang] ?? '',
      days: fill(days ?? '', { n: eta }),
    };
  };
  return {
    text: fillAll((ruin ? t.raidRuin : t.raid)[ctx.level], values),
    letter: fillAll(t.letter[ctx.level], () => ({ lord: c.pack.lord })),
  };
}

/** What is known of raiders far away: one of two directions. */
export function vagueText(
  c: CastleContent,
  ctx: CastleContext,
  sides: readonly [number, number],
): Record<string, string> {
  const t = c.pack.texts;
  return fillAll(t.raidVague[ctx.level], (lang) => ({
    dir: t.directions[sides[0]]?.[lang] ?? '',
    dir2: t.directions[sides[1]]?.[lang] ?? '',
  }));
}

interface Phrase {
  after: string;
  plain: string;
  en: string;
}

/**
 * The day's chronicle entry in the Präteritum: "Am 5. Tag legten wir eine
 * neue Kachel, und eine Stadt bekam einen vollen Mauerring." The target
 * language uses verb-second phrases after the opening, the base language its
 * own phrases.
 */
export function chronicleEntry(
  c: CastleContent,
  s: CastleState,
  ctx: CastleContext,
): Record<string, string> {
  const ch = c.pack.texts.chronicle;
  const n = s.notes;
  const lines: { phrase: Phrase; values: Record<string, string | number> }[] = [];
  const add = (key: string, values: Record<string, string | number> = {}): void => {
    const phrase = ch.phrases[key];
    if (phrase) lines.push({ phrase, values });
  };
  if (n.placed === 1) add('placed', { n: 1 });
  if (n.placed > 1) add('placedMany', { n: n.placed });
  if (n.citiesClosed > 0) add('cityClosed', { n: n.citiesClosed });
  if (n.roadsClosed > 0) add('roadClosed', { n: n.roadsClosed });
  if (n.built.length > 0) {
    const and = ` ${firstText(ch.and)} `;
    const names = n.built.map((id) => {
      const b = c.building(id);
      return b ? ctx.render('{b:acc.sg.def}', { b: b.itemId }) : id;
    });
    add('built', { buildings: names.join(and), n: names.length });
  }
  if (n.won > 0) add('won', { n: n.won });
  if (n.lost > 0) add('lost', { n: n.lost });
  if (n.taken !== undefined) {
    const castle = c.pack.world.names.find((x) => x.id === n.taken);
    add('taken', { castle: castle?.accusative ?? n.taken, name: castle?.name ?? n.taken });
  }
  if (n.rebuilt !== undefined) {
    const castle = c.pack.world.names.find((x) => x.id === n.rebuilt);
    add('rebuilt', { castle: castle?.accusative ?? n.rebuilt, name: castle?.name ?? n.rebuilt });
  }
  if (n.raid !== undefined) add('raid', { dir: n.raid });
  const day = s.turn;
  const out: Record<string, string> = {};
  for (const [lang, start] of Object.entries(ch.start)) {
    const opening = fill(start, { day });
    if (lines.length === 0) {
      out[lang] = `${opening} ${fill(ch.quiet[lang] ?? '', { day })}`.trim();
      continue;
    }
    const isTarget = lang !== 'en';
    const dirs = c.pack.texts.directions;
    const parts = lines.map(({ phrase, values }, i) => {
      const v = { ...values };
      if (typeof v.dir === 'number') v.dir = dirs[v.dir]?.[lang] ?? '';
      return fill(isTarget ? (i === 0 ? phrase.after : phrase.plain) : phrase.en, v);
    });
    const and = ch.and[lang] ?? 'and';
    let text = `${opening} ${parts[0] ?? ''}`;
    parts.slice(1).forEach((p, i) => {
      text += i === parts.length - 2 ? `, ${and} ${p}` : `, ${p}`;
    });
    out[lang] = `${text}.`;
  }
  return out;
}

/** The target-language text of a localized pair (the first entry that isn't English). */
function firstText(t: CastleText): string {
  return Object.entries(t).find(([lang]) => lang !== 'en')?.[1] ?? Object.values(t)[0] ?? '';
}
