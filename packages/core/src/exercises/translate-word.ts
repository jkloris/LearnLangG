import { cleanInput, tokenize } from '../shared/text.js';
import type { Exercise, ExerciseType, LanguageEnv } from '../language/exercise.js';
import {
  classify,
  DEFAULT_SCORING,
  finalizeGrade,
  type ErrorCode,
  type Finding,
  type GradeResult,
  type ScoringPolicy,
  type Severity,
  type SeverityPolicy,
} from '../language/grading.js';
import { exerciseTypeId, type ConceptId, type ItemId, type LangCode } from '../language/ids.js';
import { translationsIn, type WordItem } from '../language/items.js';
import {
  articleFor,
  hasDiacritics,
  sameLoose,
  sameStrict,
  type LanguageProfile,
} from '../language/profile.js';
import { matchText } from '../language/word-matcher.js';

export const TRANSLATE_WORD = exerciseTypeId('translate-word');

export interface TranslateWordPrompt {
  /** Canonical base-language rendering, e.g. "the lion". */
  readonly text: string;
  readonly from: LangCode;
  readonly to: LangCode;
}

export interface TranslateWordSolution {
  readonly itemId: ItemId;
  /** Citation form, e.g. "der Löwe". */
  readonly answer: string;
}

export type TranslateWordExercise = Exercise<TranslateWordPrompt, TranslateWordSolution>;

/**
 * The word itself is what's tested, so form errors (article, casing, umlaut,
 * typo, plural) are minor; not knowing the word is major.
 */
export const TRANSLATE_WORD_SEVERITY: SeverityPolicy = {
  WRONG_ARTICLE: 'minor',
  MISSING_ARTICLE: 'minor',
  WRONG_CASE_ENDING: 'minor',
  WRONG_PLURAL: 'minor',
  WORD_ORDER: 'major',
  UNKNOWN_WORD: 'major',
  SPELLING_MINOR: 'minor',
  CAPITALISATION: 'minor',
  WRONG_CONJUGATION: 'minor',
  WRONG_FORM: 'minor',
  COMPREHENSION: 'major',
};

export interface TranslateWordOptions {
  readonly severity?: Partial<Record<ErrorCode, Severity>>;
  readonly scoring?: ScoringPolicy;
}

export function createTranslateWord(
  options: TranslateWordOptions = {},
): ExerciseType<TranslateWordPrompt, TranslateWordSolution, string> {
  const severity: SeverityPolicy = { ...TRANSLATE_WORD_SEVERITY, ...options.severity };
  const scoring = options.scoring ?? DEFAULT_SCORING;

  return {
    id: TRANSLATE_WORD,

    supports: (item, env) => item.kind === 'word' && translationsIn(item, env.baseLang).length > 0,

    generate(focus, ctx) {
      if (focus.kind !== 'word') {
        throw new Error(`translate-word needs a word item, got ${focus.kind} "${focus.id}"`);
      }
      const text = translationsIn(focus, ctx.env.baseLang)[0];
      if (text === undefined) {
        throw new Error(`item "${focus.id}" has no "${ctx.env.baseLang}" translation`);
      }
      return {
        id: ctx.newId(),
        typeId: TRANSLATE_WORD,
        itemIds: [focus.id],
        prompt: { text, from: ctx.env.baseLang, to: ctx.env.target.code },
        solution: { itemId: focus.id, answer: ctx.env.target.citationForm(focus) },
        hints: buildHints(focus, ctx.env.target, ctx.difficulty),
        difficulty: ctx.difficulty,
      };
    },

    grade: (exercise, response, env) =>
      gradeTranslation(exercise, response, env, severity, scoring),
  };
}

/** Easier exercises expose more hints: 2 below 1/3, 1 below 2/3, none above. */
function buildHints(item: WordItem, profile: LanguageProfile, difficulty: number): string[] {
  const count = difficulty < 1 / 3 ? 2 : difficulty < 2 / 3 ? 1 : 0;
  const article = articleFor(item, profile);
  const chars = Array.from(item.lemma);
  const mask = `${chars[0] ?? ''}${'_'.repeat(Math.max(0, chars.length - 1))}`;
  const all = article === undefined ? [mask] : [`${article} …`, `${article} ${mask}`];
  return all.slice(0, count);
}

/** The target plus any other word whose base translations include the prompt (synonyms). */
function acceptableItems(target: WordItem, promptText: string, env: LanguageEnv): WordItem[] {
  const key = promptText.trim().toLowerCase();
  const others = env.items
    .words()
    .filter(
      (w) =>
        w.id !== target.id &&
        translationsIn(w, env.baseLang).some((t) => t.trim().toLowerCase() === key),
    );
  return [target, ...others];
}

function gradeTranslation(
  exercise: TranslateWordExercise,
  response: string,
  env: LanguageEnv,
  severity: SeverityPolicy,
  scoring: ScoringPolicy,
): GradeResult {
  const profile = env.target;
  const c = profile.concepts;
  const target = env.items.requireWord(exercise.solution.itemId);
  const cleaned = cleanInput(response);
  const tokens = tokenize(response);

  const acceptable = acceptableItems(target, exercise.prompt.text, env);
  const expectsArticle = acceptable.some((i) => articleFor(i, profile) !== undefined);
  const articleToken = expectsArticle && tokens.length >= 2 ? tokens[0] : undefined;
  const wordText = (articleToken === undefined ? tokens : tokens.slice(1)).join(' ');

  const alternates = profile.alternateForms(target);
  const assessed: ConceptId[] = [c.vocabulary, c.spelling, ...alternates.map((a) => a.concept)];
  if (hasDiacritics(profile, target.lemma)) assessed.push(c.diacritics);

  const done = (findings: readonly Finding[]): GradeResult =>
    finalizeGrade(
      {
        errors: classify(findings, exercise.itemIds, severity),
        expected: exercise.solution.answer,
        normalizedResponse: cleaned,
        assessedConcepts: assessed,
      },
      scoring,
    );

  const unknown = (confusedWith?: ItemId): GradeResult =>
    done([
      {
        code: 'UNKNOWN_WORD',
        concepts: [c.vocabulary],
        expected: target.lemma,
        actual: wordText,
        ...(confusedWith !== undefined ? { confusedWith } : {}),
      },
    ]);

  if (wordText.length === 0) return unknown();

  const findings: Finding[] = [];

  // 1. Exact match with the target or a synonym.
  let reference = acceptable.find((i) => matchText(profile, wordText, i.lemma) === 'exact');

  if (reference === undefined) {
    // 2. A known wrong form of the target (e.g. the plural). Checked before typos
    //    so "Affen" for "Affe" is a plural error, not a harmless typo. If several
    //    forms share the spelling, the one matching the typed article wins.
    const matching = alternates.filter((a) => sameLoose(profile, wordText, a.text));
    const alternate =
      matching.find(
        (a) =>
          articleToken !== undefined &&
          (a.articles ?? []).some((art) => sameStrict(profile, art, articleToken)),
      ) ?? matching[0];
    if (alternate) {
      return done([
        {
          code: alternate.code,
          concepts: [alternate.concept],
          expected: target.lemma,
          actual: wordText,
        },
      ]);
    }

    // 3. Another known word: a confusion pair, not a typo.
    const confused = env.items
      .words()
      .find((w) => !acceptable.includes(w) && sameLoose(profile, wordText, w.lemma));
    if (confused) return unknown(confused.id);

    // 4. Near miss on the target.
    const quality = matchText(profile, wordText, target.lemma);
    if (quality === undefined) return unknown();
    findings.push({
      code: 'SPELLING_MINOR',
      concepts: [quality === 'diacritics' ? c.diacritics : c.spelling],
      expected: target.lemma,
      actual: wordText,
    });
    reference = target;
  }

  if (profile.isCaseSignificant(reference)) {
    assessed.push(c.casing);
    if (!profile.casingMatches(reference, wordText)) {
      findings.push({
        code: 'CAPITALISATION',
        concepts: [c.casing],
        expected: reference.lemma,
        actual: wordText,
      });
    }
  }

  const article = articleFor(reference, profile);
  if (article !== undefined) {
    assessed.push(c.gender);
    if (articleToken === undefined) {
      findings.push({ code: 'MISSING_ARTICLE', concepts: [c.gender], expected: article });
    } else if (!sameStrict(profile, articleToken, article)) {
      findings.push({
        code: 'WRONG_ARTICLE',
        concepts: [c.gender],
        expected: article,
        actual: articleToken,
      });
    }
  }

  return done(findings);
}
