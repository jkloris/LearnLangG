import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import { GAP_FILL, type GapDistractor, type GapFillExercise } from '../exercises/gap-fill.js';
import {
  SENTENCE_BUILDER,
  type Distractor,
  type SentenceBuilderExercise,
  type SentenceTile,
} from '../exercises/sentence-builder.js';
import type { ErrorCode } from '../language/grading.js';
import type { ConceptId, ItemId } from '../language/ids.js';
import type { LearningItem } from '../language/items.js';
import { localText, sameStrict, type LanguageProfile } from '../language/profile.js';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import {
  renderPieces,
  sentenceWords,
  splitGap,
  withoutGap,
  type SentencePiece,
} from '../theme/sentence.js';
import { baseFormResolver, capitalizeFirst, formsOf, renderTemplate } from '../theme/template.js';
import type { Slot } from '../theme/theme-pack.js';
import { slotCandidates } from '../theme/validate.js';
import type { ItemChooser } from './events.js';

export type Bindings = Readonly<Record<string, ItemId>>;

/** Fills each slot not in `fixed` with `choose` (the Game prefers weak items). */
export function bindSlots(
  slots: Readonly<Record<string, Slot>>,
  theme: LoadedTheme,
  rng: Rng,
  choose: ItemChooser,
  fixed: Bindings = {},
): Record<string, ItemId> {
  const out: Record<string, ItemId> = { ...fixed };
  for (const [name, slot] of Object.entries(slots)) {
    if (out[name] !== undefined) continue;
    const candidates = slotCandidates(slot, new Map(theme.pack.vocabSets.map((s) => [s.id, s])));
    out[name] = choose(candidates, rng);
  }
  return out;
}

function items(theme: LoadedTheme, bindings: Bindings): Record<string, LearningItem> {
  const out: Record<string, LearningItem> = {};
  for (const [slot, id] of Object.entries(bindings)) out[slot] = theme.items.require(id);
  return out;
}

/** The base-language rendering of a sentence template (e.g. the instruction). */
export function renderBase(
  theme: LoadedTheme,
  source: string | undefined,
  bindings: Bindings,
): string {
  if (source === undefined) return '';
  const result = renderTemplate(
    withoutGap(source),
    items(theme, bindings),
    baseFormResolver(theme.baseLang),
    theme.baseLang,
  );
  return result.ok ? result.text : source;
}

/** The full target-language sentence. */
export function renderTarget(theme: LoadedTheme, source: string, bindings: Bindings): string {
  return renderPieces(withoutGap(source), items(theme, bindings), theme.profile, theme.targetLang)
    .map((p) => p.text)
    .join('')
    .trim();
}

/**
 * Other forms of the word in a piece, closest first (form-key parts in
 * common, e.g. `dat.sg.def` for `acc.sg.def`), distinct in spelling from the
 * answer and from each other. Modifiers keep their agreement suffix.
 */
export function formDistractors(
  profile: LanguageProfile,
  piece: SentencePiece,
  count: number,
  rng: Rng,
  lang = 'en',
): GapDistractor[] {
  const { item, formKey } = piece;
  if (!item || formKey === undefined) return [];
  const parts = formKey.split('.');
  const suffix = piece.agreeWith ? parts.at(-1) : undefined;
  const scored = rng
    .shuffle(Object.entries(formsOf(profile, item)))
    .filter(([key]) => {
      const k = key.split('.');
      return k.length === parts.length && (suffix === undefined || k.at(-1) === suffix);
    })
    // Later key parts weigh more, so forms differing only in the first part
    // (the case, for nouns and adjectives) come first: den → dem/der/des.
    .map(([key, text]) => ({
      key,
      text,
      score: key.split('.').reduce((s, p, i) => s + (p === parts[i] ? i + 1 : 0), 0),
    }))
    .sort((a, b) => b.score - a.score);
  const out: GapDistractor[] = [];
  const taken = [piece.text];
  for (const { key, text } of scored) {
    const shown = piece.capitalize ? capitalizeFirst(text, profile.code) : text;
    if (shown.trim() === '' || taken.some((t) => sameStrict(profile, t, shown))) continue;
    taken.push(shown);
    const kind = profile.formError?.(formKey, key) ?? {
      code: 'UNKNOWN_WORD' as const,
      concept: profile.concepts.vocabulary,
    };
    const why =
      item.kind === 'word' ? localText(profile.explainForm?.(item, formKey, key), lang) : undefined;
    out.push({
      text: shown,
      code: kind.code,
      concept: kind.concept,
      ...(why !== undefined ? { why } : {}),
    });
    if (out.length >= count) break;
  }
  return out;
}

export interface GapFillSource {
  /** Target-language template with one [gap]. */
  readonly target: string;
  /** Base-language template (no gap). */
  readonly base: string | undefined;
  readonly concept: ConceptId;
  /** Error code for fixed-choice gaps. */
  readonly code?: ErrorCode;
  readonly note?: string;
  /** Why each wrong fixed choice is wrong, by choice text. */
  readonly why?: Readonly<Record<string, string>>;
}

/** A gap-fill exercise from a template with one [gap] and its slot bindings. */
export function gapFillExercise(
  theme: LoadedTheme,
  source: GapFillSource,
  bindings: Bindings,
  rng: Rng,
  newId: IdGenerator,
  difficulty: number,
): GapFillExercise {
  const { before, gap, after } = splitGap(source.target);
  if (gap === undefined) throw new Error(`no [gap] in "${source.target}"`);
  const bound = items(theme, bindings);
  const render = (s: string): string =>
    renderPieces(s, bound, theme.profile, theme.targetLang)
      .map((p) => p.text)
      .join('');
  const count = 2 + Math.round(difficulty);

  let answer: string;
  let distractors: GapDistractor[];
  let gapItems: ItemId[];
  if (gap.includes('{')) {
    const piece = renderPieces(gap, bound, theme.profile, theme.targetLang)[0];
    if (!piece?.item) throw new Error(`gap "${gap}" holds no slot`);
    answer = piece.text;
    distractors = formDistractors(theme.profile, piece, count, rng, theme.baseLang);
    gapItems = [piece.item.id];
  } else {
    const [right = '', ...wrong] = gap.split('|').map((c) => c.trim());
    answer = right;
    const code = source.code ?? 'UNKNOWN_WORD';
    distractors = rng
      .shuffle(wrong)
      .slice(0, count)
      .map((text) => {
        const why = source.why?.[text];
        return { text, code, concept: source.concept, ...(why !== undefined ? { why } : {}) };
      });
    gapItems = Object.values(bound).map((i) => i.id);
  }
  const allItems = [...new Set(Object.values(bound).map((i) => i.id))];
  const sentence = `${render(before)}${answer}${render(after)}`.trim();
  return {
    id: newId(),
    typeId: GAP_FILL,
    itemIds: gapItems.length > 0 ? gapItems : allItems,
    prompt: {
      before: render(before),
      after: render(after),
      options: rng.shuffle([answer, ...distractors.map((d) => d.text)]),
      translation: renderBase(theme, source.base, bindings),
    },
    solution: {
      answer,
      sentence,
      distractors,
      concept: source.concept,
      gapItemIds: gapItems,
      ...(source.note !== undefined ? { note: source.note } : {}),
    },
    hints: [],
    difficulty,
  };
}

export interface TileSentenceSource {
  /** Target-language template (no gap). */
  readonly target: string;
  /** Base-language instruction shown to the player. */
  readonly instruction: string;
  /** Extra wrong tiles, typically wrong verb forms (count as conjugation slips). */
  readonly extraDistractors?: readonly string[];
  /** Wrong tiles that change the meaning (e.g. "rechts" for "links"): a major error. */
  readonly wrongWords?: readonly string[];
  /** Concepts the sentence practises beyond vocabulary and endings (e.g. word order). */
  readonly concepts?: readonly ConceptId[];
  /** Other items that could have filled a slot: one of them becomes a "wrong word" tile. */
  readonly alternatives?: Readonly<Record<string, readonly ItemId[]>>;
}

/**
 * A word-tile exercise: the sentence's words plus distractors (more at higher
 * difficulty): other forms of the words from slots (case/number/verb-form
 * slips), the extra tiles, and the same form of another possible filler.
 */
export function tileExercise(
  theme: LoadedTheme,
  source: TileSentenceSource,
  bindings: Bindings,
  rng: Rng,
  newId: IdGenerator,
  difficulty: number,
): SentenceBuilderExercise {
  const profile = theme.profile;
  const locale = theme.targetLang;
  const bound = items(theme, bindings);
  const pieces = renderPieces(source.target, bound, profile, locale);
  const key = (s: string): string => profile.normalize(s).strict;

  const tokens: SentenceTile[] = [];
  const slotWords: { piece: SentencePiece; pos: number; count: number }[] = [];
  for (const piece of pieces) {
    const ws = sentenceWords(piece.text);
    ws.forEach((w, pos) => {
      tokens.push({ text: w, ...(piece.item ? { itemId: piece.item.id } : {}) });
      if (piece.item) slotWords.push({ piece, pos, count: ws.length });
    });
  }

  const taken = new Set(tokens.map((t) => key(t.text)));
  const pool: Distractor[] = [];
  const offer = (d: Distractor): boolean => {
    const k = key(d.text);
    if (taken.has(k)) return false;
    taken.add(k);
    pool.push(d);
    return true;
  };

  // Other forms of slot words, word by word (e.g. "dem" / "des" for "den").
  const formLimit = 1 + Math.round(2 * difficulty);
  const formWords = rng.shuffle(
    slotWords.flatMap(({ piece, pos, count }) => {
      const item = piece.item;
      if (!item || piece.formKey === undefined) return [];
      return Object.values(formsOf(profile, item))
        .map(sentenceWords)
        .filter((fw) => fw.length === count)
        .map((fw) => fw[pos])
        .filter((w): w is string => w !== undefined)
        .map((w) => ({
          text: piece.capitalize && pos === 0 ? capitalizeFirst(w, locale) : w,
          itemId: item.id,
        }));
    }),
  );
  let formCount = 0;
  for (const w of formWords) {
    if (formCount >= formLimit) break;
    if (offer({ ...w, kind: 'form' })) formCount++;
  }

  for (const w of rng.shuffle(source.extraDistractors ?? []).slice(0, difficulty >= 0.5 ? 2 : 1)) {
    offer({ text: w, kind: 'conjugation' });
  }

  for (const w of rng.shuffle(source.wrongWords ?? []).slice(0, 2)) {
    offer({ text: w, kind: 'other' });
  }

  // The same form of a different possible filler of a slot.
  for (const [slot, ids] of Object.entries(source.alternatives ?? {})) {
    const piece = pieces.find((p) => p.slot === slot && p.item);
    const others = ids.filter((id) => id !== piece?.item?.id);
    if (!piece || others.length === 0) continue;
    const other = theme.items.require(rng.pick(others));
    const text = renderPieces(
      `{${slot}${piece.formKey === undefined ? '' : `:${piece.formKey}`}}`,
      { [slot]: other },
      profile,
      locale,
    )[0]?.text;
    const w = text === undefined ? undefined : sentenceWords(text).at(-1);
    if (w !== undefined) offer({ text: w, itemId: other.id, kind: 'other' });
    break;
  }

  const sentence = pieces
    .map((p) => p.text)
    .join('')
    .trim();
  const itemIds = [...new Set(Object.values(bound).map((i) => i.id))];
  return {
    id: newId(),
    typeId: SENTENCE_BUILDER,
    itemIds,
    prompt: {
      instruction: source.instruction,
      tiles: rng.shuffle([...tokens.map((t) => t.text), ...pool.map((d) => d.text)]),
    },
    solution: {
      tokens,
      sentence,
      distractors: pool,
      ...(source.concepts && source.concepts.length > 0 ? { concepts: source.concepts } : {}),
    },
    hints: [],
    difficulty,
  };
}
