export type IdGenerator = () => string;

/** Deterministic id generator: `prefix-1`, `prefix-2`, ... */
export function sequentialIds(prefix: string, start = 1): IdGenerator {
  let n = start;
  return () => `${prefix}-${n++}`;
}
