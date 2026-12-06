import { editDistance } from '../shared/text.js';
import type { LanguageProfile } from './profile.js';

export type MatchQuality = 'exact' | 'diacritics' | 'typo';

/** Allowed edit distance for a word of `length` code points. Short words get no slack. */
export function typoTolerance(length: number): number {
  if (length < 4) return 0;
  if (length <= 6) return 1;
  return 2;
}

/**
 * Compares a typed word with the expected one, ignoring case.
 * - `exact`: equal under the language's equivalences (ö/oe, ß/ss)
 * - `diacritics`: equal once diacritics are dropped (Lowe vs Löwe)
 * - `typo`: within the edit-distance tolerance
 * - `undefined`: not a match
 */
export function matchText(
  profile: LanguageProfile,
  typed: string,
  expected: string,
): MatchQuality | undefined {
  const a = profile.normalize(typed);
  const b = profile.normalize(expected);
  if (a.strict === b.strict) return 'exact';
  if (a.loose === b.loose) return 'diacritics';
  const tolerance = typoTolerance(Array.from(b.loose).length);
  if (tolerance === 0) return undefined;
  const distance = Math.min(editDistance(a.strict, b.strict), editDistance(a.loose, b.loose));
  return distance <= tolerance ? 'typo' : undefined;
}
