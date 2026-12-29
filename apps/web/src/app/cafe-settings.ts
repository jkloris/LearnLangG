import type { AnswerMode, Direction, DungeonVariant } from '@sprachzoo/core';

/** The games at the café table: two dungeons and the Bogey. */
export type GameKind = DungeonVariant | 'bogey';

export type DirectionChoice = Direction | 'random';

/** The card game's last chosen options, kept in this browser. */
export interface CafeSettings {
  readonly variant: GameKind;
  readonly decks: readonly string[];
  readonly mode: AnswerMode;
  readonly direction: DirectionChoice;
}

const KEY = 'sprachzoo.cafe.settings';

const GAMES: readonly GameKind[] = ['scoundrel', 'donsol', 'bogey'];
const MODES: readonly AnswerMode[] = ['choose', 'type', 'self'];
const DIRECTIONS: readonly DirectionChoice[] = ['toTarget', 'fromTarget', 'random'];

function oneOf<T extends string>(options: readonly T[], value: unknown): T | undefined {
  return options.find((o) => o === value);
}

/** The saved options over the defaults; anything missing or unreadable keeps its default. */
export function loadCafeSettings(defaults: CafeSettings): CafeSettings {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return defaults;
  }
  if (typeof saved !== 'object' || saved === null) return defaults;
  const get = (key: string): unknown => (key in saved ? Reflect.get(saved, key) : undefined);
  const decks = get('decks');
  return {
    variant: oneOf(GAMES, get('variant')) ?? defaults.variant,
    decks: Array.isArray(decks)
      ? decks.filter((d): d is string => typeof d === 'string')
      : defaults.decks,
    mode: oneOf(MODES, get('mode')) ?? defaults.mode,
    direction: oneOf(DIRECTIONS, get('direction')) ?? defaults.direction,
  };
}

export function saveCafeSettings(settings: CafeSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked: the options just aren't remembered.
  }
}
