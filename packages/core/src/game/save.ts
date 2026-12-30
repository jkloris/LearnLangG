import { z } from 'zod';
import type { LoadedTheme } from '../theme/loaded-theme.js';
import { migrateLayout } from './land.js';
import { GameStateSchema, type GameState } from './state.js';

/**
 * A saved game: the game state plus what's needed to check it still fits the
 * content. The learner's answers are stored separately (the answer log) and
 * replayed on load, so a save never holds derived learner state.
 */
export const SaveGameSchema = z.strictObject({
  format: z.literal(1),
  themeId: z.string().min(1),
  themeVersion: z.string().min(1),
  savedAt: z.number(),
  state: GameStateSchema,
});
export type SaveGame = z.infer<typeof SaveGameSchema>;

/** Persistence boundary for saves (IndexedDB in the app, memory in tests). */
export interface SaveRepository {
  load(slot: string): Promise<unknown>;
  /** Any game's save (the zoo's SaveGame, the castle's CastleSave), as JSON. */
  save(slot: string, save: object): Promise<void>;
  delete(slot: string): Promise<void>;
}

export function createSave(state: GameState, theme: LoadedTheme, now: number): SaveGame {
  return {
    format: 1,
    themeId: theme.pack.id,
    themeVersion: theme.pack.version,
    savedAt: now,
    state,
  };
}

export type ParseSaveResult =
  { readonly ok: true; readonly save: SaveGame } | { readonly ok: false; readonly error: string };

/**
 * Validates untrusted save data against the schema and the loaded theme.
 * A save that names entities the content no longer has is rejected rather
 * than half-loaded.
 */
export function parseSave(raw: unknown, theme: LoadedTheme): ParseSaveResult {
  const parsed = SaveGameSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: `invalid save: ${parsed.error.message}` };
  const save = parsed.data;
  if (save.themeId !== theme.pack.id || save.state.themeId !== theme.pack.id) {
    return { ok: false, error: `save is for theme "${save.themeId}", not "${theme.pack.id}"` };
  }
  const missing = [
    ...save.state.structures.filter((s) => !theme.structure(s.defId)).map((s) => s.defId),
    ...save.state.agents.filter((a) => !theme.agent(a.defId)).map((a) => a.defId),
    ...save.state.events.filter((e) => !theme.eventTemplate(e.templateId)).map((e) => e.templateId),
    ...Object.keys(save.state.resources).filter((id) => !theme.resource(id)),
  ];
  if (missing.length > 0) {
    return {
      ok: false,
      error: `save refers to unknown content: ${[...new Set(missing)].join(', ')}`,
    };
  }
  return { ok: true, save: { ...save, state: migrateLayout(save.state, theme) } };
}

export class InMemorySaveRepository implements SaveRepository {
  private readonly slots = new Map<string, string>();

  load(slot: string): Promise<unknown> {
    const json = this.slots.get(slot);
    return Promise.resolve(json === undefined ? undefined : (JSON.parse(json) as unknown));
  }

  save(slot: string, save: object): Promise<void> {
    this.slots.set(slot, JSON.stringify(save));
    return Promise.resolve();
  }

  delete(slot: string): Promise<void> {
    this.slots.delete(slot);
    return Promise.resolve();
  }
}
