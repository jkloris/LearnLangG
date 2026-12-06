import { z } from 'zod';
import { ItemIdSchema, LangCodeSchema } from '../language/ids.js';
import { LearningItemSchema, translationsIn } from '../language/items.js';
import type { LanguageProfile } from '../language/profile.js';

export const VocabSetSchema = z.strictObject({
  id: z.string().min(1),
  /** Display name per language. */
  name: z.record(LangCodeSchema, z.string().min(1)),
  itemIds: z.array(ItemIdSchema).min(1),
});
export type VocabSet = z.infer<typeof VocabSetSchema>;

/**
 * Theme pack skeleton (M1): language content only. M2 adds entities,
 * event templates, unlock rules, assets and balancing.
 */
export const ThemePackSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/u),
  version: z.string().regex(/^\d+\.\d+\.\d+$/u),
  languages: z.strictObject({ target: LangCodeSchema, base: LangCodeSchema }),
  items: z.array(LearningItemSchema),
  vocabSets: z.array(VocabSetSchema),
});
export type ThemePack = z.infer<typeof ThemePackSchema>;

export type ThemePackValidation =
  | { readonly ok: true; readonly pack: ThemePack }
  | { readonly ok: false; readonly issues: readonly string[] };

/** Schema validation plus cross-reference and language-specific checks. */
export function validateThemePack(input: unknown, profile: LanguageProfile): ThemePackValidation {
  const parsed = ThemePackSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  const pack = parsed.data;
  const issues: string[] = [];

  if (pack.languages.target !== profile.code) {
    issues.push(
      `pack targets "${pack.languages.target}" but the language profile is "${profile.code}"`,
    );
  }

  const ids = new Set<string>();
  for (const item of pack.items) {
    if (ids.has(item.id)) issues.push(`duplicate item id "${item.id}"`);
    ids.add(item.id);
    if (item.kind !== 'grammar' && translationsIn(item, pack.languages.base).length === 0) {
      issues.push(`item "${item.id}" has no "${pack.languages.base}" translation`);
    }
    issues.push(...profile.validateItem(item));
  }

  const setIds = new Set<string>();
  for (const set of pack.vocabSets) {
    if (setIds.has(set.id)) issues.push(`duplicate vocab set id "${set.id}"`);
    setIds.add(set.id);
    for (const id of set.itemIds) {
      if (!ids.has(id)) issues.push(`vocab set "${set.id}" references unknown item "${id}"`);
    }
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, pack };
}
