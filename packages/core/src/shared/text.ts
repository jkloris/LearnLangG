const EDGE_NOISE = /^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu;

/** Unicode NFC, collapsed whitespace, punctuation and symbols stripped from both ends. */
export function cleanInput(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/gu, ' ').replace(EDGE_NOISE, '');
}

/** Whitespace-separated tokens, each stripped of surrounding punctuation. */
export function tokenize(raw: string): string[] {
  return cleanInput(raw)
    .split(' ')
    .map((t) => t.replace(EDGE_NOISE, ''))
    .filter((t) => t.length > 0);
}

/** Removes combining marks (é → e, ä → a). Language profiles decide whether to use it. */
export function stripDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .normalize('NFC');
}

/**
 * Optimal-string-alignment distance (Damerau–Levenshtein where an adjacent
 * transposition counts as one edit). Works on code points, not UTF-16 units.
 */
export function editDistance(a: string, b: string): number {
  const s = Array.from(a);
  const t = Array.from(b);
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const width = n + 1;
  const d = new Array<number>((m + 1) * width).fill(0);
  const get = (i: number, j: number): number => d[i * width + j] ?? 0;
  const set = (i: number, j: number, v: number): void => {
    d[i * width + j] = v;
  };

  for (let i = 0; i <= m; i++) set(i, 0, i);
  for (let j = 0; j <= n; j++) set(0, j, j);

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let v = Math.min(get(i - 1, j) + 1, get(i, j - 1) + 1, get(i - 1, j - 1) + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        v = Math.min(v, get(i - 2, j - 2) + 1);
      }
      set(i, j, v);
    }
  }
  return get(m, n);
}
