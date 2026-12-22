import { parseBase, type CardGrammar, type CustomCard } from './custom.js';

/**
 * Importing word pairs from a CSV file: read the rows, check them, and plan
 * what the import does (new cards, merges into existing ones, skips) so the
 * learner sees a preview before anything is saved. Nothing can check that a
 * translation is right; the checks are about shape.
 */

export interface CsvColumns {
  /** Header names of the target-language column, lower case: `de`, `deutsch`. */
  readonly target: readonly string[];
  readonly base: readonly string[];
}

export interface CsvRow {
  /** 1-based line in the file. */
  readonly line: number;
  readonly target: string;
  readonly base: string;
  /** The row had more delimiters than columns; the rest was kept in `base`. */
  readonly joined: boolean;
  /** Surrounding spaces were removed. */
  readonly trimmed: boolean;
}

export interface CsvTable {
  readonly delimiter: string;
  readonly header: boolean;
  /** The target column came second in the file. */
  readonly swapped: boolean;
  readonly rows: readonly CsvRow[];
  /** Lines with fewer than two fields (empty lines are skipped silently). */
  readonly bad: readonly { readonly line: number; readonly text: string }[];
}

const DELIMITERS = [';', '\t', ','] as const;

/** Reads a two-column CSV text (BOM, quotes and the delimiter are detected). */
export function readCsv(text: string, columns: CsvColumns): CsvTable {
  const lines = text.replace(/^\uFEFF/u, '').split(/\r\n|\n|\r/u);
  const delimiter = detectDelimiter(lines);
  const first = splitLine(lines[0] ?? '', delimiter).map((f) => f.trim().toLowerCase());
  const targetAt = first.findIndex((f) => columns.target.includes(f));
  const baseAt = first.findIndex((f) => columns.base.includes(f));
  const header = targetAt >= 0 || baseAt >= 0;
  const swapped = header && (targetAt === 1 || baseAt === 0);
  const rows: CsvRow[] = [];
  const bad: { line: number; text: string }[] = [];
  lines.forEach((text, i) => {
    if ((header && i === 0) || text.trim() === '') return;
    const fields = splitLine(text, delimiter);
    if (fields.length < 2) {
      bad.push({ line: i + 1, text });
      return;
    }
    // A delimiter inside the text splits it: everything after the first column is one field.
    const one = fields[0] ?? '';
    const rest = fields.slice(1).join(delimiter);
    const [rawTarget, rawBase] = swapped ? [rest, one] : [one, rest];
    const target = rawTarget.trim();
    const base = rawBase.trim();
    rows.push({
      line: i + 1,
      target,
      base,
      joined: fields.length > 2,
      trimmed: target !== rawTarget || base !== rawBase,
    });
  });
  return { delimiter, header, swapped, rows, bad };
}

function detectDelimiter(lines: readonly string[]): string {
  const sample = lines.filter((l) => l.trim() !== '').slice(0, 20);
  let best: string = DELIMITERS[0];
  let bestScore = -1;
  for (const d of DELIMITERS) {
    const score = sample.filter((l) => splitLine(l, d).length >= 2).length;
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

/** Splits one line, honouring double quotes ("" is a quote inside a quoted field). */
function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (ch === delimiter) {
      out.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  out.push(field);
  return out;
}

export type ImportWarning =
  /** A bracket opens and never closes: the text was probably cut off. */
  | 'unclosedBracket'
  /** The target side starts with a capital but the base side reads like a verb. */
  | 'capitalisedVerb'
  /** Extra delimiters were kept as text. */
  | 'joined'
  | 'trimmed'
  /** The base side reads like the target language and vice versa (columns swapped?). */
  | 'swapped'
  /** Another card has the same meaning (typing will accept both, as a synonym). */
  | 'sameMeaning'
  /** The target side is long for typing. */
  | 'long';

/** An existing card or an earlier row of the same import. */
export type RowRef =
  { readonly kind: 'card'; readonly id: string } | { readonly kind: 'row'; readonly line: number };

/** What one row does. */
export type ImportAction =
  | { readonly kind: 'add' }
  /** Same target and base as a card (or an earlier row): nothing to do. */
  | { readonly kind: 'skip'; readonly sameAs: RowRef }
  /** Same target, new meaning: added to that card (or earlier row) as another meaning. */
  | { readonly kind: 'merge'; readonly into: RowRef }
  /** Empty target or base. */
  | { readonly kind: 'error' };

export interface ImportRow {
  readonly row: CsvRow;
  readonly action: ImportAction;
  readonly warnings: readonly ImportWarning[];
}

export interface ImportPlan {
  readonly rows: readonly ImportRow[];
  readonly counts: Readonly<Record<ImportAction['kind'], number>>;
}

export interface ImportOptions {
  readonly grammar: CardGrammar;
  /** Base-language start of a verb meaning (`to `). */
  readonly verbMarker?: string;
  /** Typing gets hard past this many characters in the target side. */
  readonly longTarget?: number;
}

/** A card or earlier row that later rows may match. */
interface Known {
  readonly ref: RowRef;
  readonly base: string;
}

/** Plans an import against the learner's existing cards (all decks: a word lives in one). */
export function planImport(
  table: CsvTable,
  existing: readonly CustomCard[],
  options: ImportOptions,
): ImportPlan {
  const verb = options.verbMarker ?? 'to ';
  const longTarget = options.longTarget ?? 40;
  const byTarget = new Map<string, Known>();
  const meanings = new Map<string, number>();
  for (const c of existing) {
    byTarget.set(key(c.target), { ref: { kind: 'card', id: c.id }, base: c.base });
    countMeaning(meanings, parseBase(c.base, c.target, options.grammar).meaning);
  }
  const rows: ImportRow[] = table.rows.map((row) => {
    const warnings: ImportWarning[] = [];
    if (row.target === '' || row.base === '') return { row, action: { kind: 'error' }, warnings };
    const open = (s: string) => (s.match(/\(/gu)?.length ?? 0) > (s.match(/\)/gu)?.length ?? 0);
    if (open(row.base) || open(row.target)) warnings.push('unclosedBracket');
    if (row.joined) warnings.push('joined');
    if (row.trimmed) warnings.push('trimmed');
    if (/^\p{Lu}/u.test(row.target) && row.base.toLowerCase().startsWith(verb)) {
      warnings.push('capitalisedVerb');
    }
    if (row.target.toLowerCase().startsWith(verb) && !row.base.toLowerCase().startsWith(verb)) {
      warnings.push('swapped');
    }
    if (row.target.length > longTarget) warnings.push('long');

    const k = key(row.target);
    const known = byTarget.get(k);
    const meaning = parseBase(row.base, row.target, options.grammar).meaning;
    if (known) {
      const same = key(known.base) === key(row.base) || key(known.base).includes(key(meaning));
      if (!same) byTarget.set(k, { ...known, base: `${known.base} ${row.base}` });
      return {
        row,
        action: same ? { kind: 'skip', sameAs: known.ref } : { kind: 'merge', into: known.ref },
        warnings,
      };
    }
    if ((meanings.get(key(meaning)) ?? 0) > 0) warnings.push('sameMeaning');
    countMeaning(meanings, meaning);
    byTarget.set(k, { ref: { kind: 'row', line: row.line }, base: row.base });
    return { row, action: { kind: 'add' }, warnings };
  });
  const counts = { add: 0, skip: 0, merge: 0, error: 0 };
  for (const r of rows) counts[r.action.kind]++;
  return { rows, counts };
}

function countMeaning(map: Map<string, number>, meaning: string): void {
  map.set(key(meaning), (map.get(key(meaning)) ?? 0) + 1);
}

function key(text: string): string {
  return text.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase();
}

/**
 * Adds a meaning to a base side: `to begin` + `to start` → `to begin/to start`;
 * kept with the grammar and example around it.
 */
export function mergeBase(
  base: string,
  target: string,
  extra: string,
  grammar: CardGrammar,
): string {
  const old = parseBase(base, target, grammar);
  const add = parseBase(extra, target, grammar);
  if (key(old.raw).includes(key(add.meaning))) return base;
  const at = old.raw.indexOf(old.meaning);
  const merged =
    at >= 0
      ? old.raw.slice(0, at) +
        `${old.meaning}/${add.meaning}` +
        old.raw.slice(at + old.meaning.length)
      : `${old.raw}/${add.meaning}`;
  return old.example === undefined && add.example !== undefined
    ? `${merged} — ${add.example}`
    : merged;
}

export interface ImportResult {
  readonly added: readonly CustomCard[];
  /** Existing cards that got another meaning. */
  readonly updated: readonly CustomCard[];
}

/**
 * Carries out a plan: every new card goes into `deckId` (one deck per import);
 * merges change the existing card wherever it lives.
 */
export function applyImport(
  plan: ImportPlan,
  existing: readonly CustomCard[],
  deckId: string,
  now: number,
  newId: () => string,
  grammar: CardGrammar,
): ImportResult {
  const fromRow = new Map<number, CustomCard>();
  const updated = new Map<string, CustomCard>();
  const cards = new Map(existing.map((c) => [c.id, c]));
  for (const { row, action } of plan.rows) {
    if (action.kind === 'add') {
      fromRow.set(row.line, {
        id: newId(),
        deckId,
        target: row.target,
        base: row.base,
        createdAt: now,
        updatedAt: now,
      });
    } else if (action.kind === 'merge') {
      const into = action.into;
      if (into.kind === 'row') {
        const card = fromRow.get(into.line);
        if (card) {
          fromRow.set(into.line, {
            ...card,
            base: mergeBase(card.base, card.target, row.base, grammar),
          });
        }
      } else {
        const card = updated.get(into.id) ?? cards.get(into.id);
        if (card) {
          updated.set(into.id, {
            ...card,
            base: mergeBase(card.base, card.target, row.base, grammar),
            updatedAt: now,
          });
        }
      }
    }
  }
  return { added: [...fromRow.values()], updated: [...updated.values()] };
}
