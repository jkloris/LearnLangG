/**
 * Keyboard shortcuts for exercises. A component listens on the document and
 * asks `shortcutKey` whether a key press is meant for it: not while typing in a
 * field, not with modifier keys, and only if it sits in the topmost overlay
 * (or no overlay is open).
 */
export function shortcutKey(host: HTMLElement, e: KeyboardEvent): string | undefined {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return undefined;
  const target = e.target as HTMLElement | null;
  if (target && (/^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName) || target.isContentEditable)) {
    return undefined;
  }
  const overlays = document.querySelectorAll('.overlay');
  const top = overlays[overlays.length - 1];
  if (top && !top.contains(host)) return undefined;
  if (!host.isConnected || host.getClientRects().length === 0) return undefined;
  return e.key;
}

/** Enter on a focused button already clicks it: don't act twice. */
export function enterOnButton(e: KeyboardEvent): boolean {
  return e.key === 'Enter' && (e.target as HTMLElement | null)?.tagName === 'BUTTON';
}

/** 1–9 → 0–8, 0 → 9; anything else undefined. */
export function digitIndex(key: string): number | undefined {
  if (/^[1-9]$/u.test(key)) return Number(key) - 1;
  return key === '0' ? 9 : undefined;
}

/** The label shown on the n-th option (0-based). */
export function digitLabel(i: number): string {
  return i < 9 ? String(i + 1) : i === 9 ? '0' : '';
}
