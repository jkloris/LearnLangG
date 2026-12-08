import type { IdGenerator } from '../shared/ids.js';
import type { Rng } from '../shared/rng.js';
import { cleanInput } from '../shared/text.js';
import type { Exercise, ExerciseType } from '../language/exercise.js';
import {
  maxSeverity,
  type ErrorClassification,
  type ErrorCode,
  type GradeResult,
} from '../language/grading.js';
import { exerciseTypeId, type ConceptId, type LangCode } from '../language/ids.js';
import { localText, sameLoose, sameStrict, type TopicTable } from '../language/profile.js';

export const TABLE_FILL = exerciseTypeId('table-fill');

export interface TableFillPrompt {
  readonly title: string;
  readonly columns: readonly string[];
  /** Cell texts; null = a blank to fill. */
  readonly rows: readonly { readonly label: string; readonly cells: readonly (string | null)[] }[];
}

export interface TableFillSolution {
  readonly tableId: string;
  /** Answer per blank, keyed `<row>.<column>`. */
  readonly answers: Readonly<Record<string, string>>;
  readonly concept: ConceptId;
  readonly code: ErrorCode;
}

/** Response: what was typed per blank, keyed `<row>.<column>`. */
export type TableFillResponse = Readonly<Record<string, string>>;

export type TableFillExercise = Exercise<TableFillPrompt, TableFillSolution>;

export const cellKey = (row: number, column: number): string => `${row}.${column}`;

/**
 * A table of forms with blanks (e.g. the definite article by case and gender).
 * More blanks at higher difficulty: a fifth of the cells at 0, four fifths at
 * 1; from 0.7 on whole rows are left out. Built from a language's topic tables.
 */
export function tableFillExercise(
  table: TopicTable,
  concept: ConceptId,
  lang: LangCode,
  rng: Rng,
  newId: IdGenerator,
  difficulty: number,
): TableFillExercise {
  const keys = table.rows.flatMap((row, r) => row.cells.map((_, c) => cellKey(r, c)));
  const share = 0.2 + 0.6 * Math.min(1, Math.max(0, difficulty));
  const want = Math.max(1, Math.min(keys.length, Math.round(keys.length * share)));
  const blanks = new Set<string>();
  if (difficulty >= 0.7 && table.rows.length > 1) {
    for (const r of rng.shuffle(table.rows.map((_, i) => i))) {
      const cells = table.rows[r]?.cells ?? [];
      if (blanks.size + cells.length > want) continue;
      cells.forEach((_, c) => blanks.add(cellKey(r, c)));
    }
  }
  for (const k of rng.shuffle(keys)) {
    if (blanks.size >= want) break;
    blanks.add(k);
  }
  const answers: Record<string, string> = {};
  const rows = table.rows.map((row, r) => ({
    label: localText(row.label, lang) ?? '',
    cells: row.cells.map((cell, c) => {
      const k = cellKey(r, c);
      if (!blanks.has(k)) return cell;
      answers[k] = cell;
      return null;
    }),
  }));
  return {
    id: newId(),
    typeId: TABLE_FILL,
    itemIds: [],
    prompt: {
      title: localText(table.title, lang) ?? table.id,
      columns: table.columns.map((c) => localText(c, lang) ?? ''),
      rows,
    },
    solution: { tableId: table.id, answers, concept, code: table.code ?? 'UNKNOWN_WORD' },
    hints: [],
    difficulty,
  };
}

/**
 * Grades each blank: right, a missing umlaut (minor), or wrong (major, with
 * the table's error code). The score is the share of right cells, so a
 * nearly full table still earns most of the credit: correct = all right,
 * partial = at least half.
 */
export function createTableFill(): ExerciseType<
  TableFillPrompt,
  TableFillSolution,
  TableFillResponse
> {
  return {
    id: TABLE_FILL,
    supports: () => false,
    generate: () => {
      throw new Error('table-fill exercises are built from topic tables');
    },
    grade(exercise, response, env): GradeResult {
      const profile = env.target;
      const { answers, concept, code } = exercise.solution;
      const errors: ErrorClassification[] = [];
      let points = 0;
      const keys = Object.keys(answers);
      for (const k of keys) {
        const expected = answers[k] ?? '';
        const typed = cleanInput(response[k] ?? '');
        if (sameStrict(profile, typed, expected)) {
          points += 1;
          continue;
        }
        const slip = typed !== '' && sameLoose(profile, typed, expected);
        if (slip) points += 0.75;
        errors.push({
          code: slip ? 'SPELLING_MINOR' : code,
          severity: slip ? 'minor' : 'major',
          itemIds: [],
          concepts: [concept],
          expected,
          actual: typed,
        });
      }
      const score = keys.length === 0 ? 1 : points / keys.length;
      const severity = maxSeverity(errors.map((e) => e.severity));
      return {
        verdict: errors.length === 0 ? 'correct' : score >= 0.5 ? 'partial' : 'incorrect',
        score,
        severity,
        errors,
        expected: keys.map((k) => answers[k]).join(', '),
        normalizedResponse: keys.map((k) => cleanInput(response[k] ?? '')).join(', '),
        assessedConcepts: [concept],
      };
    },
  };
}
