import type { LearningItem } from '../language/items.js';
import type { LanguageProfile } from '../language/profile.js';
import { agreedFormKey, capitalizeFirst, parseTemplate, targetFormResolver } from './template.js';

/**
 * Sentence templates may mark one gap with square brackets, for gap-fill drills:
 *   "Der Pfleger füttert [{animal:acc.pl.def}]."   gap = a slot's form
 *   "Die Affen spielen [im|ins|in den] Gehege."    gap = fixed choices, first is right
 * Without brackets the whole sentence is the exercise (word tiles).
 */
export interface GapSplit {
  readonly before: string;
  readonly gap: string | undefined;
  readonly after: string;
}

export function splitGap(source: string): GapSplit {
  const open = source.indexOf('[');
  const close = source.indexOf(']', open + 1);
  if (open < 0 || close < 0) return { before: source, gap: undefined, after: '' };
  return {
    before: source.slice(0, open),
    gap: source.slice(open + 1, close),
    after: source.slice(close + 1),
  };
}

/** The template with the gap filled by its right answer. */
export function withoutGap(source: string): string {
  const { before, gap, after } = splitGap(source);
  if (gap === undefined) return source;
  return before + (gap.includes('{') ? gap : (gap.split('|')[0] ?? '')) + after;
}

/** Issues with the gap syntax (at most one gap; choices need at least two options). */
export function gapIssues(source: string): string[] {
  const opens = source.split('[').length - 1;
  const closes = source.split(']').length - 1;
  if (opens === 0 && closes === 0) return [];
  if (opens !== 1 || closes !== 1) return ['a sentence may have at most one [gap]'];
  const { gap } = splitGap(source);
  if (gap === undefined) return ['malformed [gap]'];
  if (gap.includes('{')) {
    const slots = parseTemplate(gap).filter((t) => t.kind === 'slot');
    const text = parseTemplate(gap).filter((t) => t.kind === 'text' && t.text.trim() !== '');
    return slots.length === 1 && text.length === 0
      ? []
      : ['a [gap] holds exactly one {slot} or fixed choices a|b|c'];
  }
  const choices = gap.split('|').map((c) => c.trim());
  if (choices.length < 2 || choices.some((c) => c === '')) {
    return ['a [gap] with fixed choices needs at least two: [right|wrong]'];
  }
  return [];
}

/** One rendered piece of a sentence: literal text or a filled slot. */
export interface SentencePiece {
  readonly text: string;
  readonly slot?: string;
  readonly item?: LearningItem;
  /** Full form key used (with agreement suffix); undefined = lemma / phrase text. */
  readonly formKey?: string;
  readonly capitalize: boolean;
  /** The agreed-with item, if the slot used `@`. */
  readonly agreeWith?: LearningItem;
}

/**
 * Renders a target-language template (no gap) into pieces, keeping track of
 * which item and form produced each one. Throws if a form is missing.
 */
export function renderPieces(
  source: string,
  bindings: Readonly<Record<string, LearningItem>>,
  profile: LanguageProfile,
  locale: string,
): SentencePiece[] {
  const resolve = targetFormResolver(profile);
  const pieces: SentencePiece[] = [];
  for (const token of parseTemplate(source)) {
    if (token.kind === 'text') {
      if (token.text !== '') pieces.push({ text: token.text, capitalize: false });
      continue;
    }
    const item = bindings[token.slot];
    if (!item) throw new Error(`no item bound to slot "${token.slot}"`);
    const agreeWith = token.agree === undefined ? undefined : bindings[token.agree];
    const value = resolve(item, token.form, agreeWith);
    if (value === undefined) {
      throw new Error(`"${item.id}" has no form "${token.form ?? '(default)'}"`);
    }
    pieces.push({
      text: token.capitalize ? capitalizeFirst(value, locale) : value,
      slot: token.slot,
      item,
      capitalize: token.capitalize,
      ...(token.form !== undefined
        ? { formKey: agreedFormKey(profile, token.form, agreeWith) ?? token.form }
        : {}),
      ...(agreeWith ? { agreeWith } : {}),
    });
  }
  return pieces;
}

/** Words only: tiles carry no punctuation. */
export function sentenceWords(text: string): string[] {
  return text
    .split(/\s+/u)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((w) => w.length > 0);
}
