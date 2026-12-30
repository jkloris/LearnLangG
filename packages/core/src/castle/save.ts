import { z } from 'zod';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import type { CastleContent } from './content.js';
import { CastleStateSchema, type CastleState } from './state.js';

/** The castle's own save slot (the zoo keeps "autosave"). */
export const CASTLE_SLOT = 'castle-autosave';

export const CastleSaveSchema = z.strictObject({
  format: z.literal(1),
  game: z.literal('castle'),
  themeId: z.string().min(1),
  themeVersion: z.string().min(1),
  savedAt: z.number(),
  state: CastleStateSchema,
});
export type CastleSave = z.infer<typeof CastleSaveSchema>;

export function createCastleSave(state: CastleState, theme: LoadedTheme, now: number): CastleSave {
  return {
    format: 1,
    game: 'castle',
    themeId: theme.pack.id,
    themeVersion: theme.pack.version,
    savedAt: now,
    state,
  };
}

export type ParseCastleSaveResult =
  { readonly ok: true; readonly save: CastleSave } | { readonly ok: false; readonly error: string };

/** Validates untrusted save data: every tile, land, building and unit must still exist. */
export function parseCastleSave(
  raw: unknown,
  theme: LoadedTheme,
  content: CastleContent,
): ParseCastleSaveResult {
  const parsed = CastleSaveSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: `invalid castle save: ${parsed.error.message}` };
  const save = parsed.data;
  if (save.themeId !== theme.pack.id) {
    return { ok: false, error: `save is for theme "${save.themeId}", not "${theme.pack.id}"` };
  }
  const s = save.state;
  const missing = [
    ...Object.values(s.tiles).flatMap((t) => [
      ...(content.tileType(t.type) ? [] : [t.type]),
      ...(content.land(t.land) ? [] : [t.land]),
      ...Object.values(t.buildings)
        .filter((b) => !content.building(b.id))
        .map((b) => b.id),
    ]),
    ...[...s.hand, ...s.offer, ...s.overflow].flatMap((t) =>
      content.tileType(t.type) && content.land(t.land) ? [] : [t.type],
    ),
    ...s.groups.flatMap((g) => Object.keys(g.units).filter((u) => !content.unit(u))),
    ...Object.keys(s.rival.castles).filter((id) => !content.castle(id)),
  ];
  if (missing.length > 0) {
    return {
      ok: false,
      error: `save names content that no longer exists: ${[...new Set(missing)].join(', ')}`,
    };
  }
  return { ok: true, save };
}
