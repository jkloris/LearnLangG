import { z } from 'zod';

/**
 * The learner's own word cards, sorted into decks. A card is a target-language
 * side (the answer when typing) and a free base-language side: a word, a
 * meaning, or a whole explanation with grammar and an example. Nothing here
 * knows the languages: the grammar markers come in as `CardGrammar`.
 */

export const MAIN_DECK = 'main';

export const DeckSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.number(),
});
export type Deck = z.infer<typeof DeckSchema>;

export const CustomCardSchema = z.strictObject({
  id: z.string().min(1),
  deckId: z.string().min(1),
  /** Target-language side as typed or imported, e.g. `stoßen (auf)`. */
  target: z.string().min(1),
  /** Base-language side, e.g. `die Spalte (Pl. die Spalten) — gap — Licht fiel …`. */
  base: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type CustomCard = z.infer<typeof CustomCardSchema>;

/** Language-specific markers the parser looks for (from the language pack). */
export interface CardGrammar {
  /** Definite articles that start a noun's citation form: der, die, das. */
  readonly articles: readonly string[];
  /** Words before a plural form: `Pl.`. */
  readonly pluralMarkers: readonly string[];
  /** Notes meaning there is no plural (or only one): `kein Plural`, `nur Plural`. */
  readonly numberNotes: readonly string[];
  /** Reflexive pronoun that may stand in brackets or before a verb: `sich`. */
  readonly reflexive?: string;
  /** Prepositions a verb may take, optional in brackets: `stoßen (auf)`. */
  readonly particles: readonly string[];
}

/** The target side, as graded: the shown text and every accepted answer. */
export interface TargetSide {
  readonly display: string;
  /** Accepted answers without notes, longest first; optional bracketed parts both ways. */
  readonly answers: readonly string[];
  /** Bracketed notes that are not part of the answer, e.g. `ließ los`. */
  readonly notes: readonly string[];
}

/** The base side split into what a card shows where. */
export interface BaseSide {
  readonly raw: string;
  /** Shown as the question: the meaning only. */
  readonly meaning: string;
  /** Articles of the noun (`der`, or `der`/`die` for both), if the side names them. */
  readonly articles: readonly string[];
  /** `die Spalten`, or a note like `kein Plural`. */
  readonly plural?: string;
  /** An example sentence in the target language. */
  readonly example?: string;
}

const DASHES = /\s*[—–]\s*|\s+-\s+/u;

/**
 * `stoßen (auf)` → stoßen auf / stoßen; `voran(gehen)` → vorangehen / voran;
 * `loslassen (ließ los)` → loslassen, note `ließ los`. A bracket of one or two
 * short words that are not a past form is optional; longer ones are notes.
 */
export function parseTarget(raw: string, grammar: CardGrammar): TargetSide {
  const display = collapse(raw);
  const notes: string[] = [];
  let variants = [''];
  const re = /\(([^)]*)\)/gu;
  let last = 0;
  for (const m of display.matchAll(re)) {
    const before = display.slice(last, m.index);
    variants = variants.map((v) => v + before);
    const inner = (m[1] ?? '').trim();
    const glued = m.index > 0 && /\S/u.test(display[m.index - 1] ?? '');
    if (isOptional(inner, glued, grammar)) {
      variants = variants.flatMap((v) => {
        const withIt =
          inner === grammar.reflexive && !glued
            ? `${inner} ${v.trim()}`
            : v + (glued ? '' : ' ') + inner;
        return [withIt, v];
      });
    } else {
      notes.push(inner);
    }
    last = m.index + m[0].length;
  }
  const tail = display.slice(last);
  const answers = unique(variants.map((v) => collapse(v + tail)).filter((v) => v.length > 0)).sort(
    (a, b) => b.length - a.length,
  );
  return { display, answers: answers.length > 0 ? answers : [display], notes };
}

function isOptional(inner: string, glued: boolean, grammar: CardGrammar): boolean {
  if (glued) return /^\p{L}+$/u.test(inner);
  return inner === grammar.reflexive || grammar.particles.includes(inner);
}

/** Splits the base side into meaning, articles and plural, and example. */
export function parseBase(raw: string, target: string, grammar: CardGrammar): BaseSide {
  const text = collapse(raw);
  const parts = text
    .split(DASHES)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  let articles: string[] = [];
  let plural: string | undefined;
  let example: string | undefined;
  const meaning: string[] = [];
  const head = firstWord(target);
  for (const part of parts) {
    const g = articles.length === 0 ? grammarPart(part, head, grammar) : undefined;
    if (g) {
      articles = g.articles;
      plural = g.plural;
    } else if (meaning.length > 0 && example === undefined && looksLikeSentence(part)) {
      example = part;
    } else {
      meaning.push(part);
    }
  }
  return {
    raw: text,
    meaning: meaning.length > 0 ? meaning.join(' — ') : text,
    articles,
    ...(plural !== undefined ? { plural } : {}),
    ...(example !== undefined ? { example } : {}),
  };
}

/** `die Spalte (Pl. die Spalten)`, `der/die Umstehende (…)`, `der Ekel (kein Plural)`. */
function grammarPart(
  part: string,
  head: string,
  grammar: CardGrammar,
): { articles: string[]; plural?: string } | undefined {
  const m = /^(\p{L}+(?:\/\p{L}+)*)\s+(\p{L}+)\s*(?:\(([^)]*)\))?$/u.exec(part);
  if (!m) return undefined;
  const articles = (m[1] ?? '').split('/');
  if (!articles.every((a) => grammar.articles.includes(a.toLowerCase()))) return undefined;
  if ((m[2] ?? '').toLowerCase() !== head.toLowerCase()) return undefined;
  const note = (m[3] ?? '').trim();
  let plural: string | undefined;
  if (note) {
    const marker = grammar.pluralMarkers.find((p) => note.startsWith(p));
    plural = marker ? note.slice(marker.length).trim() : note;
  }
  return { articles: articles.map((a) => a.toLowerCase()), ...(plural ? { plural } : {}) };
}

/** A capitalised part of two or more words ending in a full stop, ! or ? (or a bracket). */
function looksLikeSentence(part: string): boolean {
  const words = part.split(/\s+/u);
  return words.length >= 2 && /^\p{Lu}/u.test(part) && /[.!?)]$/u.test(part);
}

function firstWord(text: string): string {
  return collapse(text.replace(/\([^)]*\)/gu, '')).split(' ')[0] ?? '';
}

function collapse(text: string): string {
  return text.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

/**
 * What a learner types for the target side: the answers, with the noun's
 * article in front when the base side names one (`die Spalte`).
 */
export function typedAnswers(target: TargetSide, base: BaseSide): readonly string[] {
  if (base.articles.length === 0) return target.answers;
  return base.articles.flatMap((a) => target.answers.map((t) => `${a} ${t}`));
}

/** Rough word class from the base side, to pick wrong options of the same kind. */
export type CardClass = 'noun' | 'verb' | 'other';

export function cardClass(base: BaseSide, verbMarker = 'to '): CardClass {
  if (base.articles.length > 0) return 'noun';
  return base.meaning.toLowerCase().startsWith(verbMarker) ? 'verb' : 'other';
}
