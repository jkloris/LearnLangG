import { z } from 'zod';
import { ConceptIdSchema, ItemIdSchema, LangCodeSchema, type LangCode } from './ids.js';

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export const CefrSchema = z.enum(CEFR_LEVELS);
export type Cefr = z.infer<typeof CefrSchema>;

export const PartOfSpeechSchema = z.enum([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'preposition',
  'pronoun',
  'article',
  'conjunction',
  'numeral',
  'interjection',
]);
export type PartOfSpeech = z.infer<typeof PartOfSpeechSchema>;

export const ItemTagsSchema = z.strictObject({
  topics: z.array(z.string().min(1)),
  cefr: CefrSchema,
  pos: PartOfSpeechSchema.optional(),
  concepts: z.array(ConceptIdSchema),
});
export type ItemTags = z.infer<typeof ItemTagsSchema>;

/** Accepted renderings per language; the first entry is the canonical one. */
export const TranslationsSchema = z.record(LangCodeSchema, z.array(z.string().min(1)).min(1));

export const WordItemSchema = z.strictObject({
  kind: z.literal('word'),
  id: ItemIdSchema,
  tags: ItemTagsSchema,
  lemma: z.string().min(1),
  /** Language-specific grammatical features, validated by the LanguageProfile (e.g. gender, plural). */
  features: z.record(z.string(), z.string().nullable()),
  /**
   * Stored inflected forms keyed by the language profile's form keys (e.g. `acc.sg`).
   * Profiles may derive regular forms; only irregular ones need storing.
   */
  forms: z.record(z.string(), z.string().min(1)).optional(),
  translations: TranslationsSchema,
  /** Base-language forms for templates, e.g. `{ en: { sg: 'lion', pl: 'lions' } }`. */
  translationForms: z.record(LangCodeSchema, z.record(z.string(), z.string().min(1))).optional(),
});
export type WordItem = z.infer<typeof WordItemSchema>;

export const PhraseItemSchema = z.strictObject({
  kind: z.literal('phrase'),
  id: ItemIdSchema,
  tags: ItemTagsSchema,
  text: z.string().min(1),
  translations: TranslationsSchema,
});
export type PhraseItem = z.infer<typeof PhraseItemSchema>;

export const GrammarItemSchema = z.strictObject({
  kind: z.literal('grammar'),
  id: ItemIdSchema,
  tags: ItemTagsSchema,
  ruleId: z.string().min(1),
  description: z.record(LangCodeSchema, z.string().min(1)),
});
export type GrammarItem = z.infer<typeof GrammarItemSchema>;

export const LearningItemSchema = z.discriminatedUnion('kind', [
  WordItemSchema,
  PhraseItemSchema,
  GrammarItemSchema,
]);
export type LearningItem = z.infer<typeof LearningItemSchema>;

export function translationsIn(item: LearningItem, lang: LangCode): readonly string[] {
  if (item.kind === 'grammar') return [];
  return item.translations[lang] ?? [];
}

export function cefrRank(level: Cefr): number {
  return CEFR_LEVELS.indexOf(level);
}
